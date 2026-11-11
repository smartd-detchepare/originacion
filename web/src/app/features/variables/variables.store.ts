import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { CrearVariable, DiccionarioVariable, Variable, VariablesQuery } from '@originacion/contracts';
import { ErrorVariables, VariablesApi } from './variables.api';
import { esCampoVariable, type ErroresVariable } from './validacion';

/** Espera tras la última tecla antes de buscar en el servidor. */
export const ESPERA_BUSQUEDA_MS = 300;

export interface FilaVariable {
  readonly variable: Variable;
  readonly clave: string;
}

export type FiltroDiccionario = 'all' | DiccionarioVariable;

/**
 * Resultado de una escritura (crear, editar, activar, eliminar), sin excepciones, para que la pantalla decida el aviso:
 * - `ok`: guardado (`variable` es la ficha nueva; `null` al eliminar).
 * - `conflicto` (409): no se guardó nada; la ficha de la lista ya es la del servidor (`servidor`, o `null` si la
 *   eliminó otro administrador y ya no está en la lista).
 * - `validacion` (400): errores por campo (por ejemplo, código duplicado) y los que no son de un campo.
 * - `sinPermiso` (403), `noEncontrada` (404), `error` (red, 5xx o respuesta fuera del contrato).
 */
export type ResultadoEscritura =
  | { tipo: 'ok'; variable: Variable | null }
  | { tipo: 'conflicto'; servidor: Variable | null }
  | { tipo: 'validacion'; errores: ErroresVariable; general: string | null }
  | { tipo: 'sinPermiso' }
  | { tipo: 'noEncontrada' }
  | { tipo: 'error' };

/**
 * Estado de la pantalla del catálogo: filtros, lista y escrituras. Se provee en el componente (un store por pantalla).
 * Cada cambio de filtro o búsqueda vuelve a pedir la lista a la API; una respuesta que llega tarde se descarta. Las
 * escrituras llevan siempre la versión que se leyó (control optimista): ante un 409 la ficha local pasa a ser la del
 * servidor.
 */
@Injectable()
export class VariablesStore {
  private readonly api = inject(VariablesApi);

  // --- Filtros ---
  readonly diccionario = signal<FiltroDiccionario>('all');
  /** Lo que hay escrito en la búsqueda. */
  readonly busqueda = signal('');
  /** Búsqueda aplicada (con espera): la que se envía a la API. */
  private readonly q = signal('');
  private temporizador: ReturnType<typeof setTimeout> | null = null;

  readonly hayFiltros = computed(() => this.q() !== '' || this.diccionario() !== 'all');

  // --- Lista ---
  readonly items = signal<readonly Variable[]>([]);
  readonly cargando = signal(true);
  readonly error = signal(false);
  /** Ids con un guardado en curso (el switch de su fila queda deshabilitado). */
  readonly guardando = signal<ReadonlySet<string>>(new Set());

  /**
   * Cuántas veces falló el guardado del switch de cada ficha. La fila se vuelve a dibujar (su `clave` en `filas`
   * incluye este número): el switch guarda su propio valor y, si solo se revirtiera la ficha, podría quedar
   * mostrando el valor que el servidor no aceptó.
   */
  private readonly reinicios = signal<Readonly<Record<string, number>>>({});

  /** Las fichas con la clave de su fila (`track`): cambia cuando hay que volver a dibujar el switch. */
  readonly filas = computed<readonly FilaVariable[]>(() =>
    this.items().map((variable) => ({ variable, clave: `${variable.id}:${this.reinicios()[variable.id] ?? 0}` })),
  );

  private readonly consulta = computed<VariablesQuery>(() => ({
    ...(this.diccionario() !== 'all' && { diccionario: this.diccionario() as DiccionarioVariable }),
    ...(this.q() !== '' && { q: this.q() }),
  }));

  private seq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.limpiarTemporizador());
    effect(() => {
      const c = this.consulta();
      untracked(() => void this.cargar(c));
    });
  }

  // --- Filtros ---

  cambiarDiccionario(valor: FiltroDiccionario): void {
    this.diccionario.set(valor);
  }

  /** Registra lo escrito y, pasada la espera, aplica la búsqueda. */
  buscar(texto: string): void {
    this.busqueda.set(texto);
    this.limpiarTemporizador();
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      this.q.set(texto.trim());
    }, ESPERA_BUSQUEDA_MS);
  }

  limpiarFiltros(): void {
    this.limpiarTemporizador();
    this.busqueda.set('');
    this.q.set('');
    this.diccionario.set('all');
  }

  // --- Carga ---

  reintentar(): void {
    void this.cargar(this.consulta());
  }

  private async cargar(c: VariablesQuery): Promise<void> {
    const n = ++this.seq;
    this.cargando.set(true);
    this.error.set(false);
    try {
      const { items } = await this.api.listar(c);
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

  // --- Escrituras ---

  /** Crea la ficha y recarga la lista (el orden es por código). */
  async crear(datos: CrearVariable): Promise<ResultadoEscritura> {
    try {
      const { variable } = await this.api.crear(datos);
      void this.cargar(this.consulta());
      return { tipo: 'ok', variable };
    } catch (error) {
      return this.resultadoDeError(error, null);
    }
  }

  /** Edita los campos de `cambios` con la versión de `actual`. */
  async editar(actual: Variable, cambios: Partial<CrearVariable>): Promise<ResultadoEscritura> {
    this.marcarGuardando(actual.id, true);
    try {
      const { variable } = await this.api.editar(actual.id, { version: actual.version, ...cambios });
      this.reemplazar(variable);
      void this.cargar(this.consulta());
      return { tipo: 'ok', variable };
    } catch (error) {
      return this.resultadoDeError(error, actual);
    } finally {
      this.marcarGuardando(actual.id, false);
    }
  }

  /**
   * Activa o desactiva al instante: el switch cambia de inmediato y, si el guardado falla, vuelve a su valor (o a la
   * ficha del servidor si hubo un 409; ver `reinicios`).
   */
  async alternarActiva(actual: Variable, activa: boolean): Promise<ResultadoEscritura> {
    this.reemplazar({ ...actual, activa });
    this.marcarGuardando(actual.id, true);
    try {
      const { variable } = await this.api.editar(actual.id, { version: actual.version, activa });
      this.reemplazar(variable);
      return { tipo: 'ok', variable };
    } catch (error) {
      this.reemplazar(actual);
      this.reinicios.update((r) => ({ ...r, [actual.id]: (r[actual.id] ?? 0) + 1 }));
      return this.resultadoDeError(error, actual);
    } finally {
      this.marcarGuardando(actual.id, false);
    }
  }

  /** Elimina (borrado lógico) la ficha con la versión de `actual`. */
  async eliminar(actual: Variable): Promise<ResultadoEscritura> {
    this.marcarGuardando(actual.id, true);
    try {
      await this.api.eliminar(actual.id, actual.version);
      this.quitar(actual.id);
      return { tipo: 'ok', variable: null };
    } catch (error) {
      return this.resultadoDeError(error, actual);
    } finally {
      this.marcarGuardando(actual.id, false);
    }
  }

  // --- Apoyo ---

  /** Traduce un error de la API a un resultado; un 409 deja en la lista la ficha del servidor (o la quita). */
  private resultadoDeError(error: unknown, actual: Variable | null): ResultadoEscritura {
    if (!(error instanceof ErrorVariables)) {
      return { tipo: 'error' };
    }
    const conflicto = error.conflicto();
    if (conflicto) {
      if (conflicto.servidor) {
        this.reemplazar(conflicto.servidor);
      } else if (actual) {
        this.quitar(actual.id);
      }
      return { tipo: 'conflicto', servidor: conflicto.servidor };
    }
    const validacion = error.validacion();
    if (validacion) {
      const errores: ErroresVariable = {};
      const generales: string[] = [];
      for (const { ruta, mensaje } of validacion.errores) {
        if (esCampoVariable(ruta)) {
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
    if (error.noEncontrada) {
      if (actual) {
        this.quitar(actual.id);
      }
      return { tipo: 'noEncontrada' };
    }
    return { tipo: 'error' };
  }

  private reemplazar(variable: Variable): void {
    this.items.update((lista) => lista.map((v) => (v.id === variable.id ? variable : v)));
  }

  private quitar(id: string): void {
    this.items.update((lista) => lista.filter((v) => v.id !== id));
  }

  private marcarGuardando(id: string, activo: boolean): void {
    this.guardando.update((ids) => {
      const copia = new Set(ids);
      if (activo) {
        copia.add(id);
      } else {
        copia.delete(id);
      }
      return copia;
    });
  }

  private limpiarTemporizador(): void {
    if (this.temporizador !== null) {
      clearTimeout(this.temporizador);
      this.temporizador = null;
    }
  }
}
