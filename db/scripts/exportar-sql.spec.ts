import { describe, expect, it } from 'vitest';
import { separarUsuarios, type Tabla } from './exportar-sql.ts';

const tabla: Tabla = {
  schema: 'mantenedor_config',
  nombre: 'usuario',
  padre: null,
  columnas: [
    { nombre: 'id', tipo: 'STRING(36)' },
    { nombre: 'correo', tipo: 'STRING(254)' },
    { nombre: 'rol', tipo: 'STRING(10)' },
  ],
  clave: ['id'],
};

describe('separarUsuarios', () => {
  it('manda los @demo.local a demo y deja los demás en principales, sin perder filas', () => {
    const filas = [
      ['1', 'detchepare@bice.cl', 'Admin'],
      ['2', 'luis.perez@demo.local', 'Admin'],
      ['3', 'andres.peralta@bice.cl', 'Editor'],
      ['4', 'carla.munoz@demo.local', 'Lector'],
    ];
    const { principales, demo } = separarUsuarios(tabla, filas);
    expect(principales.map((f) => f[1])).toEqual(['detchepare@bice.cl', 'andres.peralta@bice.cl']);
    expect(demo.map((f) => f[1])).toEqual(['luis.perez@demo.local', 'carla.munoz@demo.local']);
    expect(principales.length + demo.length).toBe(filas.length);
  });

  it('con solo usuarios iniciales no hay demo', () => {
    expect(separarUsuarios(tabla, [['1', 'a@bice.cl', 'Admin']]).demo).toEqual([]);
  });

  it('falla si la tabla no tiene columna correo', () => {
    expect(() => separarUsuarios({ ...tabla, columnas: [{ nombre: 'id', tipo: 'STRING(36)' }] }, [])).toThrow();
  });
});
