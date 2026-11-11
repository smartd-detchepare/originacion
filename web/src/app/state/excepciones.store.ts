import { Injectable, computed, inject, signal } from '@angular/core';
import {
  ZONA_NEGOCIO,
  hoyISO,
  type Excepcion,
  type GuardarExcepciones,
  type OperacionExcepcion,
  type TipoExcepcion,
} from '@originacion/contracts';
import { AuthService } from '../core/auth/auth.service';
import { Reloj } from '../shared/reloj/reloj';
import { ConfiguracionStore } from './configuracion.store';
import { ErrorGuardarExcepciones, ExcepcionesApi } from './excepciones.api';

/** Lo que se escribe de un RUT (lo que el usuario elige en el formulario). */
export interface DatosExcepcion {
  readonly tipo: TipoExcepcion;
  readonly motivo: string;
  readonly vigenteHasta: string | null;
}

/** Cambio sin guardar de un RUT: sus datos nuevos (agregado o editado) o `null` si se quitará. `en` ordena los nuevos. */
type Borrador = { readonly datos: DatosExcepcion; readonly en: number } | null;

/** Estado de una fila frente a lo guardado: agregada, modificada o por quitar al guardar. */
export type EstadoFila = 'nuevo' | 'editado' | 'quitado' | null;

/** Una fila de la lista: el RUT con lo que se ve hoy (lo guardado mezclado con los cambios sin guardar). */
export interface FilaExcepcion extends DatosExcepcion {
  readonly rut: string;
  readonly st: EstadoFila;
  /** Venció antes de hoy (America/Santiago). */
  readonly vencida: boolean;
  /** Quién la agregó; las filas nuevas son del usuario actual. */
  readonly porNombre: string;
  /** Cuándo se guardó (ISO); `null` en las filas sin guardar. */
  readonly creadoEn: string | null;
}

/** Un RUT en conflicto (409): lo que el usuario quería hacer y lo que hay ahora en el servidor. */
export interface ConflictoExcepcion {
  readonly rut: string;
  readonly operacion: OperacionExcepcion;
  /** Lo que el usuario quería dejar; `null` si quería quitarlo. */
  readonly mio: DatosExcepcion | null;
  /** Lo que guardó el otro analista; `null` si el RUT ya no existe. */
  readonly servidor: Excepcion | null;
}

/** Qué conserva el usuario de un RUT en conflicto. */
export type EleccionConflictoExcepcion = 'mio' | 'suyo';

/**
 * Resultado de guardar (`guardar` y `resolverConflictos`):
 * - `ok`: todo el lote guardado (`cantidad` RUT);
 * - `conflicto` (409): no se guardó nada; `conflictos` ya se reflejaron en la lista guardada;
 * - `sin-cambios`, `bloqueo` (423), `sin-permiso` (403), `ocupado` y `error` (400, red, respuesta inválida): no se
 *   guardó nada y los cambios del usuario quedan intactos.
 */
export type ResultadoGuardarExcepciones =
  | { readonly tipo: 'ok'; readonly cantidad: number }
  | { readonly tipo: 'conflicto'; readonly conflictos: readonly ConflictoExcepcion[] }
  | { readonly tipo: 'sin-cambios' | 'bloqueo' | 'sin-permiso' | 'ocupado' | 'error' };

const datosDe = (e: Excepcion): DatosExcepcion => ({ tipo: e.tipo, motivo: e.motivo, vigenteHasta: e.vigenteHasta });

const iguales = (a: DatosExcepcion, b: DatosExcepcion): boolean =>
  a.tipo === b.tipo && a.motivo === b.motivo && a.vigenteHasta === b.vigenteHasta;

/** Más reciente primero (como el prototipo); el RUT desempata. */
const ordenar = (lista: readonly Excepcion[]): Excepcion[] =>
  [...lista].sort((a, b) => (a.creadoEn < b.creadoEn ? 1 : a.creadoEn > b.creadoEn ? -1 : a.rut < b.rut ? -1 : 1));

/**
 * Excepciones por RUT, con el mismo modelo del resto de la configuración pero **una fila por RUT**:
 * - `base`: lo último que se sabe del servidor (cada RUT con su versión);
 * - `draft`: solo los RUT con cambios del usuario (nuevo, editado o por quitar), sin copiar el resto de la lista;
 * - `overwrite`: conflictos resueltos con "mantener el mío" (va a la auditoría).
 * Dos usuarios que tocan RUT distintos no se pisan: solo un mismo RUT genera conflicto (409).
 */
@Injectable({ providedIn: 'root' })
export class ExcepcionesStore {
  private readonly api = inject(ExcepcionesApi);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(Reloj);
  private readonly configuracion = inject(ConfiguracionStore);

  private readonly _base = signal<readonly Excepcion[]>([]);
  private readonly _draft = signal<Readonly<Record<string, Borrador>>>({});
  private readonly _overwrite = signal<Readonly<Record<string, string>>>({});
  private readonly _cargada = signal(false);
  private readonly _cargando = signal(false);
  private readonly _guardando = signal(false);
  /** Cambia en cada `reiniciar()` para descartar una carga o un guardado que quedó en vuelo de la sesión anterior. */
  private epoca = 0;

  readonly base = this._base.asReadonly();
  readonly draft = this._draft.asReadonly();
  readonly cargada = this._cargada.asReadonly();
  readonly cargando = this._cargando.asReadonly();
  readonly guardando = this._guardando.asReadonly();

  /** Puede modificar: rol Admin/Editor y fuera del horario de bloqueo (misma marca que usan las pantallas). */
  private readonly puedeEditar = this.configuracion.puedeEditar;

  /** Hoy (`YYYY-MM-DD`) en America/Santiago; decide si una excepción está vigente o vencida. */
  readonly hoy = computed(() => hoyISO(this.reloj.ahora(), ZONA_NEGOCIO));

  /** RUT con cambios sin guardar (una por RUT agregado, quitado o modificado): alimenta la barra de guardado. */
  readonly cantidad = computed(() => Object.keys(this._draft()).length);

  /** Filas a mostrar: la lista guardada con los cambios encima, más las que se quitarán al guardar. */
  readonly filas = computed<readonly FilaExcepcion[]>(() => {
    const draft = this._draft();
    const hoy = this.hoy();
    const yo = this.auth.usuario()?.nombre ?? '';
    const fila = (rut: string, d: DatosExcepcion, st: EstadoFila, porNombre: string, creadoEn: string | null) => ({
      ...d,
      rut,
      st,
      vencida: d.vigenteHasta !== null && d.vigenteHasta < hoy,
      porNombre,
      creadoEn,
    });
    const base = new Set(this._base().map((e) => e.rut));
    const nuevos = Object.entries(draft)
      .filter((par): par is [string, NonNullable<Borrador>] => par[1] !== null && !base.has(par[0]))
      .sort(([, a], [, b]) => b.en - a.en)
      .map(([rut, b]) => fila(rut, b.datos, 'nuevo', yo, null));
    const guardadas = this._base().map((e) => {
      const b = draft[e.rut];
      if (b === null) {
        return fila(e.rut, datosDe(e), 'quitado', e.creadoNombre, e.creadoEn);
      }
      return b === undefined
        ? fila(e.rut, datosDe(e), null, e.creadoNombre, e.creadoEn)
        : fila(e.rut, b.datos, 'editado', e.creadoNombre, e.creadoEn);
    });
    return [...nuevos, ...guardadas];
  });

  /** RUT que están en la lista una vez aplicados los cambios (sin los que se quitarán), con su decisión. */
  readonly existentes = computed<ReadonlyMap<string, TipoExcepcion>>(
    () =>
      new Map(
        this.filas()
          .filter((f) => f.st !== 'quitado')
          .map((f) => [f.rut, f.tipo]),
      ),
  );

  /** Carga la lista guardada (todas las páginas). Con cambios sin guardar solo se refresca lo guardado. Los errores se propagan. */
  async cargar(): Promise<void> {
    const epoca = this.epoca;
    this._cargando.set(true);
    try {
      const lista = await this.api.listarTodas();
      if (epoca !== this.epoca) {
        return;
      }
      this._base.set(ordenar(lista));
      this.reconciliar();
      this._cargada.set(true);
    } finally {
      if (epoca === this.epoca) {
        this._cargando.set(false);
      }
    }
  }

  /** Vacía el estado (cierre de sesión): el siguiente usuario no debe ver ni heredar nada. */
  reiniciar(): void {
    this.epoca++;
    this._base.set([]);
    this._draft.set({});
    this._overwrite.set({});
    this._cargada.set(false);
    this._cargando.set(false);
    this._guardando.set(false);
  }

  /** Agrega RUT con la misma decisión, motivo y vigencia. Un Lector no puede. Quien llama ya validó que no existan. */
  agregar(ruts: readonly string[], datos: DatosExcepcion): void {
    if (!this.puedeEditar()) {
      return;
    }
    const en = Date.now();
    this._draft.update((draft) => {
      const siguiente = { ...draft };
      ruts.forEach((rut, i) => this.fijar(siguiente, rut, { datos: { ...datos }, en: en - i }));
      return siguiente;
    });
  }

  /** Cambia la decisión, el motivo o la vigencia de un RUT (si vuelve a lo guardado, deja de ser un cambio). */
  editar(rut: string, datos: DatosExcepcion): void {
    if (!this.puedeEditar()) {
      return;
    }
    this._draft.update((draft) => {
      const siguiente = { ...draft };
      const previo = draft[rut];
      this.fijar(siguiente, rut, { datos: { ...datos }, en: previo?.en ?? Date.now() });
      return siguiente;
    });
  }

  /** Quita un RUT: si era nuevo se descarta; si estaba guardado queda "se quitará al guardar". */
  quitar(rut: string): void {
    if (!this.puedeEditar()) {
      return;
    }
    this._draft.update((draft) => {
      const siguiente = { ...draft };
      this.fijar(siguiente, rut, null);
      return siguiente;
    });
  }

  /** Deshace los cambios de un RUT: vuelve a lo guardado. */
  deshacer(rut: string): void {
    this.soltar(rut);
  }

  /** Descarta todos los cambios sin guardar. */
  descartar(): void {
    this._draft.set({});
    this._overwrite.set({});
  }

  /**
   * Arma el lote de `POST /excepciones/cambios`: nuevos → `agregar`, modificados → `editar` y por quitar → `quitar`,
   * con la versión de cada RUT que el usuario leyó. `null` si no hay cambios. No llama a la API.
   */
  construirLote(comentario?: string): GuardarExcepciones | null {
    const base = new Map(this._base().map((e) => [e.rut, e]));
    const overwrite = this._overwrite();
    const agregar: GuardarExcepciones['agregar'] = [];
    const editar: GuardarExcepciones['editar'] = [];
    const quitar: GuardarExcepciones['quitar'] = [];
    for (const [rut, borrador] of Object.entries(this._draft())) {
      const guardada = base.get(rut);
      const sobrescribe = overwrite[rut];
      const extra = sobrescribe ? { sobrescribe } : {};
      if (borrador === null) {
        if (guardada) {
          quitar.push({ rut, version: guardada.version, ...extra });
        }
      } else if (guardada) {
        editar.push({ rut, ...borrador.datos, version: guardada.version, ...extra });
      } else {
        agregar.push({ rut, ...borrador.datos });
      }
    }
    if (agregar.length + editar.length + quitar.length === 0) {
      return null;
    }
    const texto = comentario?.trim();
    return { ...(texto ? { comentario: texto } : {}), agregar, editar, quitar };
  }

  /**
   * Guarda los cambios: `POST /excepciones/cambios` en una transacción, todo o nada.
   * - 200: los RUT guardados pasan a la lista con su versión nueva y los quitados salen; el resto de cambios se conserva;
   * - 409: no se guardó nada; la versión del servidor de cada RUT en conflicto ya está en la lista guardada y se devuelve
   *   para que el usuario elija (`resolverConflictos`).
   */
  async guardar(comentario?: string): Promise<ResultadoGuardarExcepciones> {
    if (!this.puedeEditar()) {
      return { tipo: 'sin-permiso' };
    }
    if (this._guardando()) {
      return { tipo: 'ocupado' };
    }
    const lote = this.construirLote(comentario);
    if (!lote) {
      return { tipo: 'sin-cambios' };
    }
    const epoca = this.epoca;
    this._guardando.set(true);
    try {
      const respuesta = await this.api.guardar(lote);
      if (epoca !== this.epoca) {
        return { tipo: 'error' };
      }
      const quitados = new Set(respuesta.quitados);
      const guardados = new Map(respuesta.items.map((e) => [e.rut, e]));
      this._base.update((base) =>
        ordenar([...base.filter((e) => !quitados.has(e.rut) && !guardados.has(e.rut)), ...guardados.values()]),
      );
      this._overwrite.update((o) =>
        Object.fromEntries(Object.entries(o).filter(([rut]) => this._draft()[rut] !== undefined)),
      );
      this.reconciliar();
      return { tipo: 'ok', cantidad: lote.agregar.length + lote.editar.length + lote.quitar.length };
    } catch (error) {
      if (epoca !== this.epoca || !(error instanceof ErrorGuardarExcepciones)) {
        return { tipo: 'error' };
      }
      if (error.esConflicto()) {
        return this.registrarConflictos(lote, error.cuerpo.conflictos);
      }
      if (error.esBloqueo()) {
        return { tipo: 'bloqueo' };
      }
      return error.status === 403 ? { tipo: 'sin-permiso' } : { tipo: 'error' };
    } finally {
      if (epoca === this.epoca) {
        this._guardando.set(false);
      }
    }
  }

  /**
   * Aplica la elección del usuario a cada RUT en conflicto y reintenta guardar:
   * - `suyo`: descarta el cambio propio y deja lo que guardó el otro analista;
   * - `mio`: conserva el cambio propio sobre la versión del servidor (pasa a ser la base) y fija la sobrescritura
   *   (`'ana.rojas@demo.local v2'`) para la auditoría.
   * Los RUT sin elección quedan como están (siguen en conflicto). Devuelve el resultado del reintento.
   */
  async resolverConflictos(
    conflictos: readonly ConflictoExcepcion[],
    elecciones: Readonly<Record<string, EleccionConflictoExcepcion>>,
    comentario?: string,
  ): Promise<ResultadoGuardarExcepciones> {
    if (!this.puedeEditar()) {
      return { tipo: 'sin-permiso' };
    }
    for (const c of conflictos) {
      const eleccion = elecciones[c.rut];
      if (eleccion === 'suyo') {
        this.soltar(c.rut);
      } else if (eleccion === 'mio' && c.servidor) {
        const quien = `${quienGuardo(c.servidor)} v${c.servidor.version}`.slice(0, 200);
        this._overwrite.update((o) => ({ ...o, [c.rut]: quien }));
      }
    }
    this.reconciliar();
    return this.guardar(comentario);
  }

  /** Tras un 409: deja en la lista guardada lo que hay en el servidor y arma los conflictos para el modal. */
  private registrarConflictos(
    lote: GuardarExcepciones,
    conflictos: readonly { operacion: OperacionExcepcion; indice: number; servidor: Omit<Excepcion, 'rut'> | null }[],
  ): ResultadoGuardarExcepciones {
    const resueltos: ConflictoExcepcion[] = [];
    for (const { operacion, indice, servidor } of conflictos) {
      const peticion = lote[operacion][indice];
      if (!peticion) {
        return { tipo: 'error' };
      }
      const rut = peticion.rut;
      const borrador = this._draft()[rut];
      resueltos.push({
        rut,
        operacion,
        mio: operacion === 'quitar' || borrador === undefined || borrador === null ? null : { ...borrador.datos },
        servidor: servidor ? { ...servidor, rut } : null,
      });
    }
    const delServidor = new Map(resueltos.map((c) => [c.rut, c.servidor]));
    this._base.update((base) =>
      ordenar([
        ...base.filter((e) => !delServidor.has(e.rut)),
        ...resueltos.flatMap((c) => (c.servidor ? [c.servidor] : [])),
      ]),
    );
    this.reconciliar();
    return { tipo: 'conflicto', conflictos: resueltos };
  }

  /** Aplica un cambio normalizado al borrador `d` (modifica la copia). */
  private fijar(d: Record<string, Borrador>, rut: string, valor: Borrador): void {
    const guardada = this._base().find((e) => e.rut === rut);
    const sinCambio =
      valor === null ? guardada === undefined : guardada !== undefined && iguales(datosDe(guardada), valor.datos);
    if (sinCambio) {
      delete d[rut];
    } else {
      d[rut] = valor;
    }
  }

  private soltar(rut: string): void {
    this._draft.update((draft) => Object.fromEntries(Object.entries(draft).filter(([r]) => r !== rut)));
    this._overwrite.update((o) => Object.fromEntries(Object.entries(o).filter(([r]) => r !== rut)));
  }

  /** Quita del borrador lo que ya no es un cambio frente a la lista guardada (guardado, o igual al servidor). */
  private reconciliar(): void {
    this._draft.update((draft) => {
      const siguiente = { ...draft };
      for (const [rut, borrador] of Object.entries(draft)) {
        this.fijar(siguiente, rut, borrador);
      }
      return siguiente;
    });
    this._overwrite.update((o) =>
      Object.fromEntries(Object.entries(o).filter(([rut]) => this._draft()[rut] !== undefined)),
    );
  }
}

/** Nombre a mostrar de quien guardó por última vez: la tabla solo guarda su correo (y el nombre de quien la creó). */
export function quienGuardo(e: Excepcion): string {
  return e.actualizadoPor === e.creadoPor ? e.creadoNombre : e.actualizadoPor;
}
