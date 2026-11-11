import { Injectable, computed, inject, signal } from '@angular/core';
import {
  ZONA_NEGOCIO,
  execInfo,
  type DataItem,
  type GuardarCambios,
  type InfoEjecucion,
  type ItemConfig,
  type ProcesoData,
  type Seccion,
  type SyncRespuesta,
} from '@originacion/contracts';
import { AuthService } from '../core/auth/auth.service';
import { canon } from './canon';
import { ConfiguracionApi, ErrorGuardar } from './configuracion.api';

export type Items = Readonly<Record<string, ItemConfig>>;

/** Cantidad de ítems con cambios sin guardar por sección del menú (misma forma que usa el shell). */
export interface CambiosPorSeccion {
  readonly restricciones: number;
  readonly novedades: number;
  readonly excepciones: number;
  readonly parametros: number;
}

/** Qué pasó con un ítem al aplicar un sondeo: `conflicto` = otro analista guardó un ítem que este usuario edita. */
export interface AvisoSync {
  readonly id: string;
  readonly nombre: string;
  readonly porNombre: string;
  readonly version: number;
  readonly conflicto: boolean;
}

/**
 * Resultado de guardar el ítem `proceso` (switch maestro):
 * - `ok`: guardado; `item` es la versión nueva (ya está en `base` y `draft`);
 * - `conflicto` (409): otro analista cambió el estado antes; `item` es la versión del servidor, ya adoptada;
 * - `bloqueo` (423, lo trata T4.6), `sin-permiso` (403) y `error` (400, red, respuesta inválida): no se guardó nada.
 */
export type ResultadoProceso =
  | { readonly tipo: 'ok'; readonly item: ItemConfig }
  | { readonly tipo: 'conflicto'; readonly item: ItemConfig }
  | { readonly tipo: 'bloqueo' | 'sin-permiso' | 'error' };

export interface KpiRatio {
  readonly activas: number;
  readonly total: number;
  /** Porcentaje entero de activas (0 si no hay ítems). */
  readonly pct: number;
}

export interface Kpis {
  readonly restricciones: KpiRatio & { readonly porConfirmar: number };
  readonly novedades: KpiRatio & { readonly conUmbral: number };
  /** Estado de la próxima ejecución (según el proceso y el parámetro `p_full` guardados); `null` sin datos. */
  readonly ejecucion: InfoEjecucion | null;
  /** Último ítem guardado por alguien (la pantalla lo muestra con `rel(en, ahora)`); `null` sin datos. */
  readonly ultimaModificacion: { readonly en: string; readonly por: string; readonly porNombre: string } | null;
}

const ORDEN_SECCIONES: readonly Seccion[] = ['restricciones', 'novedades', 'parametros', 'proceso'];
const ID_PROCESO = 'proceso';
const ID_FULL = 'p_full';

/** El ítem `proceso` se guarda aparte (switch maestro), nunca como parte del borrador. */
const esEditable = (item: ItemConfig): boolean => item.seccion !== 'proceso' && item.id !== ID_PROCESO;

const esActivo = (data: DataItem): boolean => 'on' in data && data.on;

/** Copia del registro sin esa clave. */
function sinClave<T>(registro: Readonly<Record<string, T>>, clave: string): Record<string, T> {
  return Object.fromEntries(Object.entries(registro).filter(([k]) => k !== clave));
}

const clonar = <T>(valor: T): T => structuredClone(valor);

function ratio(activas: number, total: number): KpiRatio {
  return { activas, total, pct: total ? Math.round((activas / total) * 100) : 0 };
}

/**
 * Estado de la configuración, con el mismo modelo del prototipo:
 * - `base`: último guardado conocido (lo que dice el servidor);
 * - `draft`: lo que el usuario edita;
 * - `remote`: versión del servidor de un ítem que el usuario edita y otro analista guardó (conflicto pendiente);
 * - `overwrite`: conflictos resueltos con "mantener el mío" (`'Ana Rojas v7'`, va a la auditoría).
 * Guardar y resolver conflictos llegan en T4.5; aquí queda listo `construirLote()`.
 */
@Injectable({ providedIn: 'root' })
export class ConfiguracionStore {
  private readonly api = inject(ConfiguracionApi);
  private readonly auth = inject(AuthService);

  private readonly _base = signal<Items>({});
  private readonly _draft = signal<Readonly<Record<string, DataItem>>>({});
  private readonly _remote = signal<Items>({});
  private readonly _overwrite = signal<Readonly<Record<string, string>>>({});
  private readonly _configVersion = signal(0);
  private readonly _ahora = signal(Date.now());
  private readonly _cargada = signal(false);
  private readonly _cargando = signal(false);
  private readonly _avisos = signal<readonly AvisoSync[]>([]);
  private readonly _guardandoProceso = signal(false);
  /** Cambia en cada `reiniciar()` para descartar una carga que quedó en vuelo de la sesión anterior. */
  private epoca = 0;

  readonly base = this._base.asReadonly();
  readonly draft = this._draft.asReadonly();
  readonly remote = this._remote.asReadonly();
  readonly overwrite = this._overwrite.asReadonly();
  /** Versión global de la configuración (el `desde` del próximo sondeo). */
  readonly configVersion = this._configVersion.asReadonly();
  /** Hora del servidor (ms) según la última respuesta; el reloj de los KPI (`execInfo`, `rel`). */
  readonly ahora = this._ahora.asReadonly();
  readonly cargada = this._cargada.asReadonly();
  readonly cargando = this._cargando.asReadonly();
  /** Avisos del último sondeo que trajo novedades; la interfaz los usa para destellar los ítems actualizados. */
  readonly avisos = this._avisos.asReadonly();
  /** `true` mientras se guarda el ítem `proceso` (el switch maestro se deshabilita para no enviar dos veces). */
  readonly guardandoProceso = this._guardandoProceso.asReadonly();

  /** Ítems en el orden del servidor (sección y `orden`). */
  readonly items = computed(() =>
    Object.values(this._base()).sort(
      (a, b) => ORDEN_SECCIONES.indexOf(a.seccion) - ORDEN_SECCIONES.indexOf(b.seccion) || a.orden - b.orden,
    ),
  );

  /** Ítems con cambios sin guardar: `canon(draft) !== canon(base)`. El proceso nunca entra. */
  readonly dirtyIds = computed(() => {
    const draft = this._draft();
    return this.items()
      .filter((item) => esEditable(item) && draft[item.id] !== undefined && canon(draft[item.id]) !== canon(item.data))
      .map((item) => item.id);
  });

  /** Ítems con cambios por sección: alimenta los puntos del menú y la barra de guardado. */
  readonly cambiosPorSeccion = computed<CambiosPorSeccion>(() => {
    const base = this._base();
    const cuenta = { restricciones: 0, novedades: 0, excepciones: 0, parametros: 0 };
    for (const id of this.dirtyIds()) {
      const seccion: Seccion | undefined = base[id]?.seccion;
      if (seccion === 'restricciones' || seccion === 'novedades' || seccion === 'parametros') {
        cuenta[seccion]++;
      }
    }
    return cuenta;
  });

  readonly kpis = computed<Kpis>(() => {
    const draft = this._draft();
    const base = this._base();
    const items = this.items();
    const delTipo = (seccion: Seccion) => items.filter((i) => i.seccion === seccion);
    const activas = (lista: readonly ItemConfig[]) => lista.filter((i) => esActivo(draft[i.id] ?? i.data)).length;

    const restricciones = delTipo('restricciones');
    const novedades = delTipo('novedades');
    const proceso = base[ID_PROCESO];
    const full = base[ID_FULL];
    const ultima = items.reduce<ItemConfig | null>((a, i) => (a === null || i.en > a.en ? i : a), null);

    const datosProceso: ProcesoData | null = proceso?.tipo === 'proceso' ? proceso.data : null;
    const valorFull = full?.tipo === 'date' ? full.data.value : null;

    return {
      restricciones: {
        ...ratio(activas(restricciones), restricciones.length),
        porConfirmar: restricciones.filter((i) => i.definicion.pending === true).length,
      },
      novedades: {
        ...ratio(activas(novedades), novedades.length),
        conUmbral: novedades.filter((i) => i.tipo === 'rango' && esActivo(draft[i.id] ?? i.data)).length,
      },
      ejecucion: datosProceso ? execInfo(datosProceso, valorFull, this._ahora(), ZONA_NEGOCIO) : null,
      ultimaModificacion: ultima ? { en: ultima.en, por: ultima.por, porNombre: ultima.porNombre } : null,
    };
  });

  /** Carga inicial (`GET /configuracion`): reemplaza todo el estado. Los errores se propagan al llamador. */
  async cargar(): Promise<void> {
    const epoca = this.epoca;
    this._cargando.set(true);
    try {
      const respuesta = await this.api.leer();
      if (epoca !== this.epoca) {
        return;
      }
      const base: Record<string, ItemConfig> = {};
      const draft: Record<string, DataItem> = {};
      for (const item of respuesta.items) {
        base[item.id] = item;
        draft[item.id] = clonar(item.data);
      }
      this._base.set(base);
      this._draft.set(draft);
      this._remote.set({});
      this._overwrite.set({});
      this._avisos.set([]);
      this._configVersion.set(respuesta.configVersion);
      this._ahora.set(Date.parse(respuesta.ahora));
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
    this._base.set({});
    this._draft.set({});
    this._remote.set({});
    this._overwrite.set({});
    this._avisos.set([]);
    this._configVersion.set(0);
    this._cargada.set(false);
    this._cargando.set(false);
    this._guardandoProceso.set(false);
  }

  /** Edición local de un ítem. Un Lector no puede editar; el proceso no se edita en el borrador. */
  aplicar(id: string, data: DataItem): void {
    if (!this.auth.puedeEditar()) {
      return;
    }
    const item = this._base()[id];
    if (!item || !esEditable(item)) {
      return;
    }
    this._draft.update((draft) => ({ ...draft, [id]: clonar(data) }));
    // Si el usuario volvió al valor original y mientras tanto otro guardó, ya no hay nada propio que proteger:
    // se adopta la versión del servidor (el sondeo no la volverá a traer, `configVersion` ya avanzó).
    if (canon(data) === canon(item.data)) {
      const remoto = this._remote()[id];
      if (remoto) {
        this.adoptar(remoto);
      }
      this.quitarSobrescritura(id);
    }
  }

  /**
   * Descarta los cambios sin guardar: el borrador vuelve a `base` y se limpian `remote` y `overwrite`. Si otro
   * analista había guardado un ítem que se estaba editando, se carga su versión (como el prototipo).
   */
  descartar(): void {
    for (const id of this.dirtyIds()) {
      const remoto = this._remote()[id];
      if (remoto) {
        this.adoptar(remoto);
      } else {
        const item = this._base()[id];
        if (item) {
          this._draft.update((draft) => ({ ...draft, [id]: clonar(item.data) }));
        }
      }
    }
    this._remote.set({});
    this._overwrite.set({});
  }

  /** Aplica la respuesta de un sondeo: versión global, hora del servidor y sus ítems. */
  recibirSync(respuesta: SyncRespuesta): AvisoSync[] {
    this._configVersion.update((actual) => Math.max(actual, respuesta.configVersion));
    this._ahora.set(Date.parse(respuesta.ahora));
    return this.aplicarSync(respuesta.items);
  }

  /**
   * Misma lógica que `sync()` del prototipo, por cada ítem más nuevo que el que se conoce:
   * - sin cambios propios (o el proceso, que no se edita en el borrador): actualiza `base` y `draft`;
   * - con cambios propios: guarda la versión del servidor en `remote` (conflicto) sin tocar el borrador.
   * Devuelve los avisos (no repite el de una versión ya avisada).
   */
  aplicarSync(items: readonly ItemConfig[]): AvisoSync[] {
    const base = { ...this._base() };
    const draft = { ...this._draft() };
    const remote = { ...this._remote() };
    const sucios = new Set(this.dirtyIds());
    const avisos: AvisoSync[] = [];

    for (const servidor of items) {
      const actual = base[servidor.id];
      if (actual && servidor.version <= actual.version) {
        continue;
      }
      const aviso = {
        id: servidor.id,
        nombre: servidor.nombre,
        porNombre: servidor.porNombre,
        version: servidor.version,
      };
      if (actual && sucios.has(servidor.id)) {
        if (remote[servidor.id]?.version !== servidor.version) {
          remote[servidor.id] = servidor;
          avisos.push({ ...aviso, conflicto: true });
        }
      } else {
        base[servidor.id] = servidor;
        draft[servidor.id] = clonar(servidor.data);
        delete remote[servidor.id];
        avisos.push({ ...aviso, conflicto: false });
      }
    }

    if (avisos.length > 0) {
      this._base.set(base);
      this._draft.set(draft);
      this._remote.set(remote);
      this._avisos.set(avisos);
    }
    return avisos;
  }

  /**
   * Arma el lote de `POST /configuracion/cambios` con los ítems sucios: la versión es la de `base` (la que el
   * usuario leyó) y `sobrescribe` viene de `overwrite`. `null` si no hay cambios. No llama a la API (T4.5).
   */
  construirLote(comentario?: string): GuardarCambios | null {
    const base = this._base();
    const draft = this._draft();
    const overwrite = this._overwrite();
    const cambios = this.dirtyIds().flatMap((id) => {
      const item = base[id];
      const data = draft[id];
      if (!item || !data) {
        return [];
      }
      const sobrescribe = overwrite[id];
      return [{ id, version: item.version, data: clonar(data), ...(sobrescribe ? { sobrescribe } : {}) }];
    });
    if (cambios.length === 0) {
      return null;
    }
    const texto = comentario?.trim();
    return { ...(texto ? { comentario: texto } : {}), cambios };
  }

  /**
   * Guarda de inmediato el ítem `proceso` (detener o reactivar): `POST /configuracion/cambios` con solo ese ítem, sin
   * pasar por el borrador ni por la barra de guardado. `versionBase` es la versión que el usuario vio al decidir
   * (por omisión, la de `base`); si el proceso cambió desde entonces, la API responde 409 y aquí se adopta la versión
   * del servidor en `base` y `draft`. En éxito se adopta la versión nueva.
   * No avanza `configVersion`: otros ítems guardados por terceros antes de este deben llegar por el sondeo.
   */
  async guardarProceso(data: ProcesoData, comentario?: string, versionBase?: number): Promise<ResultadoProceso> {
    const actual = this._base()[ID_PROCESO];
    if (!actual) {
      return { tipo: 'error' };
    }
    if (!this.auth.puedeEditar()) {
      return { tipo: 'sin-permiso' };
    }
    const epoca = this.epoca;
    const texto = comentario?.trim();
    const lote: GuardarCambios = {
      ...(texto ? { comentario: texto } : {}),
      cambios: [
        {
          id: ID_PROCESO,
          version: versionBase ?? actual.version,
          data: { activo: data.activo, hasta: data.hasta ?? null },
        },
      ],
    };
    this._guardandoProceso.set(true);
    try {
      const respuesta = await this.api.guardar(lote);
      const item = respuesta.items.find((i) => i.id === ID_PROCESO);
      if (epoca !== this.epoca) {
        return { tipo: 'error' };
      }
      if (!item) {
        return { tipo: 'error' };
      }
      this.adoptarProceso(item);
      return { tipo: 'ok', item };
    } catch (error) {
      if (epoca !== this.epoca || !(error instanceof ErrorGuardar)) {
        return { tipo: 'error' };
      }
      if (error.esConflicto()) {
        const servidor = error.cuerpo.conflictos.find((c) => c.id === ID_PROCESO)?.servidor;
        const base = this._base()[ID_PROCESO];
        if (servidor && base?.tipo === 'proceso' && 'activo' in servidor.data) {
          const { activo, hasta } = servidor.data;
          const item: ItemConfig = {
            ...base,
            data: { activo, hasta },
            version: servidor.version,
            por: servidor.por,
            porNombre: servidor.porNombre,
            en: servidor.en,
          };
          this.adoptarProceso(item);
          return { tipo: 'conflicto', item };
        }
        return { tipo: 'error' };
      }
      if (error.esBloqueo()) {
        return { tipo: 'bloqueo' };
      }
      return error.status === 403 ? { tipo: 'sin-permiso' } : { tipo: 'error' };
    } finally {
      if (epoca === this.epoca) {
        this._guardandoProceso.set(false);
      }
    }
  }

  /** El proceso no se edita en el borrador: `base` y `draft` siempre coinciden. Ignora una versión más vieja. */
  private adoptarProceso(item: ItemConfig): void {
    const actual = this._base()[ID_PROCESO];
    if (actual && item.version < actual.version) {
      return;
    }
    this._base.update((base) => ({ ...base, [ID_PROCESO]: item }));
    this._draft.update((draft) => ({ ...draft, [ID_PROCESO]: clonar(item.data) }));
  }

  /** Registra que el usuario conservó lo suyo en un conflicto (`'Ana Rojas v7'`); la usará `resolverConflictos` (T4.5). */
  fijarSobrescritura(id: string, quien: string): void {
    if (this._base()[id]) {
      this._overwrite.update((overwrite) => ({ ...overwrite, [id]: quien }));
    }
  }

  /** Reemplaza un ítem (base y borrador) por la versión del servidor y cierra su conflicto. */
  private adoptar(servidor: ItemConfig): void {
    this._base.update((base) => ({ ...base, [servidor.id]: servidor }));
    this._draft.update((draft) => ({ ...draft, [servidor.id]: clonar(servidor.data) }));
    this._remote.update((remote) => sinClave(remote, servidor.id));
    this.quitarSobrescritura(servidor.id);
  }

  private quitarSobrescritura(id: string): void {
    if (id in this._overwrite()) {
      this._overwrite.update((overwrite) => sinClave(overwrite, id));
    }
  }
}
