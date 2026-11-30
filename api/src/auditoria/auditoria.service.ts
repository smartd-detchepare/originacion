import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Rol, Seccion, Usuario } from '@originacion/contracts';
import type { Tx } from '../spanner/index.js';
import type { AccionAuditoria } from './accion.js';
import { AuditoriaRepository } from './auditoria.repository.js';

/** Un ítem modificado dentro del lote. */
export interface EntradaAuditoria {
  entidad: 'filtro' | 'parametro_proceso' | 'excepcion_rut' | 'variable' | 'usuario';
  /** Id del ítem; en `excepcion_rut` es el RUT (la tabla de auditoría es el único lugar de la API donde puede guardarse). */
  entidadId: string;
  seccion: Seccion | 'excepciones' | 'variables' | 'usuarios';
  accion: AccionAuditoria;
  antes: unknown;
  despues: unknown;
  /** Versión de la fila tras el cambio. */
  version: number;
  /** `'Ana Rojas v7'` si se resolvió un conflicto conservando la versión propia. */
  sobrescribio?: string;
}

export interface LoteAuditoria {
  comentario?: string;
  /** Versión global de la configuración tras este lote. */
  configVersion: number;
  entradas: readonly EntradaAuditoria[];
}

@Injectable()
export class AuditoriaService {
  constructor(private readonly repositorio: AuditoriaRepository) {}

  /**
   * Inserta el `lote_cambio` y una fila de `auditoria` por entrada, en la transacción `tx` del llamador
   * (el commit lo hace `runInTransaction`: lote, auditoría y cambios van o no van juntos). Devuelve el id del lote.
   */
  async registrar(tx: Tx, usuario: Usuario, lote: LoteAuditoria): Promise<string> {
    const loteId = randomUUID();
    const comentario = lote.comentario !== undefined && lote.comentario !== '' ? lote.comentario : null;
    const autor: { usuario: string; usuarioNombre: string; rol: Rol } = {
      usuario: usuario.correo,
      usuarioNombre: usuario.nombre,
      rol: usuario.rol,
    };
    await this.repositorio.insertarLote(tx, {
      id: loteId,
      configVersion: lote.configVersion,
      ...autor,
      comentario,
      cantidad: lote.entradas.length,
    });
    for (const e of lote.entradas) {
      await this.repositorio.insertarEntrada(tx, {
        id: randomUUID(),
        loteId,
        entidad: e.entidad,
        entidadId: e.entidadId,
        seccion: e.seccion,
        accion: e.accion,
        antes: e.antes,
        despues: e.despues,
        version: e.version,
        ...autor,
        comentario,
        sobrescribio: e.sobrescribio ?? null,
      });
    }
    return loteId;
  }
}
