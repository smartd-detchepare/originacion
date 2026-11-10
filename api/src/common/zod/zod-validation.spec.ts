import { Body, Controller, HttpException, HttpStatus, Post, Query, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { configurarApp } from '../../app.setup.js';
import { createZodDto } from './create-zod-dto.js';

class CrearDto extends createZodDto(z.object({ nombre: z.string().min(1), edad: z.number().int().min(18) })) {}
class ListarDto extends createZodDto(z.object({ pagina: z.coerce.number().int().positive().default(1) })) {}

// Controlador de prueba: solo existe en este spec.
@Controller('prueba')
class PruebaController {
  @Post()
  crear(@Body() dto: CrearDto) {
    return dto;
  }

  @Get()
  listar(@Query() q: ListarDto) {
    return q;
  }

  @Get('conflicto')
  conflicto(): never {
    throw new HttpException(
      { code: 'CONFLICTO', message: 'Otro analista guardó antes', version: 4 },
      HttpStatus.CONFLICT,
    );
  }

  @Get('explota')
  explota(): never {
    throw new Error('detalle interno 12.345.678-5');
  }
}

describe('ZodValidationPipe y ErrorFilter', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ controllers: [PruebaController] }).compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(() => app.close());

  it('un DTO inválido devuelve 400 con code VALIDACION y el detalle por ruta', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/prueba').send({ nombre: '', edad: 10 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDACION');
    expect(typeof res.body.requestId).toBe('string');
    expect(res.body.errores.map((e: { ruta: string }) => e.ruta).sort()).toEqual(['edad', 'nombre']);
    expect(JSON.stringify(res.body)).not.toContain('stack');
  });

  it('un DTO válido pasa y entrega el valor parseado', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/prueba').send({ nombre: 'Ana', edad: 30 });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ nombre: 'Ana', edad: 30 });
  });

  it('valida y convierte el query', async () => {
    const ok = await request(app.getHttpServer()).get('/api/v1/prueba?pagina=3');
    expect(ok.body).toEqual({ pagina: 3 });
    const mal = await request(app.getHttpServer()).get('/api/v1/prueba?pagina=-1');
    expect(mal.status).toBe(400);
    expect(mal.body.code).toBe('VALIDACION');
  });

  it('un JSON mal formado es 400 VALIDACION', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/prueba')
      .set('Content-Type', 'application/json')
      .send('{"nombre":');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDACION');
  });

  it('respeta el code y el detalle de errores de dominio y usa x-request-id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/prueba/conflicto').set('x-request-id', 'abc-1');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      code: 'CONFLICTO',
      message: 'Otro analista guardó antes',
      version: 4,
      requestId: 'abc-1',
    });
  });

  it('404 de ruta inexistente usa NO_ENCONTRADO', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nada');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NO_ENCONTRADO');
  });

  it('un error no controlado es 500 sin filtrar el detalle interno', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/prueba/explota');
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('ERROR_INTERNO');
    expect(JSON.stringify(res.body)).not.toContain('12.345.678');
  });
});
