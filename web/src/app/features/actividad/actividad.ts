import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { USUARIOS_DEMO, fmtDate } from '@originacion/contracts';
import { UiAvatar } from '../../shared/ui/avatar/ui-avatar';
import { UiColChart, type ColumnaGrafico } from '../../shared/ui/col-chart/ui-col-chart';
import { UiEmpty } from '../../shared/ui/empty/ui-empty';
import { UiHbars, type FilaBarra } from '../../shared/ui/hbars/ui-hbars';
import { UiKpi } from '../../shared/ui/kpi/ui-kpi';
import { UiPager } from '../../shared/ui/pager/ui-pager';
import { UiSegmented, type OpcionSegmentada } from '../../shared/ui/segmented/ui-segmented';
import { UiSelect, type OpcionSelect } from '../../shared/ui/select/ui-select';
import { UiStripChart, type CeldaStrip } from '../../shared/ui/strip-chart/ui-strip-chart';
import { UiTag } from '../../shared/ui/tag/ui-tag';
import { ActividadStore, type FiltroSeccion, type FiltroTipo, type Periodo } from './actividad.store';
import { CLAVES_FILTRO_SECCION, RESULTADOS, SECCIONES, TIPOS, etiquetaEvento } from './etiquetas';
import { diaMes, diaSemana, fechaEvento, horaEvento } from './fechas';

const OPCIONES_PERIODO: readonly OpcionSegmentada[] = [
  { valor: '7', etiqueta: 'Últimos 7 días' },
  { valor: '30', etiqueta: 'Últimos 30 días' },
  { valor: '90', etiqueta: 'Últimos 90 días' },
  { valor: 'custom', etiqueta: 'Personalizado' },
];

const OPCIONES_TIPO: readonly OpcionSelect[] = [
  { valor: 'all', etiqueta: 'Todos los tipos' },
  ...Object.entries(TIPOS).map(([valor, etiqueta]) => ({ valor, etiqueta })),
];

/**
 * Usuarios del filtro: los de demo (`USERS` del prototipo) y «Sistema». La API no tiene un catálogo de analistas:
 * en producción esta lista y el «de N analistas» del KPI deben salir de los usuarios reales.
 */
const OPCIONES_USUARIO: readonly OpcionSelect[] = [
  { valor: 'all', etiqueta: 'Todos los usuarios' },
  ...USUARIOS_DEMO.map((u) => ({ valor: u.nombre, etiqueta: u.nombre })),
  { valor: 'Sistema', etiqueta: 'Sistema' },
];

const OPCIONES_SECCION: readonly OpcionSelect[] = [
  { valor: 'all', etiqueta: 'Todas las secciones' },
  ...CLAVES_FILTRO_SECCION.map((valor) => ({ valor, etiqueta: SECCIONES[valor] })),
];

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;

/** Pantalla del registro de actividad (`monViewHTML` y `renderMon` del prototipo): KPI, 4 gráficos y el listado. */
@Component({
  selector: 'app-actividad',
  imports: [UiAvatar, UiColChart, UiEmpty, UiHbars, UiKpi, UiPager, UiSegmented, UiSelect, UiStripChart, UiTag],
  providers: [ActividadStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './actividad.html',
  styleUrl: './actividad.scss',
  host: { class: 'block' },
})
export class Actividad {
  protected readonly store = inject(ActividadStore);

  protected readonly opcionesPeriodo = OPCIONES_PERIODO;
  protected readonly opcionesTipo = OPCIONES_TIPO;
  protected readonly opcionesUsuario = OPCIONES_USUARIO;
  protected readonly opcionesSeccion = OPCIONES_SECCION;
  protected readonly analistasTotal = USUARIOS_DEMO.length;
  protected readonly resultados = RESULTADOS;

  protected readonly periodoSeleccionado = computed(() => String(this.store.periodo()));
  protected readonly rango = this.store.rango;
  protected readonly personalizado = computed(() => this.store.periodo() === 'custom');

  // --- KPI ---
  protected readonly dias = computed(() => this.store.resumen()?.dias ?? 0);
  protected readonly deltaCambios = computed(() => {
    const k = this.store.resumen()?.kpis.cambios;
    return k ? k.valor - k.anterior : 0;
  });
  protected readonly textoDelta = computed(() => {
    const d = this.deltaCambios();
    return d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${-d}` : 'Sin variación';
  });
  protected readonly textoPeriodo = computed(() => (this.dias() === 1 ? '1 día' : `${this.dias()} días`));
  protected readonly textoAnterior = computed(() =>
    this.dias() === 1 ? 'el día anterior' : `los ${this.dias()} días anteriores`,
  );
  protected readonly ejecuciones = computed(() => {
    const k = this.store.resumen()?.kpis;
    const ok = k?.ejecucionesCorrectas.valor ?? 0;
    const error = k?.ejecucionesConError.valor ?? 0;
    const detenidas = k?.ejecucionesNoEjecutadas.valor ?? 0;
    const total = ok + error + detenidas;
    return { ok, error, detenidas, total, pct: total ? Math.round((ok / total) * 100) : 0 };
  });
  protected readonly analistas = computed(
    () => this.store.resumen()?.series.porUsuario.map((u) => u.usuarioNombre) ?? [],
  );

  // --- Gráficos ---
  protected readonly columnasDia = computed<readonly ColumnaGrafico[]>(() =>
    (this.store.resumen()?.series.cambiosPorDia ?? []).map(({ fecha, cantidad }) => ({
      valor: cantidad,
      tt: `${fmtDate(fecha)}${[0, 6].includes(diaSemana(fecha)) ? ' · fin de semana' : ''}\n${plural(cantidad, 'cambio', 'cambios')}`,
    })),
  );
  protected readonly maximoDia = computed(() =>
    Math.max(1, ...(this.store.resumen()?.series.cambiosPorDia ?? []).map((d) => d.cantidad)),
  );
  protected readonly ejeDias = computed(() => {
    const dias = this.store.resumen()?.series.cambiosPorDia ?? [];
    const medio = dias[Math.floor((dias.length - 1) / 2)];
    return dias.length ? [dias[0], medio, dias[dias.length - 1]].map((d) => diaMes(d?.fecha ?? '')) : [];
  });
  protected readonly ejeEjecuciones = computed(() => {
    const dias = this.ejeDias();
    return dias.length ? [dias[0] ?? '', dias[2] ?? ''] : [];
  });
  protected readonly celdas = computed<readonly CeldaStrip[]>(() =>
    (this.store.resumen()?.series.ejecucionesPorDia ?? []).map(({ fecha, resultado, detalle }) =>
      resultado === null
        ? { estado: 'none', tt: `${fmtDate(fecha)}\nSin ejecución` }
        : {
            estado: resultado,
            tt: `${fmtDate(fecha)} · ${RESULTADOS[resultado]}\n${detalle ?? ''}`,
          },
    ),
  );
  protected readonly filasUsuario = computed<readonly FilaBarra[]>(() =>
    (this.store.resumen()?.series.porUsuario ?? []).map((u) => ({
      etiqueta: u.usuarioNombre,
      valor: u.cantidad,
      avatar: true,
      tt: `${u.usuarioNombre}\n${plural(u.cantidad, 'cambio', 'cambios')}`,
    })),
  );
  protected readonly filasSeccion = computed<readonly FilaBarra[]>(() =>
    (this.store.resumen()?.series.porSeccion ?? []).map((s) => ({
      etiqueta: SECCIONES[s.seccion],
      valor: s.cantidad,
      tt: `${SECCIONES[s.seccion]}\n${plural(s.cantidad, 'cambio', 'cambios')}`,
    })),
  );

  // --- Listado ---
  protected readonly filas = computed(() =>
    this.store.eventos().map((e) => {
      const ms = Date.parse(e.en);
      const sistema = e.tipo === 'ejecucion' || e.usuario === null;
      return {
        id: e.id,
        fecha: fechaEvento(ms),
        hora: horaEvento(ms),
        sistema,
        usuario: sistema ? 'Sistema' : (e.usuarioNombre ?? e.usuario ?? '—'),
        etiqueta: etiquetaEvento(e.tipo, e.accion),
        seccion: e.seccion === null ? '—' : SECCIONES[e.seccion],
        detalle: e.detalle ?? e.nombre ?? '',
        comentario: e.comentario,
      };
    }),
  );
  protected readonly textoConteo = computed(() => {
    const n = this.store.eventos().length;
    return this.store.total() > 0
      ? `Mostrando ${this.store.desdeFila() + 1}–${this.store.desdeFila() + n} de ${this.store.total()}`
      : `Mostrando 0 de ${this.store.totalPeriodo()}`;
  });
  protected readonly conteoVisible = computed(
    () => !this.store.listaError() && !(this.store.listaCargando() && this.store.eventos().length === 0),
  );

  // --- Eventos de la plantilla ---
  protected seleccionarPeriodo(valor: string): void {
    this.store.seleccionarPeriodo(valor === 'custom' ? 'custom' : (Number(valor) as Periodo));
  }

  /** Aplica las dos fechas; una incompleta (mientras se escribe) se ignora. Deja los campos con lo que quedó aplicado. */
  protected cambiarFechas(desde: HTMLInputElement, hasta: HTMLInputElement): void {
    if (!desde.value || !hasta.value) {
      return;
    }
    this.store.fijarFechas(desde.value, hasta.value);
    desde.value = this.store.rango().desde;
    hasta.value = this.store.rango().hasta;
  }

  protected buscar(evento: Event): void {
    this.store.buscar((evento.target as HTMLInputElement).value);
  }

  protected cambiarTipo(valor: string): void {
    this.store.cambiarTipo(valor as FiltroTipo);
  }

  protected cambiarSeccion(valor: string): void {
    this.store.cambiarSeccion(valor as FiltroSeccion);
  }
}
