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

  const filas = async (): Promise<Array<{ sql_where: string; generado_por: string }>> => {
    const [r] = await base.database.run({
      sql: 'SELECT sql_where, generado_por FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL ORDER BY generado_en',
      json: true,
    });
    return r as Array<{ sql_where: string; generado_por: string }>;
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
});
