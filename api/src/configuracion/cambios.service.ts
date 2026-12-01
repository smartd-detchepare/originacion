import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  hoyISO,
  limitesMonto,
  limitesSlider,
  mismosLimites,
  ZONA_NEGOCIO,
  type GuardarCambios,
  type GuardarCambiosRespuesta,
  type DataItem,
  type ItemConfig,
  type Usuario,
} from '@originacion/contracts';
import { deducirAccion } from '../auditoria/accion.js';
import { AuditoriaService, type EntradaAuditoria } from '../auditoria/auditoria.service.js';
import { ConflictoException } from '../common/errores-dominio.js';
import { Reloj } from '../common/reloj.js';
import { ValidacionException } from '../common/zod/index.js';
import { PublicacionService } from '../publicacion/publicacion.service.js';
import { Notificador } from '../notificaciones/notificador.js';
import { SpannerService } from '../spanner/index.js';
import { BloqueoService } from './bloqueo.service.js';
import { ConfiguracionRepository, type ActualizacionItem } from './configuracion.repository.js';
import { validarContraDefinicion } from './validacion-definicion.js';

const esFiltro = (item: ItemConfig): boolean => item.seccion === 'restricciones' || item.seccion === 'novedades';

type LimitesEditables = { min?: number; max?: number; montoMin?: number; montoMax?: number };

/** ¿Los límites efectivos de las barras (deslizador o monto) de `data` difieren de los del ítem guardado? */
function cambiaLimites(actual: ItemConfig, data: DataItem): boolean {
  const nueva = data as LimitesEditables;
  if (actual.tipo === 'slider') {
    const antes = limitesSlider({ definicion: actual.definicion, data: actual.data });
    return !mismosLimites(antes, limitesSlider({ definicion: actual.definicion, data: nueva }));
  }
  if (actual.tipo === 'window') {
    return !mismosLimites(limitesMonto({ data: actual.data }), limitesMonto({ data: nueva }));
  }
  return false;
}

@Injectable()
export class CambiosService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repositorio: ConfiguracionRepository,
    private readonly auditoria: AuditoriaService,
    private readonly reloj: Reloj,
    private readonly bloqueo: BloqueoService,
    private readonly notificador: Notificador,
    private readonly publicacion: PublicacionService,
  ) {}

  /**
   * Guarda un lote de cambios: todo o nada, en UNA transacción. Cualquier error (423, 400, 409 o inesperado) se lanza
   * dentro de ella, así que hace rollback y no deja escrituras parciales. Orden de las comprobaciones:
   * bloqueo horario (423) → ítems existentes y sin repetir (400) → versiones (409) → límites de barras solo Admin (403)
   * → definición (400) → escritura.
   * `runInTransaction` puede reintentar `fn` si Spanner aborta: no tiene efectos fuera de la transacción.
   */
  async guardar(usuario: Usuario, solicitud: GuardarCambios): Promise<GuardarCambiosRespuesta> {
    const ids = solicitud.cambios.map((c) => c.id);

    const { configVersion, loteId } = await this.spanner.runInTransaction(async (tx) => {
      const ahora = this.reloj.ahora();

      await this.bloqueo.exigirDesbloqueado(tx, ahora);

      // Se lee TODO antes del primer DML: la configuración completa (para publicar) y, más abajo, lo publicado.
      const configuracion = await this.repositorio.leerItems(tx);
      const actuales = new Map(configuracion.filter((i) => ids.includes(i.id)).map((i) => [i.id, i]));
      const vistos = new Set<string>();
      const inexistentes = solicitud.cambios.flatMap((c, i) => {
        const repetido = vistos.has(c.id);
        vistos.add(c.id);
        if (repetido) return [{ ruta: `cambios.${i}.id`, mensaje: 'El ítem viene repetido en el lote' }];
        return actuales.has(c.id) ? [] : [{ ruta: `cambios.${i}.id`, mensaje: 'El ítem no existe' }];
      });
      if (inexistentes.length > 0) throw new ValidacionException(inexistentes);

      const conflictos = solicitud.cambios.flatMap((c) => {
        const actual = actuales.get(c.id);
        if (actual === undefined || actual.version === c.version) return [];
        const { data, version, por, porNombre, en } = actual;
        return [{ id: c.id, servidor: { data, version, por, porNombre, en } }];
      });
      if (conflictos.length > 0) throw new ConflictoException(conflictos);

      if (
        usuario.rol !== 'Admin' &&
        solicitud.cambios.some((c) => cambiaLimites(actuales.get(c.id) as ItemConfig, c.data))
      ) {
        throw new ForbiddenException({
          code: 'SIN_PERMISO',
          message: 'Solo un administrador puede cambiar los límites de una barra',
        });
      }

      const hoy = hoyISO(ahora, ZONA_NEGOCIO);
      const errores = solicitud.cambios.flatMap((c, i) =>
        validarContraDefinicion(actuales.get(c.id) as ItemConfig, c.data, hoy).map((e) => ({
          ruta: `cambios.${i}.${e.ruta}`,
          mensaje: e.mensaje,
        })),
      );
      if (errores.length > 0) throw new ValidacionException(errores);

      const actualizaciones: ActualizacionItem[] = [];
      const entradas: EntradaAuditoria[] = [];
      for (const c of solicitud.cambios) {
        const actual = actuales.get(c.id) as ItemConfig; // existe: ya se comprobó arriba
        const entidad = esFiltro(actual) ? 'filtro' : 'parametro_proceso';
        actualizaciones.push({ id: c.id, entidad, versionBase: actual.version, data: c.data });
        entradas.push({
          entidad,
          entidadId: c.id,
          seccion: actual.seccion,
          accion: deducirAccion(actual, c.data),
          antes: actual.data,
          despues: c.data,
          version: actual.version + 1,
          ...(c.sobrescribe !== undefined ? { sobrescribio: c.sobrescribe } : {}),
        });
      }

      const previa = await this.publicacion.leerPrevia(tx, false);
      const nuevos = new Map(solicitud.cambios.map((c) => [c.id, c.data]));
      const itemsFinales = configuracion.map((i) => {
        const data = nuevos.get(i.id);
        return data === undefined
          ? i
          : ({
              ...i,
              data,
              version: i.version + 1,
              por: usuario.correo,
              porNombre: usuario.nombre,
              en: ahora.toISOString(),
            } as ItemConfig);
      });

      await this.repositorio.actualizarItems(tx, actualizaciones, usuario);
      const nuevaVersion = await this.repositorio.incrementarVersion(tx);
      const id = await this.auditoria.registrar(tx, usuario, {
        ...(solicitud.comentario !== undefined ? { comentario: solicitud.comentario } : {}),
        configVersion: nuevaVersion,
        entradas,
      });
      await this.publicacion.publicar(tx, previa, { items: itemsFinales, excepciones: null }, usuario, ahora);
      return { configVersion: nuevaVersion, loteId: id };
    });

    // Ya confirmada la transacción: se avisa sin esperar. Un fallo de notificación nunca cambia la respuesta.
    try {
      void this.notificador.notificarLote(loteId).catch(() => undefined);
    } catch {
      /* El notificador no debe lanzar; el guardado ya está confirmado. */
    }
    // Los ítems se releen después del commit: `actualizado_en` es PENDING_COMMIT_TIMESTAMP y no se puede leer antes.
    const items = await this.repositorio.leerItems(undefined, ids);
    return { items, configVersion, loteId };
  }
}
