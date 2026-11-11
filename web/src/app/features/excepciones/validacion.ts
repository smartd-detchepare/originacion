import { fmtRut, normRut, TIPO_EXCEPCION_TXT as TIPO_TXT, type TipoExcepcion } from '@originacion/contracts';

/** Ayuda bajo la decisión (`EX_HELP` del prototipo). */
export const AYUDA_TIPO: Readonly<Record<TipoExcepcion, string>> = {
  SIEMPRE: 'No pasa por restricciones ni novedades.',
  NUNCA: 'No se envía aunque pase los filtros.',
};

export type CampoFormulario = 'rut' | 'motivo' | 'hasta';

/**
 * Error de un formulario, en tres partes para dibujarlo sin HTML: lo que se muestra entre `antes` y `despues` va
 * en negrita (`resaltado`, por ejemplo los RUT inválidos). Todo es texto: la plantilla lo escapa.
 */
export interface ErrorFormulario {
  readonly campo: CampoFormulario;
  readonly antes: string;
  readonly resaltado: string;
  readonly despues: string;
}

const error = (campo: CampoFormulario, antes: string, resaltado = '', despues = ''): ErrorFormulario => ({
  campo,
  antes,
  resaltado,
  despues,
});

/** Separa el texto del campo RUT por espacios, saltos de línea, comas o punto y coma. */
export const partirRuts = (texto: string): string[] =>
  texto
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

export interface EntradaAlta {
  /** Texto del campo RUT (uno o varios). */
  readonly texto: string;
  readonly motivo: string;
  /** Fecha `YYYY-MM-DD` o vacío. */
  readonly hasta: string;
  /** Hoy (`YYYY-MM-DD`, America/Santiago). */
  readonly hoy: string;
  /** RUT que ya están en la lista (sin los que se quitarán) con su decisión. */
  readonly existentes: ReadonlyMap<string, TipoExcepcion>;
}

export type ResultadoAlta =
  | {
      readonly ok: true;
      readonly ruts: readonly string[];
      readonly motivo: string;
      readonly vigenteHasta: string | null;
    }
  | { readonly ok: false; readonly error: ErrorFormulario };

/**
 * Valida "Agregar RUT" (`exAdd` del prototipo), en el mismo orden y con los mismos mensajes: al menos un RUT, todos
 * con dígito verificador correcto (módulo 11), motivo, vigencia no anterior a hoy y ninguno repetido en la lista.
 * Los RUT se devuelven normalizados (`12345678-5`) y sin duplicados.
 */
export function validarAlta(e: EntradaAlta): ResultadoAlta {
  const tokens = partirRuts(e.texto);
  const motivo = e.motivo.trim();
  const hasta = e.hasta || null;
  if (tokens.length === 0) {
    return { ok: false, error: error('rut', 'Ingresa al menos un RUT.') };
  }
  const malos = tokens.filter((t) => normRut(t) === null);
  if (malos.length > 0) {
    return {
      ok: false,
      error: error(
        'rut',
        'RUT no válido: ',
        malos.slice(0, 5).join(', '),
        `${malos.length > 5 ? ` y ${malos.length - 5} más` : ''}. Revisa el número y el dígito verificador.`,
      ),
    };
  }
  if (!motivo) {
    return { ok: false, error: error('motivo', 'Indica el motivo: queda registrado en la auditoría.') };
  }
  if (hasta && hasta < e.hoy) {
    return { ok: false, error: error('hasta', 'La fecha de vigencia no puede ser anterior a hoy.') };
  }
  const ruts = [...new Set(tokens.map((t) => normRut(t) as string))];
  const ya = ruts.filter((r) => e.existentes.has(r));
  if (ya.length > 0) {
    return {
      ok: false,
      error: error(
        'rut',
        `Ya ${ya.length === 1 ? 'está' : 'están'} en la lista: `,
        ya
          .slice(0, 5)
          .map((r) => `${fmtRut(r)} (${TIPO_TXT[e.existentes.get(r) as TipoExcepcion]})`)
          .join(', '),
        '. Para cambiar sus datos, usa Editar en la lista.',
      ),
    };
  }
  return { ok: true, ruts, motivo, vigenteHasta: hasta };
}

export interface EntradaEdicion {
  readonly motivo: string;
  readonly hasta: string;
  readonly hoy: string;
  /** Vigencia que ya tenía el RUT: se puede conservar aunque ya haya vencido. */
  readonly hastaActual: string | null;
}

export type ResultadoEdicion =
  | { readonly ok: true; readonly motivo: string; readonly vigenteHasta: string | null }
  | { readonly ok: false; readonly error: ErrorFormulario };

/** Valida "Editar RUT": motivo obligatorio y vigencia no anterior a hoy (salvo que se conserve la que tenía). */
export function validarEdicion(e: EntradaEdicion): ResultadoEdicion {
  const motivo = e.motivo.trim();
  const hasta = e.hasta || null;
  if (!motivo) {
    return { ok: false, error: error('motivo', 'Indica el motivo: queda registrado en la auditoría.') };
  }
  if (hasta && hasta < e.hoy && hasta !== e.hastaActual) {
    return { ok: false, error: error('hasta', 'La fecha de vigencia no puede ser anterior a hoy.') };
  }
  return { ok: true, motivo, vigenteHasta: hasta };
}
