import type { TipoItem } from '@originacion/contracts';
import { FILTROS, PARAMETROS, type FiltroSemilla, type ParametroSemilla } from './definiciones.ts';

/**
 * Datos de demo para el entorno local (doc 08, SEED_DEMO). Portados de `monDemoData()` y de las
 * excepciones `EXCEP` del prototipo (mantenedor/index.html, líneas ~856-870 y ~1776-1811).
 * Con la misma semilla y la misma fecha de referencia produce exactamente los mismos datos.
 */

/** Semilla fija del prototipo. */
export const SEMILLA_DEMO = 20261110;
export const ZONA_HORARIA = 'America/Santiago';
const DIAS_HISTORIA = 180;

export type RolDemo = 'Editor' | 'Admin' | 'Lector';

export interface UsuarioDemo {
  correo: string;
  nombre: string;
  rol: RolDemo;
}

// El orden coincide con USERS del prototipo: el generador elige por índice.
const PEDRO: UsuarioDemo = { correo: 'pedro.soto@demo.local', nombre: 'Pedro Soto', rol: 'Editor' };
const ANA: UsuarioDemo = { correo: 'ana.rojas@demo.local', nombre: 'Ana Rojas', rol: 'Editor' };
const LUIS: UsuarioDemo = { correo: 'luis.perez@demo.local', nombre: 'Luis Pérez', rol: 'Admin' };
const CARLA: UsuarioDemo = { correo: 'carla.munoz@demo.local', nombre: 'Carla Muñoz', rol: 'Lector' };

export const USUARIOS_DEMO: readonly UsuarioDemo[] = [PEDRO, ANA, LUIS, CARLA];

export interface SesionDemo {
  id: string;
  usuario: string;
  usuario_nombre: string;
  inicio: Date;
}

export interface LoteDemo {
  id: string;
  config_version: number;
  usuario: string;
  usuario_nombre: string;
  rol: RolDemo;
  comentario: null;
  cantidad: number;
  notificado_en: null;
  commit_ts: Date;
}

export type AccionAuditoria = 'activar' | 'desactivar' | 'editar' | 'detener' | 'reactivar';

export interface AuditoriaDemo {
  id: string;
  lote_id: string;
  entidad: 'filtro' | 'parametro_proceso';
  entidad_id: string;
  seccion: 'restricciones' | 'novedades' | 'parametros' | 'proceso';
  accion: AccionAuditoria;
  antes: null;
  despues: null;
  version: number;
  usuario: string;
  usuario_nombre: string;
  rol: RolDemo;
  comentario: null;
  sobrescribio: string | null;
  commit_ts: Date;
}

export interface EjecucionDemo {
  id: string;
  fecha: string;
  tipo: 'DIARIA_CLIENTES' | 'MENSUAL_TODOS';
  full_client: boolean;
  resultado: 'ok' | 'error' | 'detenida';
  config_version: number;
  detalle: string;
  inicio: Date;
  fin: Date | null;
}

export interface ExcepcionDemo {
  rut: string;
  tipo: 'SIEMPRE' | 'NUNCA';
  motivo: string;
  vigente_hasta: string | null;
  version: number;
  creado_por: string;
  creado_nombre: string;
  creado_en: Date;
  actualizado_por: string;
  actualizado_en: Date;
}

export interface DatosDemo {
  fechaReferencia: string;
  usuarios: UsuarioDemo[];
  sesiones: SesionDemo[];
  lotes: LoteDemo[];
  auditorias: AuditoriaDemo[];
  ejecuciones: EjecucionDemo[];
  excepciones: ExcepcionDemo[];
}

interface DefDemo {
  id: string;
  seccion: 'restricciones' | 'novedades' | 'parametros';
  entidad: 'filtro' | 'parametro_proceso';
  tipo: TipoItem;
  conMonto: boolean;
}

const formateadorZona = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONA_HORARIA,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const formateadorFecha = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const pad = (n: number): string => String(n).padStart(2, '0');

/** Fecha de hoy (AAAA-MM-DD) en America/Santiago. */
export function hoyEnSantiago(): string {
  return formateadorFecha.format(new Date());
}

/** Desfase de America/Santiago respecto de UTC, en milisegundos, en el instante dado. */
function desfaseZona(instante: number): number {
  const partes = formateadorZona.formatToParts(new Date(instante));
  const campo = (tipo: string): number => Number(partes.find((p) => p.type === tipo)?.value);
  const comoUtc = Date.UTC(
    campo('year'),
    campo('month') - 1,
    campo('day'),
    campo('hour'),
    campo('minute'),
    campo('second'),
  );
  return comoUtc - instante;
}

/** Instante real de una hora de pared en America/Santiago. */
function enZona(y: number, mes: number, dia: number, h: number, m: number, s: number): Date {
  const comoUtc = Date.UTC(y, mes, dia, h, m, s);
  const primera = comoUtc - desfaseZona(comoUtc);
  return new Date(comoUtc - desfaseZona(primera));
}

function defFiltro(f: FiltroSemilla): DefDemo {
  return {
    id: f.id,
    seccion: f.etapa === 'RESTRICCION' ? 'restricciones' : 'novedades',
    entidad: 'filtro',
    tipo: f.tipo,
    conMonto: f.definicion['hasMonto'] === true,
  };
}

function defParametro(p: ParametroSemilla): DefDemo {
  return { id: p.id, seccion: 'parametros', entidad: 'parametro_proceso', tipo: p.tipo, conMonto: false };
}

function accionBD(texto: string): AccionAuditoria {
  if (texto === 'Activada') return 'activar';
  if (texto === 'Desactivada') return 'desactivar';
  return 'editar';
}

/**
 * Genera los datos de demo. `fechaReferencia` (AAAA-MM-DD) es el "hoy" de la historia:
 * los 180 días anteriores y las excepciones se calculan respecto de ella.
 */
export function generarDatosDemo(fechaReferencia: string = hoyEnSantiago()): DatosDemo {
  const [ay, am, ad] = fechaReferencia.split('-').map(Number) as [number, number, number];

  // PRNG del prototipo (congruencial lineal), sin cambios.
  let semilla = SEMILLA_DEMO;
  const rnd = (): number => (semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = <T>(lista: readonly T[]): T => lista[Math.floor(rnd() * lista.length)] as T;

  const RESTRICCIONES = FILTROS.filter((f) => f.etapa === 'RESTRICCION').map(defFiltro);
  const NOVEDADES = FILTROS.filter((f) => f.etapa === 'NOVEDAD').map(defFiltro);
  const PARAMETROS_DEF = PARAMETROS.map(defParametro);

  const accionDe = (def: DefDemo): string =>
    def.seccion === 'novedades'
      ? pick(['Activada', 'Desactivada', 'Condición de cambio modificada'])
      : def.seccion === 'parametros'
        ? 'Valor modificado'
        : pick([
            'Activada',
            'Desactivada',
            def.tipo === 'window'
              ? def.conMonto
                ? 'Monto tolerado modificado'
                : 'Ventana modificada'
              : def.tipo === 'flag'
                ? 'Valor Sí/No cambiado'
                : 'Umbral modificado',
          ]);

  const sesiones: SesionDemo[] = [];
  const lotes: LoteDemo[] = [];
  const auditorias: AuditoriaDemo[] = [];
  const ejecuciones: EjecucionDemo[] = [];
  const versiones = new Map<string, number>();
  let cfg = 140;
  let stopUntil = -1;

  for (let i = DIAS_HISTORIA; i >= 1; i--) {
    const dia = new Date(Date.UTC(ay, am - 1, ad - i));
    const y = dia.getUTCFullYear();
    const mes = dia.getUTCMonth();
    const d = dia.getUTCDate();
    const dow = dia.getUTCDay();
    const clave = `${y}-${pad(mes + 1)}-${pad(d)}`;
    const at = (h: number, m: number): Date => enZona(y, mes, d, h, m, Math.floor(rnd() * 60));
    if (dow === 0 || dow === 6) continue;

    let nSesion = 0;
    USUARIOS_DEMO.forEach((u) => {
      if (rnd() < 0.5) {
        const inicio = at(8 + Math.floor(rnd() * 2), Math.floor(rnd() * 60));
        nSesion++;
        sesiones.push({ id: `dem-ses-${clave}-${pad(nSesion)}`, usuario: u.correo, usuario_nombre: u.nombre, inicio });
      }
    });

    let nLote = 0;
    const registrar = (
      t: Date,
      usuario: UsuarioDemo,
      entidad: AuditoriaDemo['entidad'],
      entidadId: string,
      seccion: AuditoriaDemo['seccion'],
      accion: AccionAuditoria,
      sobrescribio: string | null,
    ): void => {
      nLote++;
      const idLote = `dem-lot-${clave}-${pad(nLote)}`;
      const version = (versiones.get(entidadId) ?? 1) + 1;
      versiones.set(entidadId, version);
      lotes.push({
        id: idLote,
        config_version: cfg,
        usuario: usuario.correo,
        usuario_nombre: usuario.nombre,
        rol: usuario.rol,
        comentario: null,
        cantidad: 1,
        notificado_en: null,
        commit_ts: t,
      });
      auditorias.push({
        id: `dem-aud-${clave}-${pad(nLote)}`,
        lote_id: idLote,
        entidad,
        entidad_id: entidadId,
        seccion,
        accion,
        antes: null,
        despues: null,
        version,
        usuario: usuario.correo,
        usuario_nombre: usuario.nombre,
        rol: usuario.rol,
        comentario: null,
        sobrescribio,
        commit_ts: t,
      });
    };

    const n = Math.floor(rnd() * rnd() * 7);
    for (let k = 0; k < n; k++) {
      const r = rnd();
      const def = pick(r < 0.55 ? RESTRICCIONES : r < 0.85 ? NOVEDADES : PARAMETROS_DEF);
      cfg++;
      const t = at(9 + Math.floor(rnd() * 9), Math.floor(rnd() * 60));
      const usuario = pick(USUARIOS_DEMO);
      registrar(t, usuario, def.entidad, def.id, def.seccion, accionBD(accionDe(def)), null);
    }

    if (n && rnd() < 0.12) {
      const a = pick(USUARIOS_DEMO);
      const b = pick(USUARIOS_DEMO.filter((x) => x !== a));
      const def = pick(RESTRICCIONES);
      const t = at(15, Math.floor(rnd() * 60));
      registrar(t, a, def.entidad, def.id, def.seccion, 'editar', b.nombre);
    }

    let resultado: EjecucionDemo['resultado'] = rnd() < 0.9 ? 'ok' : 'error';
    if (stopUntil < 0 && rnd() < 0.04) {
      stopUntil = i - 1 - Math.floor(rnd() * 2);
      const t = at(17, 10);
      registrar(t, pick(USUARIOS_DEMO), 'parametro_proceso', 'proceso', 'proceso', 'detener', null);
    }
    if (stopUntil >= 0) {
      resultado = 'detenida';
      if (i - 1 <= stopUntil) {
        stopUntil = -1;
        const t = at(18, 30);
        registrar(t, pick(USUARIOS_DEMO), 'parametro_proceso', 'proceso', 'proceso', 'reactivar', null);
      }
    }

    const mensual = dow === 5 && d >= 18 && d <= 24;
    const tipo: EjecucionDemo['tipo'] = mensual ? 'MENSUAL_TODOS' : 'DIARIA_CLIENTES';
    const nombreEjecucion = mensual ? 'Novedades todos' : 'Novedades clientes';
    const inicio = at(20, 5 + Math.floor(rnd() * 20));
    let detalle: string;
    let fin: Date | null = null;
    if (resultado === 'ok') {
      const duracion = 35 + Math.floor(rnd() * 40);
      detalle = `${nombreEjecucion} · configuración v${cfg} · duró ${duracion} min`;
      fin = new Date(inicio.getTime() + duracion * 60_000);
    } else if (resultado === 'error') {
      const causa = pick([
        'Experian no respondió tras 3 intentos',
        'Error al leer el tablón de origen',
        'Archivo rechazado por SFTP',
      ]);
      detalle = `${nombreEjecucion} · configuración v${cfg} · ${causa}`;
    } else {
      detalle = `${nombreEjecucion} · proceso detenido (risk-start)`;
    }
    ejecuciones.push({
      id: `dem-eje-${clave}`,
      fecha: clave,
      tipo,
      full_client: tipo === 'MENSUAL_TODOS',
      resultado,
      config_version: cfg,
      detalle,
      inicio,
      fin,
    });
  }

  // Excepciones por RUT del prototipo (RUT ficticios), con fechas relativas a la referencia.
  const relativa = (dias: number): { fecha: string; instante: Date } => {
    const f = new Date(Date.UTC(ay, am - 1, ad + dias));
    const fecha = `${f.getUTCFullYear()}-${pad(f.getUTCMonth() + 1)}-${pad(f.getUTCDate())}`;
    return { fecha, instante: enZona(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate(), 12, 0, 0) };
  };
  const excepcion = (
    rut: string,
    tipo: ExcepcionDemo['tipo'],
    motivo: string,
    vigenteHasta: number | null,
    creador: UsuarioDemo,
    haceDias: number,
  ): ExcepcionDemo => {
    const creado = relativa(-haceDias).instante;
    return {
      rut,
      tipo,
      motivo,
      vigente_hasta: vigenteHasta === null ? null : relativa(vigenteHasta).fecha,
      version: 1,
      creado_por: creador.correo,
      creado_nombre: creador.nombre,
      creado_en: creado,
      actualizado_por: creador.correo,
      actualizado_en: creado,
    };
  };
  const excepciones: ExcepcionDemo[] = [
    excepcion('15432876-9', 'SIEMPRE', 'Piloto comercial aprobado por riesgo', 30, ANA, 2),
    excepcion('9876543-3', 'NUNCA', 'El cliente pidió no recibir ofertas', null, LUIS, 9),
    excepcion('21345678-4', 'NUNCA', 'RUT usado en pruebas internas', -5, CARLA, 40),
  ];

  return {
    fechaReferencia,
    usuarios: [...USUARIOS_DEMO],
    sesiones,
    lotes,
    auditorias,
    ejecuciones,
    excepciones,
  };
}
