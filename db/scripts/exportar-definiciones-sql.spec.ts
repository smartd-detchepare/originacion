import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILTROS, PARAMETROS } from '../seed/definiciones.ts';
import { generarSqlDefiniciones, rutaSalidaDefiniciones } from './exportar-definiciones-sql.ts';
import { leerSentencias } from './verificar-sql.ts';

const filasDe = (sql: string, tabla: string): number =>
  leerSentencias(sql)
    .filter((s) => s.startsWith(`INSERT OR IGNORE INTO mantenedor_config.${tabla} `))
    .reduce((n, s) => n + s.split('\n').filter((l) => l.startsWith('(')).length, 0);

describe('generarSqlDefiniciones', () => {
  it('es exactamente el archivo guardado (si falla: npm run db:definiciones-sql)', () => {
    expect(generarSqlDefiniciones()).toBe(readFileSync(rutaSalidaDefiniciones, 'utf-8'));
  });

  it('trae 155 filtros, 4 parámetros y 1 config_estado', () => {
    const sql = generarSqlDefiniciones();
    expect(FILTROS).toHaveLength(155);
    expect(PARAMETROS.length + 1).toBe(4);
    expect(filasDe(sql, 'filtro')).toBe(155);
    expect(filasDe(sql, 'parametro_proceso')).toBe(4);
    expect(filasDe(sql, 'config_estado')).toBe(1);
  });

  it('escapa comillas y barras invertidas en el nombre y en el JSON', () => {
    const f = FILTROS[0]!;
    const original = { nombre: f.nombre, valor: f.valor };
    f.nombre = "Renta 'bruta' \\ neta";
    f.valor = { nota: "it's \\ ok" };
    try {
      const sql = generarSqlDefiniciones();
      expect(sql).toContain("'Renta \\'bruta\\' \\\\ neta'");
      expect(sql).toContain(`JSON '{"nota":"it\\'s \\\\\\\\ ok"}'`);
    } finally {
      Object.assign(f, original);
    }
  });

  it('leerSentencias lo separa en 3 sentencias (155 filtros, 4 parámetros, 1 config)', () => {
    const sentencias = leerSentencias(readFileSync(rutaSalidaDefiniciones, 'utf-8'));
    expect(sentencias).toHaveLength(3);
    for (const s of sentencias) {
      expect(s.startsWith('INSERT OR IGNORE INTO ')).toBe(true);
      expect(s.split('\n').filter((l) => l.startsWith('(')).length).toBeLessThanOrEqual(200);
    }
  });
});
