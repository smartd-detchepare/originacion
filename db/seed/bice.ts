import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Datos del schema `mantenedor` exportados del Spanner de BICE (development) en JSON.
 * Los archivos viven en `seed/bice/` con el nombre que les dio la exportación.
 * La exportación trae los INT64 como texto y los nulos como '': aquí se pasan a número y a null.
 */

const carpeta = resolve(import.meta.dirname, 'bice');

export interface TablaBice {
  /** Nombre calificado con el schema, como se usa en las mutaciones. */
  tabla: string;
  /** Columnas de la clave primaria, en orden. */
  clave: string[];
  filas: Array<Record<string, unknown>>;
}

function leer(nombre: string): Array<Record<string, unknown>> {
  return JSON.parse(readFileSync(resolve(carpeta, `mantenedor.${nombre}.json`), 'utf-8')) as Array<
    Record<string, unknown>
  >;
}

/** '' y undefined → null. */
export function nulo(valor: unknown): unknown {
  return valor === '' || valor === undefined ? null : valor;
}

/** INT64 exportado como texto → número; '' → null. */
export function entero(valor: unknown): number | null {
  const v = nulo(valor);
  if (v === null) return null;
  const n = Number(v);
  if (!Number.isSafeInteger(n)) throw new Error(`Entero inválido: ${String(valor)}`);
  return n;
}

export function filaMetadata(r: Record<string, unknown>): Record<string, unknown> {
  return {
    NOMBRE_TABLA: r['NOMBRE_TABLA'],
    NOMBRE_COLUMNA: r['NOMBRE_COLUMNA'],
    POSICION: entero(r['POSICION']),
    TIPO_DATO_BQ: nulo(r['TIPO_DATO_BQ']),
    ES_ANULABLE: nulo(r['ES_ANULABLE']),
    DESCRIPCION_COLUMNA: nulo(r['DESCRIPCION_COLUMNA']),
    FECHA_CARGA: nulo(r['FECHA_CARGA']),
  };
}

export function filaRegla(r: Record<string, unknown>): Record<string, unknown> {
  return {
    regla_id: r['regla_id'],
    version: entero(r['version']),
    campo_evaluado: nulo(r['campo_evaluado']),
    operador: nulo(r['operador']),
    valor_corte: nulo(r['valor_corte']),
    tipo_dato: nulo(r['tipo_dato']),
    descripcion: nulo(r['descripcion']),
    estado_activo: nulo(r['estado_activo']),
    fecha_aplicacion: nulo(r['fecha_aplicacion']),
    usuario_aplicador: nulo(r['usuario_aplicador']),
    fecha_desactivacion: nulo(r['fecha_desactivacion']),
    usuario_desactivador: nulo(r['usuario_desactivador']),
  };
}

export function filaPausa(r: Record<string, unknown>): Record<string, unknown> {
  return {
    fecha_proceso: r['fecha_proceso'],
    solicitar_pausa: nulo(r['solicitar_pausa']),
    tipo_envio: nulo(r['tipo_envio']),
    motivo_operacion: nulo(r['motivo_operacion']),
    fecha_actualizacion: nulo(r['fecha_actualizacion']),
    usuario_operador: nulo(r['usuario_operador']),
  };
}

export function tablasBice(): TablaBice[] {
  return [
    {
      tabla: 'mantenedor.METADATA_TABLONES_ORIGINACION',
      clave: ['NOMBRE_TABLA', 'NOMBRE_COLUMNA'],
      filas: leer('METADATA_TABLONES_ORIGINACION').map(filaMetadata),
    },
    {
      tabla: 'mantenedor.MANTENEDOR_REGLAS_FILTRO',
      clave: ['regla_id', 'version'],
      filas: leer('MANTENEDOR_REGLAS_FILTRO').map(filaRegla),
    },
    {
      tabla: 'mantenedor.MANTENEDOR_CONTROL_PAUSA',
      clave: ['fecha_proceso'],
      filas: leer('MANTENEDOR_CONTROL_PAUSA').map(filaPausa),
    },
  ];
}
