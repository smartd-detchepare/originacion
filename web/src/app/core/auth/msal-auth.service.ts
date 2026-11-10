import { Injectable, inject, signal } from '@angular/core';
import { Router, UrlTree } from '@angular/router';
import { MsalService } from '@azure/msal-angular';
import type { AccountInfo } from '@azure/msal-browser';
import { firstValueFrom } from 'rxjs';
import { ConfigRuntime } from '../config/config-runtime';
import { AuthService, RUTA_SESION_CERRADA, escribirSesionStorage, leerSesionStorage } from './auth.service';

/** Marca de la hora del último redirect al proveedor, para no entrar en un bucle de redirects si la API rechaza el token. */
const CLAVE_ULTIMO_REDIRECT = 'originacion.entra.redirect';
const VENTANA_ANTI_BUCLE_MS = 15_000;

/**
 * Modo `entra`: Microsoft Entra ID con redirect (MSAL). El token de acceso lo pide MSAL con el `scope` de `/config.json`
 * y vive en el caché de sesión de MSAL; aquí solo se mantiene una copia en memoria. Pendiente: no se ha probado contra
 * un App Registration real (ver docs/plan/12). Se provee en `entra.ts`, no en root, para que MSAL quede en un chunk aparte.
 */
@Injectable()
export class MsalAuthService extends AuthService {
  private readonly msal = inject(MsalService);
  private readonly config = inject(ConfigRuntime);
  private readonly router = inject(Router);
  private readonly _token = signal<string | null>(null);

  readonly token = this._token.asReadonly();

  private get scopes(): string[] {
    return [this.config.requerir().scope];
  }

  async inicializar(): Promise<void> {
    try {
      await firstValueFrom(this.msal.initialize());
      const respuesta = await firstValueFrom(this.msal.handleRedirectObservable());
      const cuenta = respuesta?.account ?? this.cuentaActiva();
      if (!cuenta) {
        return;
      }
      this.msal.instance.setActiveAccount(cuenta);
      if (!(await this.obtenerToken())) {
        return;
      }
      await this.establecerSesion();
    } catch {
      // Sin sesión válida (redirect fallido, token rechazado): queda limpio y el guard pide ingresar de nuevo.
      this.limpiarSesion();
    }
  }

  async iniciarSesion(): Promise<void> {
    escribirSesionStorage(CLAVE_ULTIMO_REDIRECT, String(Date.now()));
    await firstValueFrom(this.msal.loginRedirect({ scopes: this.scopes }));
  }

  async cerrarSesion(): Promise<void> {
    const cuenta = this.cuentaActiva() ?? undefined;
    this.limpiarSesion();
    await firstValueFrom(
      this.msal.logoutRedirect({
        account: cuenta,
        postLogoutRedirectUri: `${window.location.origin}${RUTA_SESION_CERRADA}`,
      }),
    );
  }

  async obtenerToken(): Promise<string | null> {
    const cuenta = this.cuentaActiva();
    if (!cuenta) {
      return null;
    }
    try {
      const respuesta = await firstValueFrom(this.msal.acquireTokenSilent({ scopes: this.scopes, account: cuenta }));
      this._token.set(respuesta.accessToken);
      return respuesta.accessToken;
    } catch {
      // Hace falta volver a ingresar: la API responderá 401 y el interceptor llevará al login.
      this._token.set(null);
      return null;
    }
  }

  limpiarSesion(): void {
    this._token.set(null);
    this.limpiarUsuario();
  }

  /**
   * Redirige al proveedor de identidad. Si ya se redirigió hace instantes (el token fue rechazado de todos modos), no
   * repite el redirect: manda a `/sesion-cerrada` para evitar un bucle.
   */
  exigirSesion(): UrlTree | false {
    const ultimo = Number(leerSesionStorage(CLAVE_ULTIMO_REDIRECT) ?? 0);
    if (Date.now() - ultimo < VENTANA_ANTI_BUCLE_MS) {
      return this.router.parseUrl(RUTA_SESION_CERRADA);
    }
    void this.iniciarSesion();
    return false;
  }

  private cuentaActiva(): AccountInfo | null {
    const instancia = this.msal.instance;
    return instancia.getActiveAccount() ?? instancia.getAllAccounts()[0] ?? null;
  }
}
