import { Injectable, computed, inject, signal } from '@angular/core';
import {
  fmtDate,
  fmtRut,
  rel,
  TIPO_EXCEPCION_TXT as TIPO_TXT,
  valueText,
  type DataItem,
  type ItemConfig,
} from '@originacion/contracts';
import { escaparHtml } from '../../../shared/escapar-html';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import {
  ConfiguracionStore,
  type ConflictoItem,
  type EleccionConflicto,
  type ResultadoGuardar,
} from '../../../state/configuracion.store';
import {
  ExcepcionesStore,
  quienGuardo,
  type ConflictoExcepcion,
  type EleccionConflictoExcepcion,
  type FilaExcepcion,
  type ResultadoGuardarExcepciones,
} from '../../../state/excepciones.store';
import { abrirModalBloqueo } from '../bloqueo-modal';
import { AuthService } from '../../auth/auth.service';
import { ConflictoOpciones, type EleccionesConflicto, type VistaConflicto } from './conflicto-opciones';

export const MENSAJE_ERROR_GUARDAR = 'No se pudieron guardar los cambios. Inténtalo de nuevo.';
export const MENSAJE_GUARDADO_CANCELADO = 'Guardado cancelado. Los campos en conflicto quedaron marcados.';
export const MENSAJE_DESCARTADO = 'Cambios descartados (se cargó la última versión guardada)';

/** Toast de un guardado correcto (`commitAll` del prototipo). */
export const textoGuardado = (n: number): string =>
  `✓ ${n === 1 ? '1 cambio guardado y registrado' : `${n} cambios guardados y registrados`} en auditoría`;

/**
 * Flujo de la barra de guardado (`btn-save` y `btn-discard` del prototipo): modal "Guardar cambios" con el antes →
 * después y el comentario, guardado todo o nada, modal de conflicto por ítem (mantener el mío o usar el suyo) con
 * reintento, y descartar. Cada paso se informa con el toast o el modal del prototipo.
 */
@Injectable({ providedIn: 'root' })
export class FlujoGuardado {
  private readonly store = inject(ConfiguracionStore);
  private readonly excepciones = inject(ExcepcionesStore);
  private readonly auth = inject(AuthService);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  private readonly _enCurso = signal(false);
  /** Hay un modal abierto o un guardado en vuelo: la barra no admite otra acción. */
  readonly ocupado = computed(() => this._enCurso() || this.store.guardando() || this.excepciones.guardando());

  /** Cambios sin guardar de toda la aplicación: ítems de configuración más RUT de excepciones. */
  private readonly pendientes = computed(() => this.store.dirtyIds().length + this.excepciones.cantidad());

  /**
   * Guardar cambios: pide confirmación y comentario, guarda y, si otro analista guardó antes, resuelve el conflicto.
   * La configuración y las excepciones por RUT son dos guardados (cada uno todo o nada): primero la configuración y,
   * si salió bien, las excepciones. Si el segundo falla, lo ya guardado se informa antes del error.
   */
  async guardar(): Promise<void> {
    if (!this.store.puedeEditar() || this.ocupado() || this.pendientes() === 0) {
      return;
    }
    this._enCurso.set(true);
    try {
      const confirmacion = await this.modal.abrir({
        titulo: 'Guardar cambios',
        texto: this.textoConfirmar(),
        items: [...this.store.dirtyIds().map((id) => this.lineaCambio(id)), ...this.lineasExcepciones()],
        okEtiqueta: 'Guardar',
      });
      if (!confirmacion) {
        return;
      }
      const { comentario } = confirmacion;
      let guardados = 0;

      if (this.store.dirtyIds().length > 0) {
        let resultado = await this.store.guardar(comentario);
        while (resultado.tipo === 'conflicto') {
          const elecciones = await this.elegir(resultado.conflictos);
          if (!elecciones) {
            this.toast.mostrar(MENSAJE_GUARDADO_CANCELADO);
            return;
          }
          resultado = await this.store.resolverConflictos(elecciones, comentario);
        }
        if (resultado.tipo === 'ok') {
          guardados += resultado.cantidad;
        } else if (resultado.tipo !== 'sin-cambios') {
          await this.informar(resultado);
          return;
        }
      }

      if (this.excepciones.cantidad() > 0) {
        let resultado = await this.excepciones.guardar(comentario);
        while (resultado.tipo === 'conflicto') {
          const elecciones = await this.elegirExcepciones(resultado.conflictos);
          if (!elecciones) {
            this.avisarGuardados(guardados);
            this.toast.mostrar(MENSAJE_GUARDADO_CANCELADO);
            return;
          }
          resultado = await this.excepciones.resolverConflictos(resultado.conflictos, elecciones, comentario);
        }
        if (resultado.tipo === 'ok') {
          guardados += resultado.cantidad;
        } else if (resultado.tipo !== 'sin-cambios') {
          this.avisarGuardados(guardados);
          await this.informar(resultado);
          return;
        }
      }
      this.avisarGuardados(guardados);
    } finally {
      this._enCurso.set(false);
    }
  }

  /** Descartar: confirma y vuelve el borrador a la última versión guardada. */
  async descartar(): Promise<void> {
    const n = this.pendientes();
    if (!this.auth.puedeEditar() || this.ocupado() || n === 0) {
      return;
    }
    this._enCurso.set(true);
    try {
      const confirmacion = await this.modal.abrir({
        titulo: 'Descartar cambios',
        texto: `Se perderán <b>${n} ${n === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}</b> y se cargará la última versión guardada.`,
        okEtiqueta: 'Descartar',
        peligro: true,
        comentario: false,
      });
      if (confirmacion) {
        this.store.descartar();
        this.excepciones.descartar();
        this.toast.mostrar(MENSAJE_DESCARTADO);
      }
    } finally {
      this._enCurso.set(false);
    }
  }

  private avisarGuardados(n: number): void {
    if (n > 0) {
      this.toast.mostrar(textoGuardado(n));
    }
  }

  /** Falla de un guardado (el éxito lo informa `avisarGuardados`). */
  private async informar(resultado: ResultadoGuardar | ResultadoGuardarExcepciones): Promise<void> {
    switch (resultado.tipo) {
      case 'bloqueo':
        await abrirModalBloqueo(this.modal, this.store.bloqueo());
        return;
      case 'error':
        this.toast.mostrar(MENSAJE_ERROR_GUARDAR);
        return;
      default:
        // `sin-permiso` (lo avisa el interceptor), `ocupado` y `ok`/`sin-cambios` (no llegan aquí).
        return;
    }
  }

  private textoConfirmar(): string {
    const remotos = this.store.dirtyIds().filter((id) => id in this.store.remotos()).length;
    return (
      'Los cambios se aplicarán en la próxima ejecución del proceso y quedarán registrados en la auditoría.' +
      (remotos
        ? `<br><b class="text-warning-90">${remotos} de estos campos fueron modificados por otro analista: tendrás que resolverlos.</b>`
        : '')
    );
  }

  /** Línea del modal "Guardar cambios": nombre, código y `antes → después` (todo escapado: el modal admite HTML). */
  private lineaCambio(id: string): string {
    const item = this.store.base()[id];
    const draft = this.store.draft()[id];
    if (!item || !draft) {
      return '';
    }
    const antes = this.texto(item, item.data);
    const despues = this.texto(item, draft);
    return `<b>${escaparHtml(item.nombre)}</b> <span class="code">${escaparHtml(item.codigos[0] ?? '')}</span><br>${escaparHtml(antes)} → ${escaparHtml(despues)}`;
  }

  private texto(item: ItemConfig, data: DataItem): string {
    return valueText({ ...item, data }, this.store.ahora());
  }

  /** Modal de conflicto: devuelve la elección por ítem o `null` si el usuario lo cancela. */
  private async elegir(conflictos: readonly ConflictoItem[]): Promise<Record<string, EleccionConflicto> | null> {
    const ahora = this.store.ahora();
    const yo = this.auth.usuario()?.nombre ?? '';
    const vistas: VistaConflicto[] = conflictos.map((c) => ({
      id: c.id,
      nombre: c.servidor.nombre,
      codigo: c.servidor.codigos[0] ?? '',
      mio: this.texto(c.servidor, c.mio),
      miQuien: yo,
      suyo: this.texto(c.servidor, c.servidor.data),
      suyoQuien: c.servidor.porNombre,
      suyoDetalle: `v${c.servidor.version} · ${rel(Date.parse(c.servidor.en), ahora)}`,
    }));
    const elecciones: EleccionesConflicto = signal(Object.fromEntries(conflictos.map((c) => [c.id, 'mio'])));
    const n = conflictos.length;
    const respuesta = await this.modal.abrir({
      titulo: 'Conflicto de edición',
      texto: `Mientras editabas, otro analista guardó cambios en ${n === 1 ? '1 campo' : `${n} campos`} que tú también modificaste. <b>No se guardó nada todavía.</b> Elige qué versión conservar; tus demás cambios se mantienen.`,
      contenido: ConflictoOpciones,
      entradas: { conflictos: vistas, elecciones },
      comentario: false,
      okEtiqueta: 'Resolver y guardar',
    });
    return respuesta ? { ...elecciones() } : null;
  }

  /** Línea del modal "Guardar cambios" para las excepciones: hasta 8 RUT (`changeLine` del prototipo). Todo escapado. */
  private lineasExcepciones(): string[] {
    const cambios = this.excepciones.filas().filter((f) => f.st !== null);
    if (cambios.length === 0) {
      return [];
    }
    const verbo = { nuevo: 'Agregar', quitado: 'Quitar', editado: 'Modificar' } as const;
    const linea = (f: FilaExcepcion) =>
      `${verbo[f.st as keyof typeof verbo]} ${escaparHtml(fmtRut(f.rut))} · ${escaparHtml(TIPO_TXT[f.tipo])}`;
    return [
      `<b>Excepciones por RUT</b> <span class="code">excepcion_rut</span><br>${cambios.slice(0, 8).map(linea).join('<br>')}` +
        (cambios.length > 8 ? `<br>y ${cambios.length - 8} más` : ''),
    ];
  }

  /** Modal de conflicto de las excepciones: la elección por RUT o `null` si el usuario lo cancela. */
  private async elegirExcepciones(
    conflictos: readonly ConflictoExcepcion[],
  ): Promise<Record<string, EleccionConflictoExcepcion> | null> {
    const ahora = this.store.ahora();
    const yo = this.auth.usuario()?.nombre ?? '';
    const texto = (d: { tipo: 'SIEMPRE' | 'NUNCA'; motivo: string; vigenteHasta: string | null } | null): string =>
      d === null
        ? 'Quitar de la lista'
        : `${TIPO_TXT[d.tipo]} · ${d.motivo} · ${d.vigenteHasta ? `hasta el ${fmtDate(d.vigenteHasta)}` : 'sin vencimiento'}`;
    const vistas: VistaConflicto[] = conflictos.map((c) => ({
      id: c.rut,
      nombre: fmtRut(c.rut),
      codigo: 'excepcion_rut',
      mio: texto(c.mio),
      miQuien: yo,
      suyo: c.servidor ? texto(c.servidor) : 'Ya no está en la lista',
      suyoQuien: c.servidor ? quienGuardo(c.servidor) : 'otro analista',
      suyoDetalle: c.servidor
        ? `v${c.servidor.version} · ${rel(Date.parse(c.servidor.actualizadoEn), ahora)}`
        : 'quitado',
    }));
    const elecciones: EleccionesConflicto = signal(Object.fromEntries(conflictos.map((c) => [c.rut, 'mio'])));
    const n = conflictos.length;
    const respuesta = await this.modal.abrir({
      titulo: 'Conflicto de edición',
      texto: `Mientras editabas, otro analista guardó cambios en ${n === 1 ? '1 RUT' : `${n} RUT`} que tú también modificaste. <b>No se guardó nada todavía.</b> Elige qué versión conservar; tus demás cambios se mantienen.`,
      contenido: ConflictoOpciones,
      entradas: { conflictos: vistas, elecciones },
      comentario: false,
      okEtiqueta: 'Resolver y guardar',
    });
    return respuesta ? { ...elecciones() } : null;
  }
}
