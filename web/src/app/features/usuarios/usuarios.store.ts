import { Injectable, computed, inject, signal } from '@angular/core';
import type { CrearUsuario, EditarUsuario, UsuarioRegistrado } from '@originacion/contracts';
import { ErrorUsuarios, UsuariosApi } from './usuarios.api';
import { esCampoUsuario, type ErroresUsuario } from './validacion';

/**
 * Resultado de una escritura, sin excepciones, para que la pantalla decida el aviso:
 * - `ok`: guardado.
 * - `conflicto` (409 versión): no se guardó; la lista ya se recargó con la versión del servidor.
 * - `correoDuplicado` / `ultimoAdmin` (409): reglas de negocio.
 * - `validacion` (400): errores por campo y generales.
 * - `sinPermiso` (403), `noEncontrado` (404), `error` (red, 5xx o respuesta fuera del contrato).
 */
export type ResultadoEscritura =
  | { tipo: 'ok'; usuario: UsuarioRegistrado }
  | { tipo: 'conflicto' }
  | { tipo: 'correoDuplicado' }
  | { tipo: 'ultimoAdmin' }
  | { tipo: 'validacion'; errores: ErroresUsuario; general: string | null }
  | { tipo: 'sinPermiso' }
  | { tipo: 'noEncontrado' }
  | { tipo: 'error' };

const sinTildes = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Estado de la pantalla de usuarios: lista completa (la API no pagina) con búsqueda en el cliente por nombre o correo,
 * y escrituras con la versión leída (control optimista). Se provee en el componente.
 */
@Injectable()
export class UsuariosStore {
  private readonly api = inject(UsuariosApi);

  readonly busqueda = signal('');
  readonly items = signal<readonly UsuarioRegistrado[]>([]);
  readonly cargando = signal(true);
  readonly error = signal(false);

  readonly filtrados = computed(() => {
    const q = sinTildes(this.busqueda().trim());
    if (q === '') {
      return this.items();
    }
    return this.items().filter((u) => sinTildes(`${u.nombre} ${u.correo}`).includes(q));
  });
  readonly hayFiltros = computed(() => this.busqueda().trim() !== '');

  private seq = 0;

  constructor() {
    void this.cargar();
  }

  buscar(texto: string): void {
    this.busqueda.set(texto);
  }

  limpiarBusqueda(): void {
    this.busqueda.set('');
  }

  reintentar(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    const n = ++this.seq;
    this.cargando.set(true);
    this.error.set(false);
    try {
      const { items } = await this.api.listar();
      if (n === this.seq) {
        this.items.set(items);
        this.cargando.set(false);
      }
    } catch {
      if (n === this.seq) {
        this.error.set(true);
        this.cargando.set(false);
      }
    }
  }

  async crear(datos: CrearUsuario): Promise<ResultadoEscritura> {
    try {
      const { usuario } = await this.api.crear(datos);
      void this.cargar();
      return { tipo: 'ok', usuario };
    } catch (error) {
      return this.resultadoDeError(error);
    }
  }

  /** Edita los campos de `cambios` con la versión de `actual`. */
  async editar(actual: UsuarioRegistrado, cambios: Omit<EditarUsuario, 'version'>): Promise<ResultadoEscritura> {
    try {
      const { usuario } = await this.api.editar(actual.id, { version: actual.version, ...cambios });
      void this.cargar();
      return { tipo: 'ok', usuario };
    } catch (error) {
      return this.resultadoDeError(error);
    }
  }

  private resultadoDeError(error: unknown): ResultadoEscritura {
    if (!(error instanceof ErrorUsuarios)) {
      return { tipo: 'error' };
    }
    if (error.conflicto()) {
      void this.cargar();
      return { tipo: 'conflicto' };
    }
    if (error.correoDuplicado) {
      return { tipo: 'correoDuplicado' };
    }
    if (error.ultimoAdmin) {
      return { tipo: 'ultimoAdmin' };
    }
    const validacion = error.validacion();
    if (validacion) {
      const errores: ErroresUsuario = {};
      const generales: string[] = [];
      for (const { ruta, mensaje } of validacion.errores) {
        if (esCampoUsuario(ruta)) {
          errores[ruta] ??= mensaje;
        } else {
          generales.push(mensaje);
        }
      }
      return { tipo: 'validacion', errores, general: generales.length ? generales.join(' ') : null };
    }
    if (error.sinPermiso) {
      return { tipo: 'sinPermiso' };
    }
    if (error.noEncontrado) {
      void this.cargar();
      return { tipo: 'noEncontrado' };
    }
    return { tipo: 'error' };
  }
}
