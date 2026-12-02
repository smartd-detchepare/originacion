import { Inject, Injectable } from '@nestjs/common';
import { ColumnaMetadataSchema, type ColumnaMetadataCatalogo, type VariablesRespuesta } from '@originacion/contracts';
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
   * por tablón, posición y columna, con su uso en restricciones y novedades (`filtro`); más el conteo por tablón de toda la metadata, sin filtros.
   */
  async listar(filtro: { tabla?: string; texto?: string }): Promise<Pick<VariablesRespuesta, 'items' | 'tablas'>> {
    const partes = ['TRUE'];
    const params: Record<string, unknown> = {};
    if (filtro.tabla !== undefined) {
      partes.push('NOMBRE_TABLA = @tabla');
      params['tabla'] = filtro.tabla;
    }
    if (filtro.texto !== undefined && filtro.texto !== '') {
      partes.push(
        "(STRPOS(LOWER(NOMBRE_COLUMNA), @texto) > 0 OR STRPOS(LOWER(COALESCE(DESCRIPCION_COLUMNA, '')), @texto) > 0)",
      );
      params['texto'] = filtro.texto;
    }
    const filas = await this.spanner.consultar<FilaMetadata>(
      `SELECT NOMBRE_TABLA AS tabla, NOMBRE_COLUMNA AS columna, POSICION AS posicion, TIPO_DATO_BQ AS tipoDato,
              ES_ANULABLE AS anulable, DESCRIPCION_COLUMNA AS descripcion, FECHA_CARGA AS fechaCarga,
              EXISTS (SELECT 1 FROM filtro AS f, UNNEST(f.codigos) AS c
                      WHERE f.etapa = 'RESTRICCION' AND f.eliminado = FALSE AND c = m.NOMBRE_COLUMNA) AS enRestriccion,
              EXISTS (SELECT 1 FROM filtro AS f, UNNEST(f.codigos) AS c
                      WHERE f.etapa = 'NOVEDAD' AND f.eliminado = FALSE AND f.grupo = m.NOMBRE_TABLA
                        AND c = m.NOMBRE_COLUMNA) AS enNovedad
       FROM ${this.tabla} AS m
       WHERE ${partes.join(' AND ')}
       ORDER BY NOMBRE_TABLA, POSICION, NOMBRE_COLUMNA`,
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
}
