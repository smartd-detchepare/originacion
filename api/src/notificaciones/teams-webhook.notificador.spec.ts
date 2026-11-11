import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Logger } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { NotificacionesRepository } from './notificaciones.repository.js';
import type { TarjetaLoteService } from './tarjeta-lote.service.js';
import { construirTarjeta, type DatosLote } from './tarjeta.js';
import { TeamsWebhookNotificador, type OpcionesReintento } from './teams-webhook.notificador.js';

const RUT = '12.345.678-5';
const datos: DatosLote = {
  loteId: 'lote-1',
  autor: { nombre: 'Ana Rojas', correo: 'ana.rojas@demo.local', rol: 'Editor' },
  comentario: `Cliente ${RUT}`,
  en: new Date('2026-11-11T17:32:00Z'),
  cambios: [
    { clase: 'excepcion', accion: 'crear', rut: RUT, antes: null, despues: { tipo: 'NUNCA', vigenteHasta: null } },
  ],
  urlBase: 'http://localhost:4200',
};

describe('TeamsWebhookNotificador (servidor HTTP falso)', () => {
  let servidor: Server;
  let url: string;
  /** Códigos que responde el servidor, en orden; al agotarse responde 200. */
  let respuestas: number[] = [];
  let recibidos: { metodo?: string; tipo?: string; cuerpo: string }[] = [];

  beforeAll(async () => {
    servidor = createServer((req: IncomingMessage, res: ServerResponse) => {
      let cuerpo = '';
      req.on('data', (c: Buffer) => (cuerpo += c.toString()));
      req.on('end', () => {
        recibidos.push({ metodo: req.method, tipo: req.headers['content-type'], cuerpo });
        res.statusCode = respuestas.shift() ?? 200;
        res.end('1');
      });
    });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/webhook-secreto`;
  });
  afterAll(async () => {
    servidor.closeAllConnections();
    await new Promise<void>((ok) => servidor.close(() => ok()));
  });
  afterEach(() => {
    respuestas = [];
    recibidos = [];
    vi.restoreAllMocks();
  });

  const esperas: number[] = [];
  const opciones: OpcionesReintento = {
    intentos: 3,
    esperaBaseMs: 1000,
    timeoutMs: 2000,
    dormir: async (ms) => void esperas.push(ms), // sin esperar de verdad
  };
  const marcados: string[] = [];
  const repositorio = {
    marcarNotificado: async (id: string) => void marcados.push(id),
  } as unknown as NotificacionesRepository;
  const tarjetas = { armar: async () => construirTarjeta(datos) } as unknown as TarjetaLoteService;
  const crear = (u = url, repo = repositorio) =>
    new TeamsWebhookNotificador(tarjetas, repo, u, 'http://localhost:4200', opciones);
  const errores = () => vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

  it('hace POST JSON de la Adaptive Card y marca notificado_en al primer 200', async () => {
    marcados.length = 0;
    await crear().notificarLote('lote-1');
    expect(recibidos).toHaveLength(1);
    expect(recibidos[0]?.metodo).toBe('POST');
    expect(recibidos[0]?.tipo).toBe('application/json');
    const mensaje = JSON.parse(recibidos[0]?.cuerpo ?? '') as ReturnType<typeof construirTarjeta>;
    expect(mensaje.attachments[0].content.type).toBe('AdaptiveCard');
    expect(marcados).toEqual(['lote-1']);
  });

  it('reintenta ante 500: 3 intentos con espera exponencial, log con loteId y sin lanzar', async () => {
    marcados.length = 0;
    esperas.length = 0;
    respuestas = [500, 500, 500, 200];
    const log = errores();
    await expect(crear().notificarLote('lote-9')).resolves.toBeUndefined();
    expect(recibidos).toHaveLength(3);
    expect(esperas).toEqual([1000, 2000]);
    expect(marcados).toEqual([]);
    expect(log).toHaveBeenCalledOnce();
    const mensaje = String(log.mock.calls[0]?.[0]);
    expect(mensaje).toContain('lote-9');
    expect(mensaje).toContain('HTTP 500');
    expect(mensaje).not.toContain('webhook-secreto');
    expect(mensaje).not.toContain('345');
  });

  it('éxito si el segundo intento responde 200', async () => {
    marcados.length = 0;
    esperas.length = 0;
    respuestas = [500, 200];
    const log = errores();
    await crear().notificarLote('lote-2');
    expect(recibidos).toHaveLength(2);
    expect(esperas).toEqual([1000]);
    expect(marcados).toEqual(['lote-2']);
    expect(log).not.toHaveBeenCalled();
  });

  it('ni el cuerpo enviado ni el log contienen el RUT completo', async () => {
    respuestas = [500, 500, 500];
    const log = errores();
    await crear().notificarLote('lote-3');
    for (const r of recibidos) {
      expect(r.cuerpo).not.toMatch(/\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]/);
      expect(r.cuerpo).toContain('12.');
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain('345');
  });

  it('un error de red también reintenta y no lanza (ni expone la URL)', async () => {
    esperas.length = 0;
    const log = errores();
    // Puerto cerrado: se abre y se cierra un servidor para obtener uno libre.
    const efimero = createServer();
    await new Promise<void>((ok) => efimero.listen(0, '127.0.0.1', ok));
    const cerrado = `http://127.0.0.1:${(efimero.address() as AddressInfo).port}/secreto-xyz`;
    await new Promise<void>((ok) => efimero.close(() => ok()));
    await expect(crear(cerrado).notificarLote('lote-4')).resolves.toBeUndefined();
    expect(esperas).toEqual([1000, 2000]);
    expect(String(log.mock.calls[0]?.[0])).toContain('lote-4');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secreto-xyz');
  });

  it('si Teams acepta pero falla marcar notificado_en, no reenvía ni lanza', async () => {
    const log = errores();
    const roto = {
      marcarNotificado: async () => Promise.reject(new Error('spanner caído')),
    } as unknown as NotificacionesRepository;
    await expect(crear(url, roto).notificarLote('lote-5')).resolves.toBeUndefined();
    expect(recibidos).toHaveLength(1);
    expect(String(log.mock.calls[0]?.[0])).toContain('lote-5');
  });

  it('un lote inexistente o un fallo al armar la tarjeta no lanzan ni envían', async () => {
    const log = errores();
    const sin = { armar: async () => null } as unknown as TarjetaLoteService;
    const explota = {
      armar: async () => Promise.reject(new Error('boom con 12.345.678-5')),
    } as unknown as TarjetaLoteService;
    await new TeamsWebhookNotificador(sin, repositorio, url, 'http://x', opciones).notificarLote('a');
    await new TeamsWebhookNotificador(explota, repositorio, url, 'http://x', opciones).notificarLote('b');
    expect(recibidos).toHaveLength(0);
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain('345'); // no se vuelca el mensaje del error
  });
});
