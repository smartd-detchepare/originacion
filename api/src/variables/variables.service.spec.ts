import { describe, expect, it, vi } from 'vitest';
import { VariablesService } from './variables.service.js';
import type { VariablesRepository } from './variables.repository.js';

describe('VariablesService.listar', () => {
  function servicio() {
    const tablas = [{ tabla: 'BANCO', total: 44 }];
    const listar = vi.fn().mockResolvedValue({ items: [], tablas });
    const repo = { listar } as unknown as VariablesRepository;
    return { listar, tablas, servicio: new VariablesService(repo) };
  }

  it('pasa el texto en minúscula y la tabla, y arma items, total y tablas', async () => {
    const { listar, tablas, servicio: s } = servicio();
    listar.mockResolvedValueOnce({ items: [{ columna: 'a' }, { columna: 'b' }], tablas });
    const res = await s.listar({ tabla: 'CMF', q: 'MoRa' });
    expect(listar).toHaveBeenCalledWith({ tabla: 'CMF', texto: 'mora' });
    expect(res).toEqual({ items: [{ columna: 'a' }, { columna: 'b' }], total: 2, tablas });
  });

  it('pasa el uso al repositorio', async () => {
    const { listar, servicio: s } = servicio();
    await s.listar({ uso: 'sin' });
    expect(listar).toHaveBeenLastCalledWith({ uso: 'sin' });
  });

  it('sin filtros no manda ninguno; un q vacío tampoco', async () => {
    const { listar, servicio: s } = servicio();
    await s.listar({});
    expect(listar).toHaveBeenLastCalledWith({});
    await s.listar({ q: '' });
    expect(listar).toHaveBeenLastCalledWith({});
  });
});

describe('VariablesService.descripciones', () => {
  it('envuelve lo que devuelve el repositorio en { descripciones }', async () => {
    const descripcionesRestricciones = vi.fn().mockResolvedValue({ A: 'Una' });
    const s = new VariablesService({ descripcionesRestricciones } as unknown as VariablesRepository);
    expect(await s.descripciones()).toEqual({ descripciones: { A: 'Una' } });
    expect(descripcionesRestricciones).toHaveBeenCalledTimes(1);
  });
});
