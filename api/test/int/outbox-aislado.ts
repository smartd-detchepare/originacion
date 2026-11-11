import { readFile, rm, writeFile } from 'node:fs/promises';
import { afterAll, beforeAll, vi } from 'vitest';
import { OutboxLocalNotificador } from '../../src/notificaciones/outbox-local.notificador.js';
import { RUTA_OUTBOX } from '../../src/notificaciones/notificaciones.module.js';

/**
 * Aísla `api/tmp/teams-outbox.jsonl` en una suite: guarda su contenido antes, espera a que terminen las
 * notificaciones que la suite dejó en vuelo y lo restaura después (o lo borra si no existía). Las suites de integración
 * corren en serie (`fileParallelism: false`), así que no hay carreras entre archivos.
 */
export function aislarOutbox(): void {
  const pendientes: Promise<void>[] = [];
  let previo: string | null = null;

  beforeAll(async () => {
    previo = await readFile(RUTA_OUTBOX, 'utf8').catch(() => null);
    const original = OutboxLocalNotificador.prototype.notificarLote;
    vi.spyOn(OutboxLocalNotificador.prototype, 'notificarLote').mockImplementation(function (
      this: OutboxLocalNotificador,
      loteId: string,
    ) {
      const promesa = original.call(this, loteId);
      pendientes.push(promesa);
      return promesa;
    });
  });

  afterAll(async () => {
    await Promise.allSettled(pendientes);
    vi.restoreAllMocks();
    if (previo === null) await rm(RUTA_OUTBOX, { force: true });
    else await writeFile(RUTA_OUTBOX, previo, 'utf8');
  });
}
