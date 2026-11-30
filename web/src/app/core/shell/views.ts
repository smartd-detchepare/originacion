// Textos de las vistas, copiados del objeto VIEWS del prototipo (mantenedor/index.html).

export type VistaId =
  'restricciones' | 'novedades' | 'excepciones' | 'parametros' | 'monitoreo' | 'variables' | 'usuarios';

export interface Vista {
  readonly title: string;
  readonly crumb: string;
  readonly desc: string;
}

export const VIEWS: Readonly<Record<VistaId, Vista>> = {
  restricciones: {
    title: 'Restricciones',
    crumb: 'Gestión / Restricciones · 1er filtro',
    desc: 'Reglas de negocio duras. Si un RUT cumple todas, no se evalúa su novedad y, si tiene una oferta vigente, se da de baja.',
  },
  novedades: {
    title: 'Validación de novedades',
    crumb: 'Gestión / Novedades · 2do filtro, antes de Experian',
    desc: 'Compara los datos del RUT de hoy contra la última ejecución. Solo los RUT con cambios relevantes se envían a Experian para recalcular la oferta.',
  },
  excepciones: {
    title: 'Excepciones por RUT',
    crumb: 'Gestión / Excepciones · antes de los filtros',
    desc: 'RUT puntuales que no siguen los filtros. Se revisan antes de las restricciones y las novedades, y su decisión manda sobre ellas.',
  },
  parametros: {
    title: 'Parámetros del proceso',
    crumb: 'Gestión / Parámetros · ORI-DF-Params',
    desc: 'Controles de ejecución del proceso batch diario de ofertas.',
  },
  monitoreo: {
    title: 'Registro de actividad',
    crumb: 'Monitoreo / Actividad del mantenedor y del proceso',
    desc: 'Quién cambió qué y cuándo, y con qué configuración corrió cada ejecución diaria del proceso.',
  },
  variables: {
    title: 'Catálogo de variables',
    crumb: 'Administración / Catálogo de variables',
    desc: 'Fichas de las variables del tablón. Es un catálogo aparte: no cambia la configuración de los filtros.',
  },
  usuarios: {
    title: 'Usuarios',
    crumb: 'Administración / Usuarios',
    desc: 'Usuarios de prueba del ingreso simulado. Es temporal: desaparece cuando el ingreso pase a Microsoft Entra.',
  },
};

export function esVistaId(valor: unknown): valor is VistaId {
  return typeof valor === 'string' && Object.hasOwn(VIEWS, valor);
}
