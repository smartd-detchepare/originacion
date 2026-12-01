import { Injectable } from '@nestjs/common';
import {
  diasDelRango,
  type ActividadFiltros,
  type ActividadRespuesta,
  type Kpi,
  type ResumenQuery,
  type ResumenRespuesta,
  type SeccionActividad,
} from '@originacion/contracts';
import { ActividadRepository, type FilaAgregado, type FilaEjecucion } from './actividad.repository.js';

/** Secciones que siempre salen en la serie por sección (como las tres del prototipo), aunque estén en cero. */
const SECCIONES_FIJAS: readonly SeccionActividad[] = ['restricciones', 'novedades', 'parametros'];
const MS_DIA = 86_400_000;

/** `fecha` + `n` días (puede ser negativo). Aritmética en UTC sobre fechas sin hora: no la afecta el cambio de hora. */
export function sumarDias(fecha: string, n: number): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + n * MS_DIA).toISOString().slice(0, 10);
}

/** Cada día de `[desde, hasta]`, ambos incluidos. */
export function diasEntre(desde: string, hasta: string): string[] {
  return Array.from({ length: diasDelRango(desde, hasta) }, (_, i) => sumarDias(desde, i));
}

/** Variación % con un decimal: 0 si ambos son 0; null si no hay base de comparación (anterior 0 y valor > 0). */
export function variacionPct(valor: number, anterior: number): number | null {
  if (anterior === 0) return valor === 0 ? 0 : null;
  return Math.round(((valor - anterior) / anterior) * 1000) / 10;
}

const kpi = (valor: number, anterior: number): Kpi => ({
  valor,
  anterior,
  variacionPct: variacionPct(valor, anterior),
});

const esCambio = (f: FilaAgregado): boolean => f.tipo === 'cambio' || f.tipo === 'conflicto';

@Injectable()
export class ActividadService {
  constructor(private readonly repo: ActividadRepository) {}

  async listar(filtros: ActividadFiltros): Promise<ActividadRespuesta> {
    const { filas, total } = await this.repo.listar(filtros);
    return { items: filas, total, pagina: filtros.pagina, tamano: filtros.tamano };
  }

  /**
   * KPI y series de `[desde, hasta]` contra el período anterior de igual largo (los `dias` días justo antes).
   * Siempre responde: sin datos, todo en cero y las series con todos sus días.
   */
  async resumen({ desde, hasta }: ResumenQuery): Promise<ResumenRespuesta> {
    const dias = diasDelRango(desde, hasta);
    const anteriorDesde = sumarDias(desde, -dias);
    const anteriorHasta = sumarDias(desde, -1);
    const [agregados, ejecuciones, nombres] = await Promise.all([
      this.repo.agregados(anteriorDesde, hasta),
      this.repo.ejecuciones(desde, hasta),
      this.repo.nombresUsuarios(),
    ]);
    // Los días son `AAAA-MM-DD`: la comparación de texto es cronológica.
    const actual = agregados.filter((f) => f.dia >= desde);
    const previo = agregados.filter((f) => f.dia <= anteriorHasta);

    const suma = (filas: FilaAgregado[], donde: (f: FilaAgregado) => boolean): number =>
      filas.reduce((acc, f) => (donde(f) ? acc + f.n : acc), 0);
    const ejecucion = (resultado: string) => (f: FilaAgregado) => f.tipo === 'ejecucion' && f.resultado === resultado;
    const analistas = (filas: FilaAgregado[]): number => new Set(filas.filter(esCambio).map((f) => f.usuario)).size;

    return {
      desde,
      hasta,
      dias,
      anteriorDesde,
      anteriorHasta,
      kpis: {
        cambios: kpi(suma(actual, esCambio), suma(previo, esCambio)),
        ejecucionesCorrectas: kpi(suma(actual, ejecucion('ok')), suma(previo, ejecucion('ok'))),
        ejecucionesConError: kpi(suma(actual, ejecucion('error')), suma(previo, ejecucion('error'))),
        ejecucionesNoEjecutadas: kpi(suma(actual, ejecucion('detenida')), suma(previo, ejecucion('detenida'))),
        analistas: kpi(analistas(actual), analistas(previo)),
        conflictos: kpi(
          suma(actual, (f) => f.tipo === 'conflicto'),
          suma(previo, (f) => f.tipo === 'conflicto'),
        ),
      },
      usuarios: [...new Set(nombres.filter((n) => n !== 'Sistema'))].sort((a, b) => a.localeCompare(b, 'es')),
      series: {
        cambiosPorDia: this.cambiosPorDia(desde, hasta, actual),
        ejecucionesPorDia: this.ejecucionesPorDia(desde, hasta, ejecuciones),
        porUsuario: this.porUsuario(actual),
        porSeccion: this.porSeccion(actual),
      },
    };
  }

  private cambiosPorDia(
    desde: string,
    hasta: string,
    filas: FilaAgregado[],
  ): ResumenRespuesta['series']['cambiosPorDia'] {
    const porDia = new Map(diasEntre(desde, hasta).map((fecha) => [fecha, 0]));
    for (const f of filas) if (esCambio(f)) porDia.set(f.dia, (porDia.get(f.dia) ?? 0) + f.n);
    return [...porDia].map(([fecha, cantidad]) => ({ fecha, cantidad }));
  }

  /** Una ejecución por día: si hubiera más de una, manda la última (como el prototipo). */
  private ejecucionesPorDia(
    desde: string,
    hasta: string,
    ejecuciones: FilaEjecucion[],
  ): ResumenRespuesta['series']['ejecucionesPorDia'] {
    const ultima = new Map<string, FilaEjecucion>();
    for (const e of ejecuciones) ultima.set(e.dia, e); // vienen de la más antigua a la más reciente
    return diasEntre(desde, hasta).map((fecha) => {
      const e = ultima.get(fecha);
      return { fecha, resultado: e?.resultado ?? null, detalle: e?.detalle ?? null };
    });
  }

  private porUsuario(filas: FilaAgregado[]): ResumenRespuesta['series']['porUsuario'] {
    const porCorreo = new Map<string, { usuarioNombre: string; cantidad: number }>();
    for (const f of filas) {
      if (!esCambio(f) || f.usuario === null) continue;
      // Las filas vienen del día más reciente al más antiguo: el nombre que queda es el más reciente.
      const actual = porCorreo.get(f.usuario) ?? { usuarioNombre: f.usuarioNombre ?? f.usuario, cantidad: 0 };
      actual.cantidad += f.n;
      porCorreo.set(f.usuario, actual);
    }
    return [...porCorreo]
      .map(([usuario, v]) => ({ usuario, usuarioNombre: v.usuarioNombre, cantidad: v.cantidad }))
      .sort((a, b) => b.cantidad - a.cantidad || a.usuarioNombre.localeCompare(b.usuarioNombre, 'es'));
  }

  private porSeccion(filas: FilaAgregado[]): ResumenRespuesta['series']['porSeccion'] {
    const porSeccion = new Map<SeccionActividad, number>(SECCIONES_FIJAS.map((s) => [s, 0]));
    for (const f of filas) {
      if (!esCambio(f) || f.seccion === null) continue;
      porSeccion.set(f.seccion, (porSeccion.get(f.seccion) ?? 0) + f.n);
    }
    return [...porSeccion].map(([seccion, cantidad]) => ({ seccion, cantidad }));
  }
}
