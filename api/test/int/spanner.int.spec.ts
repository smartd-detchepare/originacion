import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HealthSchema } from '@originacion/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configurarApp } from '../../src/app.setup.js';
import { SPANNER_CONFIG, SpannerService } from '../../src/spanner/index.js';
import { crearBaseTemporal, type BaseTemporal } from './base-temporal.js';

// `ConfigModule.forRoot` valida al importar `AppModule`: el entorno debe fijarse antes de los imports.
vi.hoisted(() => {
  process.env['AUTH_MODE'] = 'local';
  process.env['DEV_JWT_SECRET'] = 'un-secreto-de-prueba-largo';
});

const INSERTAR_PARAMETRO = `
  INSERT INTO mantenedor_config.parametro_proceso
    (id, nombre, codigos, tipo, definicion, orden, valor, version, actualizado_por, actualizado_nombre, actualizado_en)
  VALUES
    (@id, @nombre, ARRAY<STRING>[], 'date', JSON '{}', 1, JSON '{}', 1, 'prueba', 'Prueba', PENDING_COMMIT_TIMESTAMP())`;

describe('Spanner (emulador, base temporal)', () => {
  let base: BaseTemporal;
  let app: INestApplication;
  let spanner: SpannerService;

  const nombreDe = async (id: string): Promise<string | undefined> => {
    const filas = await spanner.consultar<{ nombre: string }>(
      'SELECT nombre FROM mantenedor_config.parametro_proceso WHERE id = @id',
      {
        id,
      },
    );
    return filas[0]?.nombre;
  };

  beforeAll(async () => {
    base = await crearBaseTemporal();
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SPANNER_CONFIG)
      .useValue(base.config)
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
    spanner = app.get(SpannerService);
  });

  afterAll(async () => {
    await app?.close(); // cierra el cliente de Spanner (OnApplicationShutdown)
    await base?.borrar();
  });

  it('usa la base temporal y no la de desarrollo', () => {
    expect(base.config.base).toMatch(/^int-/);
    expect(spanner.database.formattedName_).toContain(`/databases/${base.config.base}`);
  });

  it('las migraciones dejaron el esquema aplicado', async () => {
    const filas = await spanner.consultar<{ version: string }>(
      'SELECT version FROM mantenedor_config.schema_migrations',
    );
    expect(filas.length).toBeGreaterThan(0);
  });

  it('escribe y lee dentro de una transacción y el commit persiste', async () => {
    const leidoDentro = await spanner.runInTransaction(async (tx) => {
      const afectadas = await tx.ejecutar(INSERTAR_PARAMETRO, { id: 'p_commit', nombre: 'Original' });
      expect(afectadas).toBe(1);
      const filas = await tx.consultar<{ nombre: string }>(
        'SELECT nombre FROM mantenedor_config.parametro_proceso WHERE id = @id',
        {
          id: 'p_commit',
        },
      );
      return filas[0]?.nombre;
    });
    expect(leidoDentro).toBe('Original');
    expect(await nombreDe('p_commit')).toBe('Original');
  });

  it('un error dentro de la transacción hace rollback: no queda ninguna escritura', async () => {
    await expect(
      spanner.runInTransaction(async (tx) => {
        await tx.ejecutar(INSERTAR_PARAMETRO, { id: 'p_rollback', nombre: 'Nuevo' });
        await tx.ejecutar('UPDATE mantenedor_config.parametro_proceso SET nombre = @nombre WHERE id = @id', {
          id: 'p_commit',
          nombre: 'Cambiado',
        });
        throw new Error('falla a mitad del lote');
      }),
    ).rejects.toThrow('falla a mitad del lote');

    expect(await nombreDe('p_rollback')).toBeUndefined();
    expect(await nombreDe('p_commit')).toBe('Original');
  });

  it('acepta parámetros de arreglo tipados (ARRAY<STRING>), también vacíos', async () => {
    const tipos = { ids: { type: 'array', child: { type: 'string' } } } as const;
    const buscar = (ids: string[]) =>
      spanner.runInTransaction((tx) =>
        tx.consultar<{ id: string }>(
          'SELECT id FROM mantenedor_config.parametro_proceso WHERE id IN UNNEST(@ids)',
          { ids },
          tipos,
        ),
      );
    expect((await buscar(['p_commit', 'otro'])).map((f) => f.id)).toEqual(['p_commit']);
    expect(await buscar([])).toEqual([]);
  });

  it('GET /api/v1/health hace SELECT 1 real contra la base', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(HealthSchema.parse(res.body)).toEqual({ status: 'ok', spanner: 'ok' });
  });
});
