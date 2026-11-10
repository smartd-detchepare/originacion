import { describe, expect, it } from 'vitest';
import { TokenInvalidoError } from './token-verifier.js';
import { construirUsuario, iniciales, rolMasAlto } from './usuario.js';

describe('iniciales', () => {
  it.each([
    ['Pedro Soto', 'PS'],
    ['Luis Pérez', 'LP'],
    ['María José Soto Vera', 'MV'],
    ['Cher', 'C'],
    ['  ana   rojas ', 'AR'],
    ['   ', '?'],
  ])('%s → %s', (nombre, esperado) => {
    expect(iniciales(nombre)).toBe(esperado);
  });
});

describe('rolMasAlto', () => {
  it('elige el de mayor privilegio', () => {
    expect(rolMasAlto(['Lector', 'Admin', 'Editor'])).toBe('Admin');
    expect(rolMasAlto(['Lector', 'Editor'])).toBe('Editor');
    expect(rolMasAlto([])).toBeUndefined();
  });
});

describe('construirUsuario', () => {
  it('normaliza el correo y calcula las iniciales', () => {
    expect(construirUsuario(' Pedro.Soto@Demo.Local ', 'Pedro Soto', 'Editor')).toEqual({
      correo: 'pedro.soto@demo.local',
      nombre: 'Pedro Soto',
      iniciales: 'PS',
      rol: 'Editor',
    });
  });

  it('rechaza claims que no cumplen el contrato', () => {
    expect(() => construirUsuario(undefined, 'Pedro Soto', 'Editor')).toThrow(TokenInvalidoError);
    expect(() => construirUsuario('a@b.cl', 42, 'Editor')).toThrow(TokenInvalidoError);
    expect(() => construirUsuario('a@b.cl', '', 'Editor')).toThrow(TokenInvalidoError);
  });
});
