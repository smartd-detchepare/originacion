import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILTROS } from '../seed/definiciones.ts';
import { generarSqlAjusteDescripciones, rutaSalidaAjusteDescripciones } from './exportar-ajuste-descripciones-sql.ts';
import { leerSentencias } from './verificar-sql.ts';

describe('generarSqlAjusteDescripciones', () => {
  const sql = generarSqlAjusteDescripciones();
  const sentencias = leerSentencias(sql);
  const updates = sentencias.filter((s) => s.startsWith('UPDATE mantenedor_config.filtro SET definicion = '));

  it('es exactamente el archivo guardado (si falla: npm run db:ajuste-descripciones-sql)', () => {
    expect(sql).toBe(readFileSync(rutaSalidaAjusteDescripciones, 'utf-8'));
  });

  it('genera 16 UPDATE y la subida de config_estado', () => {
    expect(updates).toHaveLength(16);
    expect(sentencias).toHaveLength(17);
    expect(sentencias.at(-1)).toMatch(/^UPDATE mantenedor_config.config_estado SET version = version \+ 1/);
    for (const f of FILTROS.filter((x) => x.etapa === 'RESTRICCION')) {
      const s = updates.find((u) => u.includes(`WHERE id = '${f.id}' AND etapa = 'RESTRICCION'`));
      expect(s).toBeDefined();
      expect(s).toContain('version = version + 1');
      expect(s).toContain("actualizado_por = 'ajuste-descripciones'");
    }
  });

  it('no toca `valor` ni `activo`', () => {
    for (const s of updates) {
      expect(s).not.toMatch(/\bvalor = /);
      expect(s).not.toMatch(/\bactivo = /);
    }
  });

  it('cada restricción lleva su descripción y ninguna deja nombres de columnas en ella', () => {
    for (const f of FILTROS.filter((x) => x.etapa === 'RESTRICCION')) {
      const desc = f.definicion['desc'];
      expect(typeof desc).toBe('string');
      expect(desc as string).toMatch(/^Excluye a /);
      expect(desc as string).not.toMatch(/[A-Z]{3,}_[A-Z0-9_]+/);
    }
  });
});
