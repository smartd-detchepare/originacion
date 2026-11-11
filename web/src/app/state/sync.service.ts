import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ConfigRuntime } from '../core/config/config-runtime';
import { AuthService } from '../core/auth/auth.service';
import { ToastService } from '../shared/toast/toast.service';
import { AvisoSalida } from './aviso-salida';
import { ConfiguracionApi } from './configuracion.api';
import { ConfiguracionStore, type AvisoSync } from './configuracion.store';
import { ExcepcionesStore } from './excepciones.store';

/** Período del sondeo si `/config.json` no lo trae. */
export const POLL_MS_POR_DEFECTO = 2000;

/** Texto del aviso del primer ítem de un sondeo (los del prototipo, sin formato). */
export function textoAviso(aviso: AvisoSync): string {
  return aviso.conflicto
    ? `⚠ ${aviso.porNombre} guardó "${aviso.nombre}", que tú también estás editando.`
    : `${aviso.porNombre} actualizó "${aviso.nombre}" (v${aviso.version}). Ya ves la versión nueva.`;
}

/**
 * Ciclo de vida de los datos de la sesión: al iniciar sesión carga la configuración y la sincroniza cada `pollMs`
 * (`GET /configuracion/cambios?desde=`); al cerrar sesión se detiene y vacía el store. Mientras la pestaña está oculta
 * no sondea y al volver a mostrarse sondea de inmediato. Nunca hay dos peticiones a la vez y un error de red no
 * detiene el bucle (se reintenta en el siguiente período).
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly auth = inject(AuthService);
  private readonly store = inject(ConfiguracionStore);
  private readonly excepciones = inject(ExcepcionesStore);
  private readonly api = inject(ConfiguracionApi);
  private readonly config = inject(ConfigRuntime);
  private readonly toast = inject(ToastService);
  private readonly avisoSalida = inject(AvisoSalida);
  private readonly documento = inject(DOCUMENT);

  private readonly _enLinea = signal(true);
  /** `false` si el último intento (carga o sondeo) falló; vuelve a `true` con el siguiente que resulte. */
  readonly enLinea = this._enLinea.asReadonly();

  private corriendo = false;
  private temporizador: ReturnType<typeof setInterval> | null = null;
  private enVuelo = false;
  /** Cambia en cada inicio o detención: una respuesta de una sesión anterior se descarta. */
  private generacion = 0;

  constructor() {
    // Se reacciona al usuario (su correo), no al objeto: renovar `/me` no debe recargar ni descartar el borrador.
    const correo = computed(() => this.auth.usuario()?.correo ?? null);
    effect(() => {
      const hayUsuario = correo() !== null;
      untracked(() => (hayUsuario ? this.iniciar() : this.detener()));
    });
  }

  /** Arranca el bucle (con sondeo inmediato). Si ya corría, lo reinicia desde cero. */
  iniciar(): void {
    this.detener();
    this.corriendo = true;
    this.avisoSalida.activar();
    this.documento.addEventListener('visibilitychange', this.alCambiarVisibilidad);
    if (!this.oculta()) {
      this.reanudar();
    }
  }

  /** Detiene el bucle y vacía los stores (cierre de sesión). */
  detener(): void {
    this.generacion++;
    this.corriendo = false;
    this.pausar();
    this.enVuelo = false;
    this.documento.removeEventListener('visibilitychange', this.alCambiarVisibilidad);
    this.avisoSalida.desactivar();
    this.store.reiniciar();
    this.excepciones.reiniciar();
    this._enLinea.set(true);
  }

  private oculta(): boolean {
    return this.documento.visibilityState === 'hidden';
  }

  private readonly alCambiarVisibilidad = (): void => {
    if (!this.corriendo) {
      return;
    }
    if (this.oculta()) {
      this.pausar();
    } else {
      this.reanudar();
    }
  };

  /** Sondeo inmediato y luego uno por período. */
  private reanudar(): void {
    this.pausar();
    this.temporizador = setInterval(() => void this.sondear(), this.config.datos()?.pollMs ?? POLL_MS_POR_DEFECTO);
    void this.sondear();
  }

  private pausar(): void {
    if (this.temporizador !== null) {
      clearInterval(this.temporizador);
      this.temporizador = null;
    }
  }

  private async sondear(): Promise<void> {
    if (!this.corriendo || this.enVuelo || this.oculta()) {
      return;
    }
    const generacion = this.generacion;
    this.enVuelo = true;
    try {
      if (!this.store.cargada()) {
        // La carga inicial falló (o todavía no ocurrió): se reintenta en vez de sondear sin base.
        await this.store.cargar();
      } else {
        const respuesta = await this.api.cambios(this.store.configVersion());
        if (generacion !== this.generacion) {
          return;
        }
        const avisos = this.store.recibirSync(respuesta);
        const primero = avisos[0];
        if (primero) {
          this.toast.mostrar(textoAviso(primero));
        }
      }
      if (generacion === this.generacion) {
        this._enLinea.set(true);
      }
    } catch {
      if (generacion === this.generacion) {
        this._enLinea.set(false);
      }
    } finally {
      if (generacion === this.generacion) {
        this.enVuelo = false;
      }
    }
  }
}
