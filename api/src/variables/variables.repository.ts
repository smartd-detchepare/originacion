import { Inject, Injectable } from '@nestjs/common';
import {
  ColumnaMetadataSchema,
  type ColumnaMetadataCatalogo,
  type VariablesQuery,
  type VariablesRespuesta,
} from '@originacion/contracts';
import { PUBLICACION_SCHEMA } from '../publicacion/publicacion.repository.js';
import { SpannerService, type Fila } from '../spanner/index.js';

interface FilaMetadata extends Fila {
  tabla: string;
  columna: string;
  posicion: number | string | null;
  tipoDato: string | null;
  anulable: boolean | null;
  descripcion: string | null;
  fechaCarga: string | Date | null;
  enRestriccion: boolean;
  enNovedad: boolean;
}

interface FilaConteo extends Fila {
  tabla: string;
  total: number | string;
}

/** Fila → contrato. Si la fila no cumple el contrato falla sin incluir sus valores. */
function aColumna(fila: FilaMetadata): ColumnaMetadataCatalogo {
  const resultado = ColumnaMetadataSchema.safeParse({
    tabla: fila.tabla,
    columna: fila.columna,
    posicion: fila.posicion === null ? null : Number(fila.posicion),
    tipoDato: fila.tipoDato,
    anulable: fila.anulable,
    descripcion: fila.descripcion,
    fechaCarga: fila.fechaCarga === null ? null : new Date(fila.fechaCarga).toISOString(),
    enRestriccion: fila.enRestriccion,
    enNovedad: fila.enNovedad,
  });
  if (!resultado.success) throw new Error('Una columna de la metadata no cumple el contrato');
  return resultado.data;
}

type UsoVariable = NonNullable<VariablesQuery['uso']>;

/*
 * Uso en restricciones y novedades. Los LEFT JOIN a subconsultas no correlacionadas (una fila por columna usada)
 * reemplazan a los EXISTS correlacionados, que tardaban de 1,7 a 4 s en el emulador; con los JOIN la consulta
 * tarda unos 20 ms y devuelve los mismos resultados. Restricciones: criterio de la publicación (solo el nombre de
 * la columna). Novedades: solo del mismo tablón que la columna.
 */
const USO_JOINS = `LEFT JOIN (SELECT DISTINCT c AS col FROM mantenedor_config.filtro AS f, UNNEST(f.codigos) AS c
                     WHERE f.etapa = 'RESTRICCION' AND f.eliminado = FALSE) AS r
                ON r.col = m.NOMBRE_COLUMNA
              LEFT JOIN (SELECT DISTINCT f.grupo AS tabla, c AS col FROM mantenedor_config.filtro AS f, UNNEST(f.codigos) AS c
                     WHERE f.etapa = 'NOVEDAD' AND f.eliminado = FALSE) AS n
                ON n.tabla = m.NOMBRE_TABLA AND n.col = m.NOMBRE_COLUMNA`;
/** Columna calculada por `USO_JOINS`: la columna está en restricciones. */
const EN_RESTRICCION = 'r.col IS NOT NULL';
/** Columna calculada por `USO_JOINS`: la columna está en novedades de su mismo tablón. */
const EN_NOVEDAD = 'n.col IS NOT NULL';

/** `uso` (ya validado) → condición fija del `WHERE`; nunca se concatena el valor recibido. */
const CONDICION_USO: Record<UsoVariable, string> = {
  con: `(${EN_RESTRICCION} OR ${EN_NOVEDAD})`,
  sin: `NOT (${EN_RESTRICCION} OR ${EN_NOVEDAD})`,
  restriccion: EN_RESTRICCION,
  novedad: EN_NOVEDAD,
};

/**
 * Todo el SQL del catálogo de variables: lee `METADATA_TABLONES_ORIGINACION` del schema de publicación. Los valores
 * viajan solo como parámetros; el nombre del schema es un identificador (no puede ser parámetro) y llega solo
 * desde `PUBLICACION_SCHEMA`, ya validado al arrancar.
 */
@Injectable()
export class VariablesRepository {
  private readonly tabla: string;

  constructor(
    private readonly spanner: SpannerService,
    @Inject(PUBLICACION_SCHEMA) schema: string,
  ) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(schema)) throw new Error('PUBLICACION_SCHEMA inválido');
    this.tabla = `\`${schema}\`.METADATA_TABLONES_ORIGINACION`;
  }

  /**
   * Las columnas del tablón pedido (o de todos) cuyo nombre o descripción contiene `texto` (ya en minúscula),
   * por tablón, posición y columna, con su uso en restricciones y novedades (`filtro`), filtradas por `uso` si se pide; más el conteo por tablón de toda la metadata, sin filtros.
   */
  async listar(filtro: {
    tabla?: string;
    texto?: string;
    uso?: UsoVariable;
  }): Promise<Pick<VariablesRespuesta, 'items' | 'tablas'>> {
    const partes = ['TRUE'];
    const params: Record<string, unknown> = {};
    if (filtro.tabla !== undefined) {
      partes.push('m.NOMBRE_TABLA = @tabla');
      params['tabla'] = filtro.tabla;
    }
    if (filtro.texto !== undefined && filtro.texto !== '') {
      partes.push(
        "(STRPOS(LOWER(m.NOMBRE_COLUMNA), @texto) > 0 OR STRPOS(LOWER(COALESCE(m.DESCRIPCION_COLUMNA, '')), @texto) > 0)",
      );
      params['texto'] = filtro.texto;
    }
    if (filtro.uso !== undefined) partes.push(CONDICION_USO[filtro.uso]);
    const filas = await this.spanner.consultar<FilaMetadata>(
      `SELECT m.NOMBRE_TABLA AS tabla, m.NOMBRE_COLUMNA AS columna, m.POSICION AS posicion,
              m.TIPO_DATO_BQ AS tipoDato, m.ES_ANULABLE AS anulable, m.DESCRIPCION_COLUMNA AS descripcion,
              m.FECHA_CARGA AS fechaCarga,
              ${EN_RESTRICCION} AS enRestriccion,
              ${EN_NOVEDAD} AS enNovedad
       FROM ${this.tabla} AS m
       ${USO_JOINS}
       WHERE ${partes.join(' AND ')}
       ORDER BY m.NOMBRE_TABLA, m.POSICION, m.NOMBRE_COLUMNA`,
      params,
    );
    const conteos = await this.spanner.consultar<FilaConteo>(
      `SELECT NOMBRE_TABLA AS tabla, COUNT(*) AS total FROM ${this.tabla} GROUP BY NOMBRE_TABLA ORDER BY NOMBRE_TABLA`,
    );
    return {
      items: filas.map(aColumna),
      tablas: conteos.map((c) => ({ tabla: c.tabla, total: Number(c.total) })),
    };
  }

  /**
   * Descripción de las columnas que usa alguna restricción no eliminada. Omite las nulas o vacías; si la columna está
   * en varios tablones queda la del primero en orden alfabético. SQL fijo, sin parámetros; el JOIN a una subconsulta
   * no correlacionada evita los `EXISTS` lentos en el emulador.
   */
  async descripcionesRestricciones(): Promise<Record<string, string>> {
    const filas = await this.spanner.consultar<{ columna: string; descripcion: string }>(
      `SELECT m.NOMBRE_COLUMNA AS columna, m.DESCRIPCION_COLUMNA AS descripcion
       FROM ${this.tabla} AS m
       JOIN (SELECT DISTINCT c AS col FROM mantenedor_config.filtro AS f, UNNEST(f.codigos) AS c
             WHERE f.etapa = 'RESTRICCION' AND f.eliminado = FALSE) AS r
         ON r.col = m.NOMBRE_COLUMNA
       WHERE m.DESCRIPCION_COLUMNA IS NOT NULL AND TRIM(m.DESCRIPCION_COLUMNA) != ''
       ORDER BY m.NOMBRE_COLUMNA, m.NOMBRE_TABLA`,
    );
    const descripciones: Record<string, string> = {};
    for (const { columna, descripcion } of filas) descripciones[columna] ??= descripcion;
    return descripciones;
  }
}
