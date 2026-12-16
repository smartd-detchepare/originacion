import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILTROS } from '../seed/definiciones.ts';
import {
  generarSqlAjusteFase15,
  RESTRICCIONES_ELIMINADAS,
  RESTRICCIONES_NUEVAS,
  rutaSalidaAjuste,
} from './exportar-ajuste-fase-15-sql.ts';
import { leerSentencias } from './verificar-sql.ts';

describe('generarSqlAjusteFase15', () => {
  const sql = generarSqlAjusteFase15();
  const sentencias = leerSentencias(sql);

  it('es exactamente el archivo guardado (si falla: npm run db:ajuste-fase-15-sql)', () => {
    expect(sql).toBe(readFileSync(rutaSalidaAjuste, 'utf-8'));
  });

  it('advierte que pisa el valor y la definición de las 14 reglas que se mantienen', () => {
    expect(sql.split('\n').filter((l) => l.startsWith('--'))[0]).toContain('Ajuste de la fase 15');
    expect(sql).toContain('PISA el valor y la definición de las 14 reglas que se mantienen');
  });

  it('actualiza 14, inserta 2 nuevas, elimina 16 y sube config_estado', () => {
    const actualizaciones = sentencias.filter((s) => /^UPDATE mantenedor_config.filtro SET nombre = /.test(s));
    expect(actualizaciones).toHaveLength(14);
    for (const s of actualizaciones) {
      expect(s).toContain('version = version + 1');
      expect(s).toContain("actualizado_por = 'ajuste-fase-15'");
      expect(s).toContain('eliminado = false');
    }
    const insercion = sentencias.filter((s) => s.startsWith('INSERT OR IGNORE INTO mantenedor_config.filtro '));
    expect(insercion).toHaveLength(1);
    expect(insercion[0]!.split('\n').filter((l) => l.startsWith('('))).toHaveLength(2);
    for (const id of RESTRICCIONES_NUEVAS) expect(insercion[0]).toContain(`'${id}'`);
    const baja = sentencias.filter((s) => s.startsWith('UPDATE mantenedor_config.filtro SET eliminado = true'));
    expect(baja).toHaveLength(1);
    expect(baja[0]).toContain('AND eliminado = false');
    expect(RESTRICCIONES_ELIMINADAS).toHaveLength(16);
    for (const id of RESTRICCIONES_ELIMINADAS) expect(baja[0]).toContain(`'${id}'`);
    expect(sentencias.at(-1)).toMatch(/^UPDATE mantenedor_config.config_estado SET version = version \+ 1/);
    expect(sentencias).toHaveLength(14 + 1 + 1 + 1);
  });

  it('las eliminadas no están en la lista final', () => {
    const finales = new Set(FILTROS.filter((f) => f.etapa === 'RESTRICCION').map((f) => f.id));
    for (const id of RESTRICCIONES_ELIMINADAS) expect(finales.has(id)).toBe(false);
    for (const id of RESTRICCIONES_NUEVAS) expect(finales.has(id)).toBe(true);
  });
});
