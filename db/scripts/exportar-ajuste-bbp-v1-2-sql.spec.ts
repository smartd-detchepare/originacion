import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILTROS } from '../seed/definiciones.ts';
import {
  generarSqlAjusteBbp12,
  NOVEDADES_ACTUALIZADAS,
  NOVEDADES_ELIMINADAS,
  NOVEDADES_NUEVAS_EN_METADATA,
  rutaSalidaAjusteBbp12,
} from './exportar-ajuste-bbp-v1-2-sql.ts';
import { leerSentencias } from './verificar-sql.ts';

describe('generarSqlAjusteBbp12', () => {
  const sql = generarSqlAjusteBbp12();
  const sentencias = leerSentencias(sql);

  it('es exactamente el archivo guardado (si falla: npm run db:ajuste-bbp-v1-2-sql)', () => {
    expect(sql).toBe(readFileSync(rutaSalidaAjusteBbp12, 'utf-8'));
  });

  it('actualiza 16 restricciones sin tocar `valor` ni `activo`', () => {
    const updates = sentencias.filter((s) => s.startsWith('UPDATE mantenedor_config.filtro SET nombre = '));
    expect(updates).toHaveLength(16);
    for (const f of FILTROS.filter((x) => x.etapa === 'RESTRICCION')) {
      const s = updates.find((u) => u.includes(`WHERE id = '${f.id}' AND etapa = 'RESTRICCION'`));
      expect(s, f.id).toBeDefined();
      expect(s).toContain("actualizado_por = 'ajuste-bbp-v1-2'");
      expect(s).toContain('version = version + 1');
      expect(s).not.toMatch(/\bvalor = /);
      expect(s).not.toMatch(/\bactivo = /);
    }
    expect(updates.filter((u) => u.includes('"elegirColumnas":true'))).toHaveLength(4);
  });

  it('deja Nivel de Renta en RTA_FINAL_MONTO sin tocar `valor` ni `activo`', () => {
    const s = sentencias.filter((x) => x.startsWith('UPDATE mantenedor_config.filtro SET codigos = '));
    expect(s).toHaveLength(1);
    expect(s[0]).toContain("codigos = ['RTA_FINAL_MONTO']");
    expect(s[0]).toContain("WHERE id = 'r_renta_min' AND etapa = 'RESTRICCION'");
    expect(s[0]).toContain("actualizado_por = 'ajuste-bbp-v1-2'");
    expect(s[0]).not.toMatch(/\bvalor = /);
    expect(s[0]).not.toMatch(/\bactivo = /);
  });

  it('actualiza 12 novedades (definición y orden), inserta 17 y da de baja 3', () => {
    const cambian = sentencias.filter((s) => s.startsWith('UPDATE mantenedor_config.filtro SET definicion = '));
    expect(cambian).toHaveLength(NOVEDADES_ACTUALIZADAS.length);
    for (const s of cambian) {
      expect(s).toMatch(/orden = \d+/);
      expect(s).not.toMatch(/\bvalor = /);
      expect(s).not.toMatch(/\bactivo = /);
    }
    const insercion = sentencias.filter((s) => s.startsWith('INSERT OR IGNORE INTO mantenedor_config.filtro '));
    const filas = insercion.flatMap((s) => s.split('\n').filter((l) => l.startsWith('(')));
    expect(filas).toHaveLength(17);
    for (const id of NOVEDADES_NUEVAS_EN_METADATA) expect(filas.some((l) => l.includes(`'${id}'`))).toBe(true);
    expect(filas.filter((l) => l.includes("'ADICIONAL'"))).toHaveLength(13);
    const baja = sentencias.filter((s) => s.startsWith('UPDATE mantenedor_config.filtro SET eliminado = true'));
    expect(baja).toHaveLength(1);
    expect(baja[0]).toContain('AND eliminado = false');
    for (const id of NOVEDADES_ELIMINADAS) expect(baja[0]).toContain(`'${id}'`);
  });

  it('sube config_estado una vez, al final', () => {
    expect(sentencias.at(-1)).toMatch(/^UPDATE mantenedor_config.config_estado SET version = version \+ 1/);
    expect(sentencias.filter((s) => s.includes('config_estado'))).toHaveLength(1);
  });

  it('las novedades que salen no están en la lista final y las nuevas y actualizadas sí', () => {
    const ids = new Set(FILTROS.map((f) => f.id));
    for (const id of NOVEDADES_ELIMINADAS) expect(ids.has(id), id).toBe(false);
    for (const id of [...NOVEDADES_NUEVAS_EN_METADATA, ...NOVEDADES_ACTUALIZADAS]) expect(ids.has(id), id).toBe(true);
  });
});
