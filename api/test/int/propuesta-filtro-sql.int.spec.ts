import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { publicarPropuesta } from '../../../db/scripts/publicar-propuesta.ts';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

/** `npm run db:propuesta` también deja el WHERE en `MANTENEDOR_FILTRO_SQL` (misma lógica que cada guardado de la API). */
describe('db:propuesta y MANTENEDOR_FILTRO_SQL (emulador, base temporal)', () => {
  let base: BaseTemporal;
  beforeAll(async () => {
    base = await crearBaseTemporal({ sembrar: true });
  });
  afterAll(async () => {
    await base?.borrar();
  });

  const filas = async (): Promise<Array<{ sql_where: string; generado_por: string; estado: boolean }>> => {
    const [r] = await base.database.run({
      sql: 'SELECT sql_where, generado_por, estado FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL ORDER BY generado_en',
      json: true,
    });
    return r as Array<{ sql_where: string; generado_por: string; estado: boolean }>;
  };

  it('deja una fila con el WHERE; republicar sin cambios no agrega otra', async () => {
    const opciones = { schema: 'mantenedor_propuesta', excepciones: true };
    await publicarPropuesta(base.database, opciones, '2026-11-10');
    const primera = await filas();
    expect(primera).toHaveLength(1);
    expect(primera[0]?.generado_por).toBe('db:propuesta');
    expect(primera[0]?.sql_where).toContain('WHERE');
    expect(primera[0]?.sql_where).toContain('última configuración guardada');

    await publicarPropuesta(base.database, opciones, '2026-11-10');
    expect(await filas()).toHaveLength(1);
  });

  it('estado: solo la última fila es true; con todas en false y sin cambios, la última queda true sin fila nueva', async () => {
    const opciones = { schema: 'mantenedor_propuesta', excepciones: true };
    expect((await filas()).map((f) => f.estado)).toEqual([true]);

    // Simula una base recién migrada a V009: todas las filas en false.
    await base.database.runTransactionAsync(async (tx) => {
      await tx.runUpdate({ sql: 'UPDATE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL SET estado = FALSE WHERE TRUE' });
      await tx.commit();
    });
    expect((await filas()).map((f) => f.estado)).toEqual([false]);

    await publicarPropuesta(base.database, opciones, '2026-11-10');
    expect((await filas()).map((f) => f.estado)).toEqual([true]);
  });
});
