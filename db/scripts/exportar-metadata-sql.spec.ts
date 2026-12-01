import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { tablasBice } from '../seed/bice.ts';
import { generarSqlMetadata, rutaSalidaMetadata } from './exportar-metadata-sql.ts';
import { leerSentencias } from './verificar-sql.ts';

const filasReales = (): Array<Record<string, unknown>> =>
  tablasBice().find((t) => t.tabla === 'mantenedor.METADATA_TABLONES_ORIGINACION')?.filas ?? [];

const filaFalsa = (columna: string, descripcion: string, posicion = 1): Record<string, unknown> => ({
  NOMBRE_TABLA: 'BANCO',
  NOMBRE_COLUMNA: columna,
  POSICION: posicion,
  TIPO_DATO_BQ: 'STRING',
  ES_ANULABLE: false,
  DESCRIPCION_COLUMNA: descripcion,
  FECHA_CARGA: '2026-11-11T14:56:21.000000001Z',
});

describe('generarSqlMetadata', () => {
  it('con el JSON real produce exactamente el contenido del archivo guardado', () => {
    expect(generarSqlMetadata(filasReales())).toBe(readFileSync(rutaSalidaMetadata, 'utf-8'));
  });

  it('escapa las comillas simples y las barras invertidas de la descripción', () => {
    const sql = generarSqlMetadata([filaFalsa('C1', "Monto 'bruto' \\ neto")]);
    expect(sql).toContain("'Monto \\'bruto\\' \\\\ neto'");
  });

  it('corta en sentencias de 200 filas como máximo', () => {
    const filas = Array.from({ length: 450 }, (_, i) => filaFalsa(`C${i}`, 'x', i + 1));
    const sentencias = leerSentencias(generarSqlMetadata(filas)).filter((s) => s.startsWith('INSERT'));
    expect(sentencias).toHaveLength(6);
    for (const sentencia of sentencias) {
      const filasSql = sentencia.split('\n').filter((linea) => linea.startsWith('('));
      expect(filasSql.length).toBeLessThanOrEqual(200);
    }
  });

  it('leerSentencias separa el archivo real en 4 sentencias (2 schemas x 2)', () => {
    const sentencias = leerSentencias(readFileSync(rutaSalidaMetadata, 'utf-8'));
    expect(sentencias).toHaveLength(4);
    for (const sentencia of sentencias) {
      expect(sentencia.startsWith('INSERT OR UPDATE INTO mantenedor')).toBe(true);
      expect(sentencia.endsWith(';')).toBe(false);
    }
  });
});
