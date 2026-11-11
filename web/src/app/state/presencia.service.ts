import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { PresenciaRespuestaSchema } from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../core/auth/auth.service';

/** Ruta de la API de presencia: latido (`PUT`), salida (`DELETE`) y conectados (`GET`). */
export const RUTA_PRESENCIA = '/api/v1/presencia';

/** Período del latido. La API considera conectado a quien latió hace menos de 75 s. */
export const PERIODO_LATIDO_MS = 20_000;

/** Período del sondeo de conectados para los avatares de la topbar. */
export const PERIODO_SONDEO_MS = 5_000;

/** Otro usuario conectado (el usuario actual nunca figura en la lista). */
export interface OtroConectado {
  readonly correo: string;
  readonly nombre: string;
}

/**
 * Presencia de los analistas en la interfaz. Mientras hay sesión y la pestaña está visible, late cada `PERIODO_LATIDO_MS`
 * (`PUT /presencia`) y sondea los conectados cada `PERIODO_SONDEO_MS` (`GET /presencia`), excluyendo al usuario actual.
 * Al ocultarse la pestaña pausa ambos; al mostrarse vuelve a latir y sondear de inmediato. Al cerrar la pestaña
 * (`pagehide`) o la sesión (`salir()`, antes de que se borre el token) envía `DELETE /presencia` con `fetch` y `keepalive`, que sobrevive a la descarga de la página (un
 * `HttpClient` no puede usar `keepalive`, y el interceptor de autenticación es asíncrono). Sin sesión no envía nada.
 */
@Injectable({ providedIn: 'root' })
export class PresenciaService {
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly documento = inject(DOCUMENT);

  private readonly _otros = signal<readonly OtroConectado[]>([]);
  /** Otros usuarios conectados según el último sondeo; vacía al cerrar sesión. */
  readonly otros = this._otros.asReadonly();

  private corriendo = false;
  private temporizadorLatido: ReturnType<typeof setInterval> | null = null;
  private temporizadorSondeo: ReturnType<typeof setInterval> | null = null;
  private enVuelo = false;
  /** Cambia en cada inicio o detención: una respuesta de una sesión anterior se descarta. */
  private generacion = 0;

  constructor() {
    // Se reacciona al correo del usuario: renovar `/me` no reinicia la presencia.
    const correo = computed(() => this.auth.usuario()?.correo ?? null);
    effect(() => {
      const hayUsuario = correo() !== null;
      untracked(() => (hayUsuario ? this.iniciar() : this.detener()));
    });
  }

  /** Arranca el latido y el sondeo (con envío inmediato). Si ya corría, lo reinicia. */
  iniciar(): void {
    this.detener();
    this.corriendo = true;
    this.documento.addEventListener('visibilitychange', this.alCambiarVisibilidad);
    this.documento.defaultView?.addEventListener('pagehide', this.alSalirDePagina);
    if (!this.oculta()) {
      this.reanudar();
    }
  }

  /** Detiene los temporizadores y vacía la lista de conectados (cierre de sesión). */
  detener(): void {
    this.generacion++;
    this.corriendo = false;
    this.enVuelo = false;
    this.pausar();
    this.documento.removeEventListener('visibilitychange', this.alCambiarVisibilidad);
    this.documento.defaultView?.removeEventListener('pagehide', this.alSalirDePagina);
    this._otros.set([]);
  }

  /** Cierre de sesión: avisa la salida (`DELETE`) mientras el token aún existe y detiene latido y sondeo. */
  salir(): void {
    if (this.corriendo) {
      this.salirConFetch();
    }
    this.detener();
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

  private readonly alSalirDePagina = (): void => {
    if (!this.corriendo) {
      return;
    }
    this.pausar();
    this.salirConFetch();
  };

  /** Latido y sondeo inmediatos, y luego uno por período. */
  private reanudar(): void {
    this.pausar();
    void this.latir();
    void this.sondear();
    this.temporizadorLatido = setInterval(() => void this.latir(), PERIODO_LATIDO_MS);
    this.temporizadorSondeo = setInterval(() => void this.sondear(), PERIODO_SONDEO_MS);
  }

  private pausar(): void {
    if (this.temporizadorLatido !== null) {
      clearInterval(this.temporizadorLatido);
      this.temporizadorLatido = null;
    }
    if (this.temporizadorSondeo !== null) {
      clearInterval(this.temporizadorSondeo);
      this.temporizadorSondeo = null;
    }
  }

  /** Un fallo de red no se registra: el siguiente latido lo reintenta. */
  private async latir(): Promise<void> {
    if (!this.corriendo || this.oculta()) {
      return;
    }
    try {
      await firstValueFrom(this.http.put<void>(RUTA_PRESENCIA, null));
    } catch {
      // Se reintenta en el siguiente latido.
    }
  }

  private async sondear(): Promise<void> {
    if (!this.corriendo || this.enVuelo || this.oculta()) {
      return;
    }
    const generacion = this.generacion;
    this.enVuelo = true;
    try {
      const crudo = await firstValueFrom(this.http.get<unknown>(RUTA_PRESENCIA));
      if (generacion !== this.generacion) {
        return;
      }
      const correoPropio = this.auth.usuario()?.correo;
      this._otros.set(
        PresenciaRespuestaSchema.parse(crudo)
          .filter((fila) => fila.usuario !== correoPropio)
          .map((fila) => ({ correo: fila.usuario, nombre: fila.usuarioNombre })),
      );
    } catch {
      // Se conserva la última lista; el siguiente sondeo la actualiza.
    } finally {
      if (generacion === this.generacion) {
        this.enVuelo = false;
      }
    }
  }

  /** `DELETE` con `keepalive` para que llegue aunque la página se esté descargando. Sin token, no hace nada. */
  private salirConFetch(): void {
    const token = this.auth.token();
    if (!token) {
      return;
    }
    fetch(RUTA_PRESENCIA, {
      method: 'DELETE',
      keepalive: true,
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => undefined);
  }
}
