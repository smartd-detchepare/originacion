import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OutboxLocalNotificador } from './outbox-local.notificador.js';
import type { TarjetaLoteService } from './tarjeta-lote.service.js';
import { construirTarjeta, type DatosLote, type MensajeTeams } from './tarjeta.js';

const datos = (loteId: string): DatosLote => ({
  loteId,
  autor: { nombre: 'Ana Rojas', correo: 'ana.rojas@demo.local', rol: 'Editor' },
  comentario: 'Cliente 12.345.678-5',
  en: new Date('2026-11-11T17:32:00Z'),
  cambios: [],
  urlBase: 'http://localhost:4200',
});

describe('OutboxLocalNotificador', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'outbox-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  const tarjetas = (existe = true): TarjetaLoteService =>
    ({ armar: async (id: string) => (existe ? construirTarjeta(datos(id)) : null) }) as unknown as TarjetaLoteService;

  it('crea el directorio si falta y agrega una línea JSON válida por tarjeta', async () => {
    const ruta = join(dir, 'no', 'existe', 'teams-outbox.jsonl');
    const n = new OutboxLocalNotificador(
      tarjetas(),
      ruta,
      'http://localhost:4200',
      () => new Date('2026-11-11T18:00:00Z'),
    );
    await n.notificarLote('lote-1');
    await n.notificarLote('lote-2');

    const lineas = (await readFile(ruta, 'utf8')).split('\n');
    expect(lineas).toHaveLength(3); // dos líneas y el salto final
    expect(lineas[2]).toBe('');
    const [a, b] = lineas
      .slice(0, 2)
      .map((l) => JSON.parse(l) as { loteId: string; en: string; mensaje: MensajeTeams });
    expect(a).toMatchObject({ loteId: 'lote-1', en: '2026-11-11T18:00:00.000Z' });
    expect(b?.loteId).toBe('lote-2');
    expect(a?.mensaje.attachments[0].content.type).toBe('AdaptiveCard');
    expect(JSON.stringify(a)).toContain('Ana Rojas');
    expect(JSON.stringify(a)).not.toContain('345.678');
  });

  it('no escribe si el lote no existe y nunca lanza', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const ruta = join(dir, 'teams-outbox.jsonl');
    await expect(
      new OutboxLocalNotificador(tarjetas(false), ruta, 'http://x').notificarLote('nada'),
    ).resolves.toBeUndefined();
    await expect(readFile(ruta, 'utf8')).rejects.toThrow();
    // ruta imposible (un archivo hace de directorio): tampoco lanza
    await writeFile(join(dir, 'archivo'), 'x');
    const roto = new OutboxLocalNotificador(tarjetas(), join(dir, 'archivo', 'x.jsonl'), 'http://x');
    await expect(roto.notificarLote('l')).resolves.toBeUndefined();
  });
});
