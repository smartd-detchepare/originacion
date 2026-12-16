import { Injectable } from '@nestjs/common';
import { UsuarioRegistradoSchema, type Rol, type Usuario, type UsuarioRegistrado } from '@originacion/contracts';
import { SpannerService, type Fila, type Tx } from '../spanner/index.js';

/** Algo que sabe leer: la transacción de `runInTransaction` o, sin ella, el cliente. */
export type Lector = Pick<Tx, 'consultar'>;

const COLUMNAS = 'id, correo, nombre, rol, activo, version, creado_en, actualizado_en, actualizado_por';

interface FilaUsuario extends Fila {
  id: string;
  correo: string;
  nombre: string;
  rol: string;
  activo: boolean;
  version: number | string;
  creado_en: string | Date;
  actualizado_en: string | Date;
  actualizado_por: string;
}

const iso = (valor: string | Date): string => new Date(valor).toISOString();

/** Fila → contrato. Si la fila no cumple el contrato falla sin incluir sus valores. */
function aUsuario(fila: FilaUsuario): UsuarioRegistrado {
  const resultado = UsuarioRegistradoSchema.safeParse({
    id: fila.id,
    correo: fila.correo,
    nombre: fila.nombre,
    rol: fila.rol,
    activo: fila.activo,
    version: Number(fila.version),
    creadoEn: iso(fila.creado_en),
    actualizadoEn: iso(fila.actualizado_en),
    actualizadoPor: fila.actualizado_por,
  });
  if (!resultado.success) throw new Error('Un usuario guardado no cumple el contrato');
  return resultado.data;
}

/** Datos editables de un usuario (sin versión ni autoría). */
export interface DatosUsuario {
  correo: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

/** Todo el SQL de `usuario`. Los valores viajan solo como parámetros. */
@Injectable()
export class UsuariosRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** Todos los usuarios (activos e inactivos), por nombre. */
  async listar(): Promise<UsuarioRegistrado[]> {
    const filas = await this.spanner.consultar<FilaUsuario>(
      `SELECT ${COLUMNAS} FROM mantenedor_config.usuario ORDER BY LOWER(nombre), correo`,
    );
    return filas.map(aUsuario);
  }

  /** El usuario con ese id (`undefined` si no existe). Sin `tx` lee fuera de transacción. */
  async leer(id: string, tx?: Lector): Promise<UsuarioRegistrado | undefined> {
    const [fila] = await (tx ?? this.spanner).consultar<FilaUsuario>(
      `SELECT ${COLUMNAS} FROM mantenedor_config.usuario WHERE id = @id`,
      {
        id,
      },
    );
    return fila === undefined ? undefined : aUsuario(fila);
  }

  /** ¿Ya hay un usuario con ese correo? (`correo` en minúsculas). */
  async correoEnUso(tx: Tx, correo: string): Promise<boolean> {
    const filas = await tx.consultar('SELECT id FROM mantenedor_config.usuario WHERE correo = @correo LIMIT 1', {
      correo,
    });
    return filas.length > 0;
  }

  /** Cantidad de Admin activos, leída dentro de la transacción. */
  async contarAdminsActivos(tx: Tx): Promise<number> {
    const [fila] = await tx.consultar<{ n: number | string }>(
      `SELECT COUNT(*) AS n FROM mantenedor_config.usuario WHERE rol = 'Admin' AND activo`,
    );
    return Number(fila?.n ?? 0);
  }

  /** Inserta un usuario nuevo con versión 1. */
  async insertar(tx: Tx, id: string, datos: DatosUsuario, usuario: Usuario): Promise<void> {
    const afectadas = await tx.ejecutar(
      `INSERT INTO mantenedor_config.usuario (id, correo, nombre, rol, activo, version, creado_en, actualizado_en, actualizado_por)
       VALUES (@id, @correo, @nombre, @rol, @activo, 1, PENDING_COMMIT_TIMESTAMP(), PENDING_COMMIT_TIMESTAMP(), @por)`,
      { id, ...datos, por: usuario.correo },
    );
    if (afectadas !== 1) throw new Error('No se pudo insertar el usuario');
  }

  /** Actualiza nombre, rol y estado si el usuario sigue en la versión base; deja `version + 1`. */
  async actualizar(tx: Tx, id: string, versionBase: number, datos: DatosUsuario, usuario: Usuario): Promise<void> {
    const afectadas = await tx.ejecutar(
      `UPDATE mantenedor_config.usuario
       SET nombre = @nombre, rol = @rol, activo = @activo, version = version + 1,
           actualizado_en = PENDING_COMMIT_TIMESTAMP(), actualizado_por = @por
       WHERE id = @id AND version = @versionBase`,
      { id, versionBase, nombre: datos.nombre, rol: datos.rol, activo: datos.activo, por: usuario.correo },
      { versionBase: 'int64' },
    );
    if (afectadas !== 1) throw new Error('No se pudo actualizar el usuario');
  }
}
