import { Injectable, inject, signal } from '@angular/core';
import { Router, UrlTree } from '@angular/router';
import { DevTokenRespuestaSchema, type DevTokenRequest } from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';
import {
  AuthService,
  RUTA_LOGIN_DEV,
  RUTA_SESION_CERRADA,
  escribirSesionStorage,
  leerSesionStorage,
} from './auth.service';

export const CLAVE_TOKEN_DEV = 'originacion.dev.token';

/** Modo `local`: elige un usuario de demo, pide `POST /api/v1/dev/token` y guarda el token en memoria y `sessionStorage`. */
@Injectable({ providedIn: 'root' })
export class DevAuthService extends AuthService {
  private readonly router = inject(Router);
  private readonly _token = signal<string | null>(null);

  readonly token = this._token.asReadonly();

  async inicializar(): Promise<void> {
    const guardado = leerSesionStorage(CLAVE_TOKEN_DEV);
    if (!guardado) {
      return;
    }
    this._token.set(guardado);
    try {
      await this.establecerSesion();
    } catch {
      // Token vencido o rechazado: `establecerSesion` ya limpió; la ruta protegida llevará al login.
    }
  }

  async iniciarSesion(correo?: string): Promise<void> {
    if (!correo) {
      throw new Error('El ingreso de desarrollo necesita el correo de un usuario de demo.');
    }
    const cuerpo: DevTokenRequest = { correo };
    const crudo = await firstValueFrom(this.http.post<unknown>('/api/v1/dev/token', cuerpo));
    const { token } = DevTokenRespuestaSchema.parse(crudo);
    this._token.set(token);
    escribirSesionStorage(CLAVE_TOKEN_DEV, token);
    await this.establecerSesion();
  }

  async cerrarSesion(): Promise<void> {
    this.limpiarSesion();
    await this.router.navigateByUrl(RUTA_SESION_CERRADA);
  }

  obtenerToken(): Promise<string | null> {
    return Promise.resolve(this._token());
  }

  limpiarSesion(): void {
    this._token.set(null);
    escribirSesionStorage(CLAVE_TOKEN_DEV, null);
    this.limpiarUsuario();
  }

  exigirSesion(): UrlTree {
    return this.router.parseUrl(RUTA_LOGIN_DEV);
  }
}
