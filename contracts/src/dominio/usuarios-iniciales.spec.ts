import { describe, expect, it } from 'vitest';
import { USUARIOS_DEMO } from './usuarios-demo.js';
import { USUARIOS_INICIALES } from './usuarios-iniciales.js';

describe('USUARIOS_INICIALES', () => {
  const todos = [...USUARIOS_INICIALES, ...USUARIOS_DEMO];

  it('tiene los correos en minúscula', () => {
    for (const u of todos) expect(u.correo).toBe(u.correo.toLowerCase());
  });

  it('no repite correos entre iniciales y demo', () => {
    expect(new Set(todos.map((u) => u.correo)).size).toBe(todos.length);
  });

  it('tiene al menos un Admin y ningún @demo.local', () => {
    expect(USUARIOS_INICIALES.some((u) => u.rol === 'Admin')).toBe(true);
    expect(USUARIOS_INICIALES.some((u) => u.correo.endsWith('@demo.local'))).toBe(false);
  });
});
