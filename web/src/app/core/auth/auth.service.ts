import { HttpClient } from '@angular/common/http';
import { Signal, computed, inject, signal } from '@angular/core';
import type { UrlTree } from '@angular/router';
import { UsuarioSchema, type Usuario } from '@originacion/contracts';
import { firstValueFrom } from 'rxjs';

/** Rutas de la aplicación relacionadas con la sesión. */
export const RUTA_LOGIN_DEV = '/login-dev';
export const RUTA_SESION_CERRADA = '/sesion-cerrada';

/** Marca (por pestaña) de que ya se registró el inicio de sesión: `POST /sesion` se llama una sola vez por ingreso. */
const CLAVE_SESION_REGISTRADA = 'originacion.sesion.registrada';

/** Lee una clave de `sessionStorage` sin fallar si el navegador lo bloquea. */
export function leerSesionStorage(clave: string): string | null {
  try {
    return sessionStorage.getItem(clave);
  } catch {
    return null;
  }
}

export function escribirSesionStorage(clave: string, valor: string | null): void {
  try {
    if (valor === null) {
      sessionStorage.removeItem(clave);
    } else {
      sessionStorage.setItem(clave, valor);
    }
  } catch {
    // Sin almacenamiento disponible (modo privado, datos bloqueados): la sesión vive solo en memoria.
  }
}

/**
 * Sesión del usuario. La interfaz no conoce el proveedor de acceso (Entra ID o token local de desarrollo): todo pasa
 * por esta clase, así cambiar de proveedor no toca pantallas, guards ni interceptores. La API es quien protege; aquí
 * solo se oculta o se deshabilita lo que el rol no puede usar.
 */
export abstract class AuthService {
  protected readonly http = inject(HttpClient);
  protected readonly _usuario = signal<Usuario | null>(null);

  /** Usuario de `GET /me`, o `null` sin sesión. */
  readonly usuario = this._usuario.asReadonly();
  readonly esLector = computed(() => this._usuario()?.rol === 'Lector');
  /** Solo el Admin ve y usa el catálogo de variables (y sus rutas). */
  readonly esAdmin = computed(() => this._usuario()?.rol === 'Admin');
  /** Admin y Editor pueden editar; el Lector ve todo con los controles deshabilitados. */
  readonly puedeEditar = computed(() => {
    const rol = this._usuario()?.rol;
    return rol === 'Admin' || rol === 'Editor';
  });

  /** Token de acceso actual (solo para el interceptor; nunca se escribe en logs ni en la interfaz). */
  abstract readonly token: Signal<string | null>;

  /** Restaura una sesión existente al arrancar la aplicación. Nunca falla: sin sesión válida, deja todo limpio. */
  abstract inicializar(): Promise<void>;
  /** Inicia sesión. El modo local necesita el correo del usuario de demo; el modo Entra redirige al proveedor. */
  abstract iniciarSesion(correo?: string): Promise<void>;
  /** Limpia la sesión y lleva a `/sesion-cerrada` (o al cierre de sesión del proveedor). */
  abstract cerrarSesion(): Promise<void>;
  /** Token vigente para una llamada a la API (el modo Entra lo renueva en silencio). */
  abstract obtenerToken(): Promise<string | null>;
  /** Descarta token y usuario sin navegar (sesión vencida o rechazada por la API). */
  abstract limpiarSesion(): void;
  /** Qué hacer cuando se necesita sesión: una ruta de login (`UrlTree`) o `false` si ya se redirigió al proveedor. */
  abstract exigirSesion(): UrlTree | false;

  /**
   * Con un token ya guardado: registra el ingreso (`POST /sesion`, 204, una sola vez) y carga el usuario
   * (`GET /me`). Si algo falla, no deja una sesión a medias y propaga el error.
   */
  protected async establecerSesion(): Promise<void> {
    try {
      if (leerSesionStorage(CLAVE_SESION_REGISTRADA) !== '1') {
        await firstValueFrom(this.http.post<void>('/api/v1/sesion', null));
        escribirSesionStorage(CLAVE_SESION_REGISTRADA, '1');
      }
      const crudo = await firstValueFrom(this.http.get<unknown>('/api/v1/me'));
      this._usuario.set(UsuarioSchema.parse(crudo));
    } catch (error) {
      this.limpiarSesion();
      throw error;
    }
  }

  /** Borra el usuario y la marca de ingreso registrado. Las implementaciones además borran su token. */
  protected limpiarUsuario(): void {
    this._usuario.set(null);
    escribirSesionStorage(CLAVE_SESION_REGISTRADA, null);
  }
}
