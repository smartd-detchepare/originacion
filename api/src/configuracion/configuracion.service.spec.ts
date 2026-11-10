import { ConfiguracionRespuestaSchema, type ItemConfig } from '@originacion/contracts';
import { describe, expect, it } from 'vitest';
import type { ConfiguracionRepository } from './configuracion.repository.js';
import { ConfiguracionService } from './configuracion.service.js';

const ITEM: ItemConfig = {
  id: 'proceso',
  seccion: 'proceso',
  grupo: null,
  nombre: 'Estado del proceso',
  codigos: ['risk-start'],
  tipo: 'proceso',
  definicion: {},
  orden: 0,
  version: 3,
  por: 'ana@demo.local',
  porNombre: 'Ana Rojas',
  en: '2026-11-10T12:00:00.000Z',
  data: { activo: true, hasta: null },
};

describe('ConfiguracionService', () => {
  it('arma la respuesta con los ítems, la versión y la hora del reloj inyectado', async () => {
    const llamadas: string[] = [];
    const repositorio = {
      leerVersion: () => {
        llamadas.push('version');
        return Promise.resolve(7);
      },
      leerItems: () => {
        llamadas.push('items');
        return Promise.resolve([ITEM]);
      },
    } as unknown as ConfiguracionRepository;
    const servicio = new ConfiguracionService(repositorio, { ahora: () => new Date('2026-11-10T15:30:00.000Z') });

    const respuesta = await servicio.obtener();

    expect(respuesta).toEqual({ items: [ITEM], configVersion: 7, ahora: '2026-11-10T15:30:00.000Z' });
    expect(ConfiguracionRespuestaSchema.safeParse(respuesta).success).toBe(true);
    expect(llamadas).toEqual(['version', 'items']); // la versión se lee primero
  });
});
