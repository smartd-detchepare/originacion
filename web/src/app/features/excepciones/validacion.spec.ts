import { TIPO_EXCEPCION_TXT } from '@originacion/contracts';
import { AYUDA_TIPO, partirRuts, validarAlta, validarEdicion } from './validacion';

const HOY = '2026-11-10';
const entrada = (parcial: Partial<Parameters<typeof validarAlta>[0]> = {}) => ({
  texto: '12.345.678-5',
  motivo: 'Piloto',
  hasta: '',
  hoy: HOY,
  existentes: new Map<string, 'SIEMPRE' | 'NUNCA'>(),
  ...parcial,
});
const mensaje = (r: ReturnType<typeof validarAlta>) =>
  r.ok ? null : `${r.error.antes}${r.error.resaltado}${r.error.despues}`;

describe('partirRuts', () => {
  it('separa por espacios, saltos de línea, comas y punto y coma, sin vacíos', () => {
    expect(partirRuts(' 1-9, 2-7;\n3-5  \t 4-3,, ')).toEqual(['1-9', '2-7', '3-5', '4-3']);
    expect(partirRuts('  \n ')).toEqual([]);
  });
});

describe('validarAlta (mensajes del prototipo)', () => {
  it('acepta uno o varios RUT en cualquier formato y los entrega normalizados y sin repetir', () => {
    const r = validarAlta(entrada({ texto: '12.345.678-5, 123456785\n9.876.543-3 1000005-k', hasta: '2026-12-31' }));
    expect(r).toEqual({
      ok: true,
      ruts: ['12345678-5', '9876543-3', '1000005-K'],
      motivo: 'Piloto',
      vigenteHasta: '2026-12-31',
    });
  });

  it('sin RUT: "Ingresa al menos un RUT."', () => {
    const r = validarAlta(entrada({ texto: ' , ' }));
    expect(mensaje(r)).toBe('Ingresa al menos un RUT.');
    expect(!r.ok && r.error.campo).toBe('rut');
  });

  it('rechaza dígito verificador incorrecto (módulo 11) y nombra los inválidos', () => {
    const r = validarAlta(entrada({ texto: '12345678-5 12345678-4 hola' }));
    expect(mensaje(r)).toBe('RUT no válido: 12345678-4, hola. Revisa el número y el dígito verificador.');
    expect(!r.ok && r.error.resaltado).toBe('12345678-4, hola');
  });

  it('con más de 5 inválidos muestra 5 y cuenta el resto', () => {
    const malos = Array.from({ length: 7 }, (_, i) => `malo${i}`).join(' ');
    const r = validarAlta(entrada({ texto: malos }));
    expect(mensaje(r)).toContain(' y 2 más. Revisa el número y el dígito verificador.');
  });

  it('el motivo es obligatorio y se recorta', () => {
    expect(mensaje(validarAlta(entrada({ motivo: '   ' })))).toBe(
      'Indica el motivo: queda registrado en la auditoría.',
    );
    const ok = validarAlta(entrada({ motivo: '  con espacios  ' }));
    expect(ok.ok && ok.motivo).toBe('con espacios');
  });

  it('la vigencia no puede ser anterior a hoy; hoy y vacío valen', () => {
    const malo = validarAlta(entrada({ hasta: '2026-11-09' }));
    expect(mensaje(malo)).toBe('La fecha de vigencia no puede ser anterior a hoy.');
    expect(!malo.ok && malo.error.campo).toBe('hasta');
    expect(validarAlta(entrada({ hasta: HOY })).ok).toBe(true);
    const sin = validarAlta(entrada());
    expect(sin.ok && sin.vigenteHasta).toBeNull();
  });

  it('rechaza los que ya están en la lista, con su decisión', () => {
    const existentes = new Map<string, 'SIEMPRE' | 'NUNCA'>([['12345678-5', 'NUNCA']]);
    expect(mensaje(validarAlta(entrada({ existentes })))).toBe(
      'Ya está en la lista: 12.345.678-5 (Nunca a Experian). Para cambiar sus datos, usa Editar en la lista.',
    );
    existentes.set('9876543-3', 'SIEMPRE');
    expect(mensaje(validarAlta(entrada({ texto: '12345678-5 9876543-3', existentes })))).toContain(
      'Ya están en la lista',
    );
  });

  it('el orden de las comprobaciones es el del prototipo: RUT, motivo, fecha, repetidos', () => {
    const todo = entrada({ texto: 'x', motivo: '', hasta: '2020-01-01' });
    expect(!validarAlta(todo).ok && (validarAlta(todo) as { error: { campo: string } }).error.campo).toBe('rut');
    expect(mensaje(validarAlta({ ...todo, texto: '12345678-5' }))).toContain('Indica el motivo');
    expect(mensaje(validarAlta({ ...todo, texto: '12345678-5', motivo: 'x' }))).toContain('fecha de vigencia');
  });
});

describe('validarEdicion', () => {
  it('motivo obligatorio y vigencia no anterior a hoy, salvo conservar la que tenía', () => {
    const base = { motivo: 'Nuevo', hasta: '', hoy: HOY, hastaActual: '2026-11-01' };
    expect(validarEdicion({ ...base, motivo: ' ' }).ok).toBe(false);
    expect(validarEdicion({ ...base, hasta: '2026-11-02' }).ok).toBe(false);
    expect(validarEdicion({ ...base, hasta: '2026-11-01' })).toEqual({
      ok: true,
      motivo: 'Nuevo',
      vigenteHasta: '2026-11-01',
    });
    expect(validarEdicion(base)).toEqual({ ok: true, motivo: 'Nuevo', vigenteHasta: null });
  });
});

describe('textos', () => {
  it('coinciden con el prototipo', () => {
    expect(TIPO_EXCEPCION_TXT).toEqual({ SIEMPRE: 'Siempre a Experian', NUNCA: 'Nunca a Experian' });
    expect(AYUDA_TIPO.SIEMPRE).toBe('No pasa por restricciones ni novedades.');
    expect(AYUDA_TIPO.NUNCA).toBe('No se envía aunque pase los filtros.');
  });
});
