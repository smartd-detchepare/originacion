import { Injectable, Provider, signal } from '@angular/core';
import type { UrlTree } from '@angular/router';
import type { ConfigRuntime as ConfigRuntimeDatos, Usuario } from '@originacion/contracts';
import { AuthService } from './auth.service';

// Apoyo para las pruebas (no se usa en la aplicación).

export const USUARIO_EDITOR: Usuario = {
  correo: 'pedro.soto@demo.local',
  nombre: 'Pedro Soto',
  iniciales: 'PS',
  rol: 'Editor',
};
export const USUARIO_LECTOR: Usuario = {
  correo: 'carla.munoz@demo.local',
  nombre: 'Carla Muñoz',
  iniciales: 'CM',
  rol: 'Lector',
};
export const USUARIO_ADMIN: Usuario = {
  correo: 'luis.perez@demo.local',
  nombre: 'Luis Pérez',
  iniciales: 'LP',
  rol: 'Admin',
};

export const CONFIG_LOCAL: ConfigRuntimeDatos = {
  authMode: 'local',
  clientId: '',
  tenantId: '',
  scope: '',
  features: { excepciones: false },
  pollMs: 2000,
};

/** AuthService de prueba: el usuario se fija a mano y no hay red. */
@Injectable()
export class AuthFake extends AuthService {
  private readonly _token = signal<string | null>(null);
  readonly token = this._token.asReadonly();
  cierres = 0;
  limpiezas = 0;
  destinoSinSesion: UrlTree | false = false;
  tokenDePrueba: string | null = null;

  fijarUsuario(usuario: Usuario | null): void {
    this._usuario.set(usuario);
  }

  fijarToken(token: string | null): void {
    this._token.set(token);
  }

  inicializar(): Promise<void> {
    return Promise.resolve();
  }
  iniciarSesion(): Promise<void> {
    return Promise.resolve();
  }
  cerrarSesion(): Promise<void> {
    this.cierres++;
    return Promise.resolve();
  }
  obtenerToken(): Promise<string | null> {
    return Promise.resolve(this.tokenDePrueba);
  }
  limpiarSesion(): void {
    this.limpiezas++;
    this.limpiarUsuario();
  }
  exigirSesion(): UrlTree | false {
    return this.destinoSinSesion;
  }
}

/** `AuthFake` como `AuthService` (hace falta además `provideHttpClient()`). */
export const PROVIDERS_AUTH_FAKE: Provider[] = [AuthFake, { provide: AuthService, useExisting: AuthFake }];
