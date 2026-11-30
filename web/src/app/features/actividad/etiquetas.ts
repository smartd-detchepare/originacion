import type { ResultadoEjecucion, SeccionActividad, TipoEvento } from '@originacion/contracts';
import type { VarianteTag } from '../../shared/ui/tag/ui-tag';

// Textos de `MON_TIPOS`, `MON_SECC` y `MON_RES` del prototipo (mantenedor/index.html).

export const TIPOS: Readonly<Record<TipoEvento, string>> = {
  cambio: 'Cambio de configuración',
  ejecucion: 'Ejecución del proceso',
  proceso: 'Estado del proceso',
  conflicto: 'Conflicto resuelto',
  sesion: 'Inicio de sesión',
};

/** Secciones de la API más «Sistema» (que en la API no existe: ver `FiltroSeccion`). */
export const SECCIONES: Readonly<Record<SeccionActividad | 'sistema', string>> = {
  restricciones: 'Restricciones',
  novedades: 'Novedades',
  parametros: 'Parámetros',
  proceso: 'Proceso',
  excepciones: 'Excepciones',
  variables: 'Variables',
  usuarios: 'Usuarios',
  sistema: 'Sistema',
};

/** Opciones del filtro de sección: las del prototipo y «Excepciones» (la API registra sus cambios). */
export const CLAVES_FILTRO_SECCION = [
  'restricciones',
  'novedades',
  'parametros',
  'excepciones',
  'usuarios',
  'proceso',
  'sistema',
] as const;

export const RESULTADOS: Readonly<Record<ResultadoEjecucion, string>> = {
  ok: 'Correcta',
  error: 'Con error',
  detenida: 'No se ejecutó',
};

const VARIANTE_TIPO: Readonly<Record<Exclude<TipoEvento, 'ejecucion'>, VarianteTag>> = {
  cambio: 'type',
  conflicto: 'pend',
  proceso: 'missing',
  sesion: 'aplica',
};

const VARIANTE_RESULTADO: Readonly<Record<ResultadoEjecucion, VarianteTag>> = {
  ok: 'siempre',
  error: 'nunca',
  detenida: 'vencida',
};

/** Etiqueta del tipo de evento (`monTag` del prototipo); la ejecución lleva su resultado: «Ejecución · correcta». */
export function etiquetaEvento(tipo: TipoEvento, accion: string | null): { variante: VarianteTag; texto: string } {
  if (tipo === 'ejecucion') {
    const resultado = accion === 'ok' || accion === 'error' || accion === 'detenida' ? accion : 'detenida';
    return { variante: VARIANTE_RESULTADO[resultado], texto: `Ejecución · ${RESULTADOS[resultado].toLowerCase()}` };
  }
  return { variante: VARIANTE_TIPO[tipo], texto: TIPOS[tipo] };
}
