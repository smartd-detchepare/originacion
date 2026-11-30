import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CrearUsuario,
  EditarUsuario,
  Usuario,
  UsuarioEscrituraRespuesta,
  UsuariosRespuesta,
  UsuarioRegistrado,
} from '@originacion/contracts';
import type { AccionAuditoria } from '../auditoria/accion.js';
import { AuditoriaService, type EntradaAuditoria } from '../auditoria/auditoria.service.js';
import {
  ConflictoUsuarioException,
  CorreoDuplicadoException,
  UltimoAdminException,
} from '../common/errores-dominio.js';
import { ValidacionException } from '../common/zod/index.js';
import { ConfiguracionRepository } from '../configuracion/configuracion.repository.js';
import { SpannerService, type Tx } from '../spanner/index.js';
import { UsuariosRepository, type DatosUsuario } from './usuarios.repository.js';

const CAMPOS = ['nombre', 'rol', 'activo'] as const;

const datosDe = (u: UsuarioRegistrado): DatosUsuario => ({
  correo: u.correo,
  nombre: u.nombre,
  rol: u.rol,
  activo: u.activo,
});

/**
 * Usuarios del login simulado (solo Admin, solo `AUTH_MODE=local`). Cada escritura va en UNA transacción: usuario,
 * `lote_cambio` y `auditoria` (sección `usuarios`). Los errores se lanzan dentro de la transacción: hacen rollback.
 * Regla: ninguna escritura puede dejar el sistema sin al menos un Admin activo (409 `ULTIMO_ADMIN`).
 */
@Injectable()
export class UsuariosService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repositorio: UsuariosRepository,
    private readonly configuracion: ConfiguracionRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** `GET /usuarios`. */
  async listar(): Promise<UsuariosRespuesta> {
    const items = await this.repositorio.listar();
    return { items, total: items.length };
  }

  /** `POST /usuarios`: correo repetido → 409 `CORREO_DUPLICADO`. */
  async crear(usuario: Usuario, cuerpo: CrearUsuario): Promise<UsuarioEscrituraRespuesta> {
    const id = randomUUID();
    const datos: DatosUsuario = { ...cuerpo, correo: cuerpo.correo.trim().toLowerCase() };
    const loteId = await this.spanner.runInTransaction(async (tx) => {
      if (await this.repositorio.correoEnUso(tx, datos.correo)) throw new CorreoDuplicadoException();
      await this.repositorio.insertar(tx, id, datos, usuario);
      return this.registrar(tx, usuario, {
        entidad: 'usuario',
        entidadId: id,
        seccion: 'usuarios',
        accion: 'crear',
        antes: null,
        despues: datos,
        version: 1,
      });
    });
    return { usuario: await this.releer(id), loteId };
  }

  /**
   * `PATCH /usuarios/:id`. Orden: existencia (404) → versión (409 con el usuario del servidor) → sin cambios (400) →
   * último Admin (409) → escritura y auditoría. Solo cambia `activo` → `activar`/`desactivar`; otro cambio → `editar`.
   */
  async editar(usuario: Usuario, id: string, cuerpo: EditarUsuario): Promise<UsuarioEscrituraRespuesta> {
    const loteId = await this.spanner.runInTransaction(async (tx) => {
      const actual = await this.repositorio.leer(id, tx);
      if (actual === undefined) throw new NotFoundException({ code: 'NO_ENCONTRADO', message: 'El usuario no existe' });
      if (actual.version !== cuerpo.version) throw new ConflictoUsuarioException(actual);
      const antes = datosDe(actual);
      const datos: DatosUsuario = {
        correo: antes.correo,
        nombre: cuerpo.nombre ?? antes.nombre,
        rol: cuerpo.rol ?? antes.rol,
        activo: cuerpo.activo ?? antes.activo,
      };
      const cambiados = CAMPOS.filter((c) => datos[c] !== antes[c]);
      if (cambiados.length === 0) {
        throw new ValidacionException([{ ruta: '', mensaje: 'No hay cambios que guardar' }]);
      }
      const eraAdminActivo = antes.rol === 'Admin' && antes.activo;
      const seguiraAdminActivo = datos.rol === 'Admin' && datos.activo;
      if (eraAdminActivo && !seguiraAdminActivo && (await this.repositorio.contarAdminsActivos(tx)) <= 1) {
        throw new UltimoAdminException();
      }

      await this.repositorio.actualizar(tx, id, cuerpo.version, datos, usuario);
      const accion: AccionAuditoria =
        cambiados.length === 1 && cambiados[0] === 'activo' ? (datos.activo ? 'activar' : 'desactivar') : 'editar';
      return this.registrar(tx, usuario, {
        entidad: 'usuario',
        entidadId: id,
        seccion: 'usuarios',
        accion,
        antes,
        despues: datos,
        version: actual.version + 1,
      });
    });
    return { usuario: await this.releer(id), loteId };
  }

  /** Lote de una sola entrada. Los usuarios no suben la versión global de la configuración. */
  private async registrar(tx: Tx, usuario: Usuario, entrada: EntradaAuditoria): Promise<string> {
    return this.auditoria.registrar(tx, usuario, {
      configVersion: await this.configuracion.leerVersion(tx),
      entradas: [entrada],
    });
  }

  /** Se relee después del commit: `actualizado_en` es PENDING_COMMIT_TIMESTAMP y no se puede leer antes. */
  private async releer(id: string): Promise<UsuarioRegistrado> {
    const fila = await this.repositorio.leer(id);
    if (fila === undefined) throw new Error('El usuario guardado no se pudo leer');
    return fila;
  }
}
