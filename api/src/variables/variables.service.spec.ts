import { describe, expect, it, vi } from 'vitest';
import { VariablesService } from './variables.service.js';
import type { VariablesRepository } from './variables.repository.js';

describe('VariablesService.listar', () => {
  function servicio() {
    const listar = vi.fn().mockResolvedValue([]);
    const repo = { listar } as unknown as VariablesRepository;
    return { listar, servicio: new VariablesService({} as never, repo, {} as never, {} as never) };
  }

  it('pasa el texto en minúscula y el diccionario, y devuelve el total', async () => {
    const { listar, servicio: s } = servicio();
    listar.mockResolvedValueOnce([{ id: 'a' }, { id: 'b' }]);
    const res = await s.listar({ diccionario: 'CMF', q: 'MoRa' });
    expect(listar).toHaveBeenCalledWith({ diccionario: 'CMF', texto: 'mora' });
    expect(res).toEqual({ items: [{ id: 'a' }, { id: 'b' }], total: 2 });
  });

  it('sin filtros no manda ninguno', async () => {
    const { listar, servicio: s } = servicio();
    await s.listar({});
    expect(listar).toHaveBeenCalledWith({});
  });
});
