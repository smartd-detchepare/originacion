import { Injectable } from '@nestjs/common';
import {
  hoyISO,
  ZONA_NEGOCIO,
  type Excepcion,
  type ExcepcionesQuery,
  type ExcepcionPublicable,
  type ExcepcionesRespuesta,
  type ExcepcionServidor,
  type GuardarExcepciones,
  type GuardarExcepcionesRespuesta,
  type OperacionExcepcion,
  type Usuario,
} from '@originacion/contracts';
import type { EntradaAuditoria } from '../auditoria/auditoria.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import { ConflictoExcepcionesException } from '../common/errores-dominio.js';
import { Reloj } from '../common/reloj.js';
import { ValidacionException } from '../common/zod/index.js';
import { BloqueoService } from '../configuracion/bloqueo.service.js';
import { ConfiguracionRepository } from '../configuracion/configuracion.repository.js';
import { PublicacionService } from '../publicacion/publicacion.service.js';
import { Notificador } from '../notificaciones/notificador.js';
import { SpannerService } from '../spanner/index.js';
import { ExcepcionesRepository, type DatosExcepcion, type FilaExcepcionLeida } from './excepciones.repository.js';

/** `vigente` hasta el último día inclusive; sin fecha no vence. */
export const estadoDe = (vigenteHasta: string | null, hoy: string): Excepcion['estado'] =>
  vigenteHasta === null || vigenteHasta >= hoy ? 'vigente' : 'vencida';

const conEstado = (fila: FilaExcepcionLeida, hoy: string): Excepcion => ({
  ...fila,
  estado: estadoDe(fila.vigenteHasta, hoy),
});

/** Lo que va a `auditoria.antes/despues`: nunca el RUT (queda solo en `entidad_id`). */
const datosAuditoria = (d: DatosExcepcion): DatosExcepcion => ({
  tipo: d.tipo,
  motivo: d.motivo,
  vigenteHasta: d.vigenteHasta,
});

const MENSAJE_FECHA = 'La fecha de vigencia no puede ser anterior a hoy';

@Injectable()
export class ExcepcionesService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repositorio: ExcepcionesRepository,
    private readonly configuracion: ConfiguracionRepository,
    private readonly auditoria: AuditoriaService,
    private readonly bloqueo: BloqueoService,
    private readonly reloj: Reloj,
    private readonly notificador: Notificador,
    private readonly publicacion: PublicacionService,
  ) {}

  /** `GET /excepciones`: una página con el estado vigente/vencida según el día de hoy en `America/Santiago`. */
  async listar(consulta: ExcepcionesQuery): Promise<ExcepcionesRespuesta> {
    const hoy = hoyISO(this.reloj.ahora(), ZONA_NEGOCIO);
    const texto = consulta.q?.toLowerCase() ?? '';
    const rut = texto.replace(/[.\-\s]/g, '');
    const { filas, total } = await this.repositorio.listar(
      {
        ...(consulta.tipo !== undefined ? { tipo: consulta.tipo } : {}),
        ...(texto !== '' ? { texto } : {}),
        ...(rut !== '' ? { rut } : {}),
      },
      consulta.pagina,
      consulta.tamano,
    );
    return { items: filas.map((f) => conEstado(f, hoy)), total, pagina: consulta.pagina, tamano: consulta.tamano };
  }

  /**
   * `POST /excepciones/cambios`: agregar, editar y quitar en UNA transacción (todo o nada). Cualquier error (423, 400,
   * 409 o inesperado) se lanza dentro de ella y hace rollback. Orden: bloqueo (423) → RUT repetidos en el lote (400) →
   * existencia y versiones (409) → fecha de vigencia (400) → escritura y auditoría. Ningún error lleva RUT.
   * `runInTransaction` puede reintentar `fn` si Spanner aborta (p. ej. dos usuarios agregando el mismo RUT a la vez:
   * en el reintento el RUT ya existe y responde 409): `fn` no tiene efectos fuera de la transacción.
   */
  async guardar(usuario: Usuario, solicitud: GuardarExcepciones): Promise<GuardarExcepcionesRespuesta> {
    const operaciones: readonly (readonly [OperacionExcepcion, readonly { rut: string }[]])[] = [
      ['agregar', solicitud.agregar],
      ['editar', solicitud.editar],
      ['quitar', solicitud.quitar],
    ];
    const ruts = operaciones.flatMap(([, lista]) => lista.map((o) => o.rut));

    const { loteId } = await this.spanner.runInTransaction(async (tx) => {
      const ahora = this.reloj.ahora();
      await this.bloqueo.exigirDesbloqueado(tx, ahora);

      const vistos = new Set<string>();
      const repetidos = operaciones.flatMap(([operacion, lista]) =>
        lista.flatMap((o, i) => {
          const repetido = vistos.has(o.rut);
          vistos.add(o.rut);
          return repetido ? [{ ruta: `${operacion}.${i}.rut`, mensaje: 'El RUT viene repetido en el lote' }] : [];
        }),
      );
      if (repetidos.length > 0) throw new ValidacionException(repetidos);

      const actuales = new Map((await this.repositorio.leer(ruts, tx)).map((f) => [f.rut, f]));
      const conflictos = [
        ...solicitud.agregar.flatMap((o, indice) => {
          const actual = actuales.get(o.rut);
          return actual === undefined
            ? []
            : [{ operacion: 'agregar' as const, indice, servidor: sinRut(actual, ahora) }];
        }),
        ...solicitud.editar.flatMap((o, indice) => {
          const actual = actuales.get(o.rut);
          return actual?.version === o.version
            ? []
            : [{ operacion: 'editar' as const, indice, servidor: actual ? sinRut(actual, ahora) : null }];
        }),
        ...solicitud.quitar.flatMap((o, indice) => {
          const actual = actuales.get(o.rut);
          return actual?.version === o.version
            ? []
            : [{ operacion: 'quitar' as const, indice, servidor: actual ? sinRut(actual, ahora) : null }];
        }),
      ];
      if (conflictos.length > 0) throw new ConflictoExcepcionesException(conflictos);

      const hoy = hoyISO(ahora, ZONA_NEGOCIO);
      const fechasMalas = [
        ...solicitud.agregar.flatMap((o, i) =>
          o.vigenteHasta !== null && o.vigenteHasta < hoy
            ? [{ ruta: `agregar.${i}.vigenteHasta`, mensaje: MENSAJE_FECHA }]
            : [],
        ),
        // Al editar se puede conservar una fecha ya vencida (solo cambia el motivo o la decisión).
        ...solicitud.editar.flatMap((o, i) =>
          o.vigenteHasta !== null && o.vigenteHasta < hoy && o.vigenteHasta !== actuales.get(o.rut)?.vigenteHasta
            ? [{ ruta: `editar.${i}.vigenteHasta`, mensaje: MENSAJE_FECHA }]
            : [],
        ),
      ];
      if (fechasMalas.length > 0) throw new ValidacionException(fechasMalas);

      // Lectura previa para publicar (antes de cualquier DML): configuración, excepciones y lo publicado.
      const previa = await this.publicacion.leerPrevia(tx, true);
      const items = previa === null ? [] : await this.configuracion.leerItems(tx);
      const publicables = new Map(
        (previa === null ? [] : await this.repositorio.leerTodas(tx)).map((f): [string, ExcepcionPublicable] => [
          f.rut,
          f,
        ]),
      );
      const sello = { actualizadoPor: usuario.correo, actualizadoEn: ahora.toISOString() };
      for (const o of [...solicitud.agregar, ...solicitud.editar]) {
        publicables.set(o.rut, { rut: o.rut, tipo: o.tipo, motivo: o.motivo, vigenteHasta: o.vigenteHasta, ...sello });
      }
      for (const o of solicitud.quitar) publicables.delete(o.rut);

      const entradas: EntradaAuditoria[] = [];
      for (const o of solicitud.agregar) {
        const datos = { tipo: o.tipo, motivo: o.motivo, vigenteHasta: o.vigenteHasta };
        await this.repositorio.insertar(tx, o.rut, datos, usuario);
        entradas.push({
          entidad: 'excepcion_rut',
          entidadId: o.rut,
          seccion: 'excepciones',
          accion: 'crear',
          antes: null,
          despues: datosAuditoria(datos),
          version: 1,
        });
      }
      for (const o of solicitud.editar) {
        const actual = actuales.get(o.rut) as FilaExcepcionLeida; // existe: ya se comprobó arriba
        const datos = { tipo: o.tipo, motivo: o.motivo, vigenteHasta: o.vigenteHasta };
        await this.repositorio.actualizar(tx, o.rut, o.version, datos, usuario);
        entradas.push({
          entidad: 'excepcion_rut',
          entidadId: o.rut,
          seccion: 'excepciones',
          accion: 'editar',
          antes: datosAuditoria(actual),
          despues: datosAuditoria(datos),
          version: actual.version + 1,
          ...(o.sobrescribe !== undefined ? { sobrescribio: o.sobrescribe } : {}),
        });
      }
      for (const o of solicitud.quitar) {
        const actual = actuales.get(o.rut) as FilaExcepcionLeida;
        await this.repositorio.eliminar(tx, o.rut, o.version);
        entradas.push({
          entidad: 'excepcion_rut',
          entidadId: o.rut,
          seccion: 'excepciones',
          accion: 'eliminar',
          antes: datosAuditoria(actual),
          despues: null,
          version: actual.version + 1,
          ...(o.sobrescribe !== undefined ? { sobrescribio: o.sobrescribe } : {}),
        });
      }

      // Las excepciones llevan su propia versión por RUT: no suben la versión global de la configuración.
      const id = await this.auditoria.registrar(tx, usuario, {
        ...(solicitud.comentario !== undefined ? { comentario: solicitud.comentario } : {}),
        configVersion: await this.configuracion.leerVersion(tx),
        entradas,
      });
      await this.publicacion.publicar(tx, previa, { items, excepciones: [...publicables.values()] }, usuario, ahora);
      return { loteId: id };
    });

    // Ya confirmada la transacción: se avisa sin esperar. Un fallo de notificación nunca cambia la respuesta.
    try {
      void this.notificador.notificarLote(loteId).catch(() => undefined);
    } catch {
      /* El notificador no debe lanzar; el guardado ya está confirmado. */
    }
    // Las filas se releen después del commit: `actualizado_en` es PENDING_COMMIT_TIMESTAMP y no se puede leer antes.
    const guardados = [...solicitud.agregar, ...solicitud.editar].map((o) => o.rut);
    const hoy = hoyISO(this.reloj.ahora(), ZONA_NEGOCIO);
    const filas = new Map((await this.repositorio.leer(guardados)).map((f) => [f.rut, f]));
    return {
      items: guardados.flatMap((rut) => {
        const fila = filas.get(rut);
        return fila === undefined ? [] : [conEstado(fila, hoy)];
      }),
      quitados: solicitud.quitar.map((o) => o.rut),
      loteId,
    };
  }
}

/** La fila del servidor para un 409: campo a campo, sin el RUT. */
function sinRut(fila: FilaExcepcionLeida, ahora: Date): ExcepcionServidor {
  return {
    tipo: fila.tipo,
    motivo: fila.motivo,
    vigenteHasta: fila.vigenteHasta,
    estado: estadoDe(fila.vigenteHasta, hoyISO(ahora, ZONA_NEGOCIO)),
    version: fila.version,
    creadoPor: fila.creadoPor,
    creadoNombre: fila.creadoNombre,
    creadoEn: fila.creadoEn,
    actualizadoPor: fila.actualizadoPor,
    actualizadoEn: fila.actualizadoEn,
  };
}
