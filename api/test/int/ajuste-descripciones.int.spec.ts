import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generarSqlAjusteDescripciones } from '../../../db/scripts/exportar-ajuste-descripciones-sql.ts';
import { leerSentencias } from '../../../db/scripts/verificar-sql.ts';
import { FILTROS } from '../../../db/seed/definiciones.ts';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

interface Fila {
  id: string;
  definicion: { desc?: string; aplica?: string };
  activo: boolean;
  valor: unknown;
  version: string | number;
}

async function ejecutar(b: BaseTemporal, sql: string): Promise<void> {
  for (const s of leerSentencias(sql)) {
    await b.database.runTransactionAsync(async (tx) => {
      await tx.runUpdate({ sql: s });
      await tx.commit();
    });
  }
}

describe('ajuste de descripciones sobre una base con datos', () => {
  let base: BaseTemporal;
  const filas = async (): Promise<Fila[]> => {
    const [r] = await base.database.run({
      sql: `SELECT id, definicion, activo, valor, version FROM mantenedor_config.filtro WHERE etapa = 'RESTRICCION' ORDER BY id`,
      json: true,
    });
    return r as unknown as Fila[];
  };

  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
    // Estado "antiguo": descripción vieja y valores editados por analistas.
    await ejecutar(
      base,
      `UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","desc":"texto viejo"}' WHERE id = 'r_cast_int';
UPDATE mantenedor_config.filtro SET valor = JSON '{"value":1500000}', activo = false WHERE id = 'r_renta_min';`,
    );
    await ejecutar(base, generarSqlAjusteDescripciones());
    await ejecutar(base, generarSqlAjusteDescripciones()); // se puede correr más de una vez
  });

  afterAll(async () => {
    await base?.borrar();
  });

  it('las 16 restricciones quedan con la descripción del seed', async () => {
    const f = await filas();
    expect(f).toHaveLength(16);
    for (const fila of f) {
      const semilla = FILTROS.find((x) => x.id === fila.id);
      expect(fila.definicion).toEqual(semilla?.definicion);
      expect(fila.definicion.desc).toMatch(/^Excluye a /);
    }
  });

  it('conserva `valor` y `activo` de los analistas y sube la versión', async () => {
    const renta = (await filas()).find((x) => x.id === 'r_renta_min');
    expect(renta?.valor).toEqual({ value: 1500000 });
    expect(renta?.activo).toBe(false);
    expect(Number(renta?.version)).toBe(3); // 1 + dos corridas
    const [estado] = await base.database.run({
      sql: `SELECT version FROM mantenedor_config.config_estado`,
      json: true,
    });
    expect(Number((estado[0] as { version: string | number }).version)).toBe(3);
  });

  it('no toca las novedades', async () => {
    const [r] = await base.database.run({
      sql: `SELECT COUNT(*) AS n, MAX(version) AS v FROM mantenedor_config.filtro WHERE etapa = 'NOVEDAD'`,
      json: true,
    });
    expect(r[0]).toMatchObject({ v: 1 });
  });
});
