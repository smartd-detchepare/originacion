import { Injectable, computed, inject, signal } from '@angular/core';
import {
  fechaMaxDetencion,
  fmtDate,
  hoyISO,
  procesoActivo,
  rel,
  stopTxt,
  valueText,
  ZONA_NEGOCIO,
  type ItemConfig,
  type ProcesoData,
} from '@originacion/contracts';
import { ModalService } from '../../../shared/modal/modal.service';
import { escaparHtml } from '../../../shared/escapar-html';
import { Reloj } from '../../../shared/reloj/reloj';
import { ToastService } from '../../../shared/toast/toast.service';
import { ConfiguracionStore, type ResultadoProceso } from '../../../state/configuracion.store';
import { abrirModalBloqueo } from '../bloqueo-modal';
import { DetencionOpciones, type EstadoDetencion } from './detencion-opciones';

export const MENSAJE_ERROR_PROCESO = 'No se pudo guardar el estado del proceso. Inténtalo de nuevo.';

/** `YYYY-MM-DD` del día siguiente a `hoy` (fecha por omisión del modal "Detener proceso"). */
export function diaSiguiente(hoy: string): string {
  const [anio = 0, mes = 1, dia = 1] = hoy.split('-').map(Number);
  return new Date(Date.UTC(anio, mes - 1, dia + 1)).toISOString().slice(0, 10);
}

/**
 * Switch maestro del proceso (`master-toggle` del prototipo): estado derivado del ítem `proceso` guardado y flujo de
 * detener / reactivar con su modal. El guardado es inmediato (no usa el borrador ni la barra de guardado) y un 409
 * se avisa con el modal "El estado del proceso cambió".
 */
@Injectable({ providedIn: 'root' })
export class ProcesoMaestro {
  private readonly store = inject(ConfiguracionStore);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);
  private readonly reloj = inject(Reloj);

  private readonly _enCurso = signal(false);

  /** Ítem `proceso` guardado (`null` mientras no se carga la configuración). */
  readonly item = computed(() => {
    const item = this.store.base()['proceso'];
    return item?.tipo === 'proceso' ? item : null;
  });
  readonly cargado = computed(() => this.item() !== null);
  /** El proceso corre (una detención "hasta" una fecha ya pasada no cuenta). Sin datos se asume activo. */
  readonly activo = computed(() => {
    const item = this.item();
    return item ? procesoActivo(item.data, this.reloj.ahora(), ZONA_NEGOCIO) : true;
  });
  /** El proceso está detenido: las pantallas de restricciones y novedades atenúan su lista. */
  readonly detenido = computed(() => this.cargado() && !this.activo());
  /** Fecha `YYYY-MM-DD` hasta la que está detenido; `null` si corre (o si es un dato antiguo sin fecha). */
  readonly hasta = computed(() => (this.activo() ? null : (this.item()?.data.hasta ?? null)));
  readonly porNombre = computed(() => this.item()?.porNombre ?? '');
  /** El switch se puede usar: rol con permiso, datos cargados y sin otro guardado ni modal en curso. */
  readonly habilitado = computed(
    () => this.store.puedeEditar() && this.cargado() && !this.store.guardandoProceso() && !this._enCurso(),
  );

  /**
   * El usuario movió el switch a `siguiente` (`true` = reactivar, `false` = detener): pide confirmación y guarda.
   * La versión que se envía es la que el usuario veía al decidir; si otro cambió el proceso mientras tanto, la API
   * responde 409.
   */
  async alternar(siguiente: boolean): Promise<void> {
    const item = this.item();
    if (!item || !this.habilitado()) {
      return;
    }
    this._enCurso.set(true);
    try {
      const version = item.version;
      const decision = siguiente ? await this.confirmarReactivar() : await this.confirmarDetener();
      if (!decision) {
        return;
      }
      const resultado = await this.store.guardarProceso(decision.data, decision.comentario, version);
      await this.informar(resultado, decision.data, siguiente);
    } finally {
      this._enCurso.set(false);
    }
  }

  private async confirmarReactivar(): Promise<{ data: ProcesoData; comentario: string } | null> {
    const r = await this.modal.abrir({
      titulo: 'Reactivar proceso',
      texto: 'El proceso volverá a ejecutarse en su próximo horario con las restricciones y novedades vigentes.',
      okEtiqueta: 'Reactivar',
    });
    return r ? { data: { activo: true, hasta: null }, comentario: r.comentario } : null;
  }

  private async confirmarDetener(): Promise<{ data: ProcesoData; comentario: string } | null> {
    const hoy = hoyISO(this.reloj.ahora(), ZONA_NEGOCIO);
    const maximo = fechaMaxDetencion(hoy);
    const estado: EstadoDetencion = { hasta: signal(diaSiguiente(hoy)) };
    const r = await this.modal.abrir({
      titulo: 'Detener proceso',
      texto:
        'No se generarán nuevas ofertas ni se actualizará el tablón en NoSQL mientras esté detenido. Se avisará en Teams que el proceso quedó detenido y quién lo detuvo.',
      contenido: DetencionOpciones,
      entradas: { estado, minimo: hoy, maximo },
      okEtiqueta: 'Detener',
      peligro: true,
    });
    if (!r) {
      return null;
    }
    // Un campo vacío o una fecha anterior a hoy se toma como "hasta hoy"; una posterior, como el máximo (7 días).
    const elegida = estado.hasta();
    const hasta = !elegida || elegida < hoy ? hoy : elegida > maximo ? maximo : elegida;
    return { data: { activo: false, hasta }, comentario: r.comentario };
  }

  private async informar(resultado: ResultadoProceso, data: ProcesoData, siguiente: boolean): Promise<void> {
    switch (resultado.tipo) {
      case 'ok':
        this.toast.mostrar(siguiente ? 'Proceso reactivado' : `Proceso detenido ${stopTxt(data)}`);
        return;
      case 'conflicto':
        await this.avisarConflicto(resultado.item);
        return;
      case 'sin-permiso':
        return; // ya lo avisa el interceptor (403)
      case 'bloqueo':
        await abrirModalBloqueo(this.modal, this.store.bloqueo());
        return;
      default:
        this.toast.mostrar(MENSAJE_ERROR_PROCESO);
    }
  }

  private async avisarConflicto(servidor: ItemConfig): Promise<void> {
    const ahora = this.reloj.ahora();
    await this.modal.abrir({
      titulo: 'El estado del proceso cambió',
      texto: `<b>${escaparHtml(servidor.porNombre)}</b> modificó el estado ${escaparHtml(rel(Date.parse(servidor.en), ahora))}. Estado actual: <b>${escaparHtml(valueText(servidor, ahora))}</b>. Revísalo antes de volver a intentarlo.`,
      comentario: false,
      cancelar: false,
      okEtiqueta: 'Entendido',
    });
  }
}

/** Texto de la detención para el banner: `hasta el 05-03-2026 (risk-start)`; `indefinidamente` solo para datos antiguos sin fecha. */
export function textoDetencion(hasta: string | null): string {
  return hasta ? `hasta el ${fmtDate(hasta)} (risk-start)` : 'indefinidamente, hasta que se reactive';
}
