import { BadRequestException, HttpException, Logger, type ArgumentsHost } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorFilter } from './error.filter.js';

const RUT = '12.345.678-5';
const TOKEN = 'eyJhbGciOiJSUzI1NiJ9.payload-secreto.firma-secreta';
const WEBHOOK = 'https://bice.webhook.office.com/webhookb2/secreto-del-webhook';

/** Petición con todo lo sensible que un log descuidado podría volcar: cabeceras, cuerpo, query y parámetros. */
function crearHost() {
  const req = {
    method: 'PUT',
    path: '/api/v1/configuracion',
    url: `/api/v1/configuracion?rut=${RUT}&token=${TOKEN}`,
    query: { rut: RUT, token: TOKEN },
    headers: { authorization: `Bearer ${TOKEN}`, cookie: `sid=${TOKEN}`, 'x-request-id': 'req-1' },
    body: { rut: RUT, comentario: `contacto ${RUT}`, webhook: WEBHOOK },
  };
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const host = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ArgumentsHost;
  return { host, res };
}

describe('ErrorFilter · no registra datos sensibles', () => {
  afterEach(() => vi.restoreAllMocks());

  it('un error 500 con RUT, token y webhook en el mensaje solo deja en el log nombre, método, ruta y requestId', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { host, res } = crearHost();

    new ErrorFilter().catch(new Error(`falló ${RUT} con ${TOKEN} hacia ${WEBHOOK}`), host);

    expect(log).toHaveBeenCalledTimes(1);
    const registrado = JSON.stringify(log.mock.calls);
    for (const secreto of [RUT, '12.345.678', TOKEN, 'payload-secreto', WEBHOOK, 'secreto-del-webhook', 'Bearer']) {
      expect(registrado).not.toContain(secreto);
    }
    expect(log.mock.calls[0]?.[0]).toEqual({
      msg: 'Error no controlado',
      error: 'Error',
      metodo: 'PUT',
      ruta: '/api/v1/configuracion', // sin query string
      requestId: 'req-1',
    });
    // La respuesta tampoco filtra el mensaje interno.
    expect(JSON.stringify(res.json.mock.calls)).not.toContain(RUT);
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('un error de cliente (4xx) no escribe ningún log', () => {
    const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { host } = crearHost();

    new ErrorFilter().catch(new BadRequestException({ code: 'VALIDACION', message: 'Dato inválido' }), host);
    new ErrorFilter().catch(new HttpException('Conflicto', 409), host);

    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
