import {
  fmtDate,
  hoyISO,
  partesEnZona,
  TIPO_EXCEPCION_TXT,
  valueText,
  ZONA_NEGOCIO,
  type ItemTexto,
} from '@originacion/contracts';
import { enmascararRut, enmascararRutsEnTexto } from './enmascarar.js';

/** Lo que muestra la tarjeta de un ítem de configuración (filtro, parámetro o proceso) que cambió. */
export interface CambioItem {
  clase: 'item';
  seccion: 'restricciones' | 'novedades' | 'parametros' | 'proceso';
  accion: string;
  /** Definición del ítem tal como está hoy; `null` si ya no existe (se muestra `entidadId` sin valores). */
  item: Omit<ItemTexto, 'data'> | null;
  entidadId: string;
  antes: ItemTexto['data'] | null;
  despues: ItemTexto['data'] | null;
}

/** Cambio en la lista de excepciones por RUT. El RUT solo se usa para enmascararlo. */
export interface CambioExcepcion {
  clase: 'excepcion';
  accion: string;
  rut: string;
  antes: { tipo?: string; vigenteHasta?: string | null } | null;
  despues: { tipo?: string; vigenteHasta?: string | null } | null;
}

export type CambioLote = CambioItem | CambioExcepcion;

/** Datos de un lote: lo único que necesita el constructor de la tarjeta (es puro: no lee ni escribe nada). */
export interface DatosLote {
  loteId: string;
  autor: { nombre: string; correo: string; rol: string };
  comentario: string | null;
  /** Momento del guardado (`lote_cambio.commit_ts`). */
  en: Date;
  cambios: readonly CambioLote[];
  /** URL base del front, p. ej. `http://localhost:4200` (se le quitan las barras finales). */
  urlBase: string;
}

/** Cuerpo que acepta el webhook de Teams (Workflows / Power Automate) con una Adaptive Card adjunta. */
export interface MensajeTeams {
  type: 'message';
  attachments: [
    {
      contentType: 'application/vnd.microsoft.card.adaptive';
      contentUrl: null;
      content: TarjetaAdaptable;
    },
  ];
}

export interface TarjetaAdaptable {
  type: 'AdaptiveCard';
  $schema: string;
  version: string;
  msteams: { width: 'Full' };
  body: Record<string, unknown>[];
  actions: Record<string, unknown>[];
}

/** Máximo de cambios que se detallan; el resto se resume (la tarjeta de Teams admite unos 28 KB). */
export const MAX_CAMBIOS_EN_TARJETA = 20;
const MAX_COMENTARIO = 500;

const SECCIONES: Record<string, string> = {
  restricciones: 'Restricciones',
  novedades: 'Novedades',
  parametros: 'Parámetros',
  proceso: 'Proceso',
  excepciones: 'Excepciones por RUT',
};

const RUTA: Record<string, string> = {
  restricciones: '/restricciones',
  novedades: '/novedades',
  parametros: '/parametros',
  proceso: '/restricciones', // la tarjeta del proceso vive en el encabezado de la pantalla de inicio
  excepciones: '/excepciones',
};

const ACCIONES: Record<string, string> = {
  editar: 'Editó',
  activar: 'Activó',
  desactivar: 'Desactivó',
  detener: 'Detuvo',
  reactivar: 'Reactivó',
  crear: 'Agregó',
  eliminar: 'Quitó',
};

/**
 * Texto seguro para un `TextBlock` de Adaptive Card. Teams interpreta un subconjunto de markdown (negrita, cursiva,
 * enlaces, listas): se escapa todo lo que lo activa para que un comentario no pueda armar enlaces ni formato.
 * También quita caracteres de control y de dirección, enmascara RUT y acota el largo.
 */
export function textoSeguro(texto: string, maximo = MAX_COMENTARIO): string {
  const sinControl = texto
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex -- se eliminan a propósito los caracteres de control
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  // Primero se enmascara y después se recorta: un RUT en el borde no puede quedar partido y a medio mostrar.
  const enmascarado = enmascararRutsEnTexto(sinControl);
  const acotado = enmascarado.length > maximo ? enmascarado.slice(0, maximo - 1) + '…' : enmascarado;
  return acotado
    .replace(/[\\*_[\]()`~<>]/g, (c) => `\\${c}`) // activan formato o enlaces
    .replace(/^(\s*)([-+]|\d+[.)])(?=\s)/gm, '$1\\$2') // inicio de lista
    .replace(/:\/\//g, ':\u200B//'); // evita el enlace automático de una URL suelta
}

/** `11-11-2026 14:32` en la hora de Chile. */
export function fechaHoraChile(en: Date): string {
  const p = partesEnZona(en, ZONA_NEGOCIO);
  const dos = (n: number): string => String(n).padStart(2, '0');
  return `${fmtDate(hoyISO(en, ZONA_NEGOCIO))} ${dos(p.hora)}:${dos(p.minuto)}`;
}

const valor = (item: Omit<ItemTexto, 'data'> | null, data: ItemTexto['data'] | null, ahora: Date): string =>
  item === null || data === null ? '—' : valueText({ ...item, data }, ahora, ZONA_NEGOCIO);

function lineaCambio(c: CambioLote, ahora: Date): { titulo: string; detalle: string } {
  const accion = ACCIONES[c.accion] ?? c.accion;
  if (c.clase === 'excepcion') {
    const tipo = (d: CambioExcepcion['antes']): string => {
      if (d === null) return '—';
      const base = d.tipo === 'SIEMPRE' || d.tipo === 'NUNCA' ? TIPO_EXCEPCION_TXT[d.tipo] : (d.tipo ?? '—');
      return d.vigenteHasta ? `${base}, hasta el ${fmtDate(d.vigenteHasta)}` : base;
    };
    return {
      titulo: `${SECCIONES['excepciones']} · RUT ${enmascararRut(c.rut)} · ${accion}`,
      detalle: `${tipo(c.antes)} → ${tipo(c.despues)}`,
    };
  }
  const nombre = c.item?.nombre ?? c.entidadId;
  return {
    titulo: `${SECCIONES[c.seccion]} · ${nombre} · ${accion}`,
    detalle: `${valor(c.item, c.antes, ahora)} → ${valor(c.item, c.despues, ahora)}`,
  };
}

/**
 * Arma el mensaje de Teams (Adaptive Card 1.4) de un lote: autor (nombre, correo, rol), cambios con antes → después
 * (`valueText`), comentario, fecha y hora de Chile y enlace a la pantalla. Función pura.
 *
 * Seguridad: todo texto que viene de personas o de la base pasa por `textoSeguro` (sin markdown, sin RUT completo) y
 * todo RUT se muestra enmascarado (`12.***.***-5`). La tarjeta nunca contiene un RUT completo.
 */
export function construirTarjeta(lote: DatosLote): MensajeTeams {
  const lineas = lote.cambios.slice(0, MAX_CAMBIOS_EN_TARJETA).map((c) => lineaCambio(c, lote.en));
  const restantes = lote.cambios.length - lineas.length;
  const primera = lote.cambios[0];
  const seccionPrimera =
    primera === undefined ? 'restricciones' : primera.clase === 'excepcion' ? 'excepciones' : primera.seccion;
  const url = `${lote.urlBase.replace(/\/+$/, '')}${RUTA[seccionPrimera] ?? '/restricciones'}`;

  const body: Record<string, unknown>[] = [
    {
      type: 'TextBlock',
      text: 'Cambios en el mantenedor de filtros',
      weight: 'Bolder',
      size: 'Medium',
      wrap: true,
    },
    {
      type: 'FactSet',
      facts: [
        { title: 'Quién', value: textoSeguro(`${lote.autor.nombre} (${lote.autor.correo})`, 300) },
        { title: 'Rol', value: textoSeguro(lote.autor.rol, 50) },
        { title: 'Cuándo', value: `${fechaHoraChile(lote.en)} (hora de Chile)` },
      ],
    },
    {
      type: 'TextBlock',
      text: `${lote.cambios.length === 1 ? '1 cambio' : `${lote.cambios.length} cambios`}`,
      weight: 'Bolder',
      spacing: 'Medium',
      wrap: true,
    },
    ...lineas.map((l) => ({
      type: 'Container',
      spacing: 'Small',
      items: [
        { type: 'TextBlock', text: textoSeguro(l.titulo, 300), weight: 'Bolder', wrap: true },
        { type: 'TextBlock', text: textoSeguro(l.detalle, 400), spacing: 'None', wrap: true },
      ],
    })),
  ];
  if (restantes > 0) {
    body.push({ type: 'TextBlock', text: `… y ${restantes} más`, isSubtle: true, wrap: true });
  }
  if (lote.comentario !== null && lote.comentario.trim() !== '') {
    body.push(
      { type: 'TextBlock', text: 'Comentario', weight: 'Bolder', spacing: 'Medium', wrap: true },
      { type: 'TextBlock', text: textoSeguro(lote.comentario), spacing: 'None', wrap: true },
    );
  }

  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          type: 'AdaptiveCard',
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          version: '1.4',
          msteams: { width: 'Full' },
          body,
          actions: [{ type: 'Action.OpenUrl', title: 'Abrir en el mantenedor', url }],
        },
      },
    ],
  };
}
