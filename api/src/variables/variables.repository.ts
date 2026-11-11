import { Injectable } from '@nestjs/common';
import { VariableSchema, type Usuario, type Variable, type VariablesQuery } from '@originacion/contracts';
import { SpannerService, type Fila, type Tx } from '../spanner/index.js';

/** Algo que sabe leer: la transacción de `runInTransaction` o, sin ella, el cliente (lectura de un solo uso). */
export type Lector = Pick<Tx, 'consultar'>;

const COLUMNAS = `id, codigo, nombre, diccionario, tipo, descripcion, activa, version, eliminado_en IS NOT NULL AS eliminada,
  creado_en, actualizado_en, actualizado_por`;

interface FilaVariable extends Fila {
  id: string;
  codigo: string;
  nombre: string;
  diccionario: string;
  tipo: string;
  descripcion: string;
  activa: boolean;
  version: number | string;
  eliminada: boolean;
  creado_en: string | Date;
  actualizado_en: string | Date;
  actualizado_por: string;
}

/** Una ficha leída; `eliminada` distingue el borrado lógico (las fichas eliminadas nunca salen en el listado). */
export interface FichaLeida {
  variable: Variable;
  eliminada: boolean;
}

const iso = (valor: string | Date): string => new Date(valor).toISOString();

/** Fila → contrato. Si la fila no cumple el contrato falla sin incluir sus valores. */
function aFicha(fila: FilaVariable): FichaLeida {
  const resultado = VariableSchema.safeParse({
    id: fila.id,
    codigo: fila.codigo,
    nombre: fila.nombre,
    diccionario: fila.diccionario,
    tipo: fila.tipo,
    descripcion: fila.descripcion,
    activa: fila.activa,
    version: Number(fila.version),
    creadoEn: iso(fila.creado_en),
    actualizadoEn: iso(fila.actualizado_en),
    actualizadoPor: fila.actualizado_por,
  });
  if (!resultado.success) throw new Error('Una variable guardada no cumple el contrato');
  return { variable: resultado.data, eliminada: fila.eliminada };
}

/** Datos editables de una ficha (sin versión, autoría ni estado de borrado). */
export interface DatosVariable {
  codigo: string;
  nombre: string;
  diccionario: Variable['diccionario'];
  tipo: Variable['tipo'];
  descripcion: string;
  activa: boolean;
}

/** Todo el SQL de `variable`. Los valores viajan solo como parámetros. */
@Injectable()
export class VariablesRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** Las fichas no eliminadas (activas e inactivas), ordenadas por código. `texto` ya viene en minúscula. */
  async listar(filtro: Pick<VariablesQuery, 'diccionario'> & { texto?: string }): Promise<Variable[]> {
    const partes = ['eliminado_en IS NULL'];
    const params: Record<string, unknown> = {};
    if (filtro.diccionario !== undefined) {
      partes.push('diccionario = @diccionario');
      params['diccionario'] = filtro.diccionario;
    }
    if (filtro.texto !== undefined && filtro.texto !== '') {
      partes.push(
        '(STRPOS(LOWER(codigo), @texto) > 0 OR STRPOS(LOWER(nombre), @texto) > 0 OR STRPOS(LOWER(descripcion), @texto) > 0)',
      );
      params['texto'] = filtro.texto;
    }
    const filas = await this.spanner.consultar<FilaVariable>(
      `SELECT ${COLUMNAS} FROM variable WHERE ${partes.join(' AND ')} ORDER BY codigo, id`,
      params,
    );
    return filas.map((f) => aFicha(f).variable);
  }

  /** La ficha con ese id, eliminada o no (`undefined` si nunca existió). Sin `tx` lee fuera de transacción. */
  async leer(id: string, tx?: Lector): Promise<FichaLeida | undefined> {
    const [fila] = await (tx ?? this.spanner).consultar<FilaVariable>(
      `SELECT ${COLUMNAS} FROM variable WHERE id = @id`,
      { id },
    );
    return fila === undefined ? undefined : aFicha(fila);
  }

  /** ¿Otra ficha no eliminada usa ese código (sin distinguir mayúsculas)? `exceptoId`: la ficha que se está editando. */
  async codigoEnUso(tx: Tx, codigo: string, exceptoId?: string): Promise<boolean> {
    const filas = await tx.consultar(
      `SELECT id FROM variable
       WHERE eliminado_en IS NULL AND LOWER(codigo) = LOWER(@codigo) AND id != @exceptoId
       LIMIT 1`,
      { codigo, exceptoId: exceptoId ?? '' },
    );
    return filas.length > 0;
  }

  /** Inserta una ficha nueva con versión 1. */
  async insertar(tx: Tx, id: string, datos: DatosVariable, usuario: Usuario): Promise<void> {
    const afectadas = await tx.ejecutar(
      `INSERT INTO variable
         (id, codigo, nombre, diccionario, tipo, descripcion, activa, version, creado_en, actualizado_en, actualizado_por)
       VALUES
         (@id, @codigo, @nombre, @diccionario, @tipo, @descripcion, @activa, 1, PENDING_COMMIT_TIMESTAMP(),
          PENDING_COMMIT_TIMESTAMP(), @por)`,
      { id, ...datos, por: usuario.correo },
    );
    if (afectadas !== 1) throw new Error('No se pudo insertar la variable');
  }

  /** Actualiza una ficha vigente si sigue en la versión base; deja `version + 1`. Si no se actualiza, lanza error (rollback). */
  async actualizar(tx: Tx, id: string, versionBase: number, datos: DatosVariable, usuario: Usuario): Promise<void> {
    const afectadas = await tx.ejecutar(
      `UPDATE variable
       SET codigo = @codigo, nombre = @nombre, diccionario = @diccionario, tipo = @tipo, descripcion = @descripcion,
           activa = @activa, version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP(), actualizado_por = @por
       WHERE id = @id AND version = @versionBase AND eliminado_en IS NULL`,
      { id, versionBase, ...datos, por: usuario.correo },
      { versionBase: 'int64' },
    );
    if (afectadas !== 1) throw new Error('No se pudo actualizar la variable');
  }

  /** Borrado lógico de una ficha vigente en la versión base; deja `version + 1`. */
  async eliminar(tx: Tx, id: string, versionBase: number, usuario: Usuario): Promise<void> {
    const afectadas = await tx.ejecutar(
      `UPDATE variable
       SET eliminado_en = CURRENT_TIMESTAMP(), version = version + 1,
           actualizado_en = PENDING_COMMIT_TIMESTAMP(), actualizado_por = @por
       WHERE id = @id AND version = @versionBase AND eliminado_en IS NULL`,
      { id, versionBase, por: usuario.correo },
      { versionBase: 'int64' },
    );
    if (afectadas !== 1) throw new Error('No se pudo eliminar la variable');
  }
}
