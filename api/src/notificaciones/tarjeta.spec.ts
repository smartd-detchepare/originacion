import { describe, expect, it } from 'vitest';
import {
  construirTarjeta,
  fechaHoraChile,
  MAX_CAMBIOS_EN_TARJETA,
  textoSeguro,
  type CambioItem,
  type DatosLote,
} from './tarjeta.js';

const RUT_COMPLETO = /\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]/;

const cambioSlider = (nombre = 'Renta mínima', antes = 1000000, despues = 1500000): CambioItem => ({
  clase: 'item',
  seccion: 'restricciones',
  accion: 'editar',
  item: { tipo: 'slider', nombre, definicion: { fmt: 'clp', label: 'Mínimo' } },
  entidadId: 'r_renta_min',
  antes: { on: true, value: antes },
  despues: { on: true, value: despues },
});

const lote = (extra: Partial<DatosLote> = {}): DatosLote => ({
  loteId: 'lote-1',
  autor: { nombre: 'Ana Rojas', correo: 'ana.rojas@demo.local', rol: 'Editor' },
  comentario: 'Ajuste trimestral',
  en: new Date('2026-11-11T17:32:00Z'), // 14:32 en Santiago (UTC-3)
  cambios: [cambioSlider()],
  urlBase: 'http://localhost:4200/',
  ...extra,
});

const card = (l: DatosLote) => construirTarjeta(l).attachments[0].content;
/** Todos los textos de la tarjeta (sin las barras de escape de markdown) como un solo string. */
const textos = (l: DatosLote): string => JSON.stringify(card(l)).replace(/\\\\/g, '');

describe('columnas elegidas en la tarjeta', () => {
  const cambio = (tipo: 'flag' | 'window', codigos: string[], despues: CambioItem['despues']): CambioItem => ({
    clase: 'item',
    seccion: 'restricciones',
    accion: 'editar',
    item: { tipo, nombre: 'Regla X', definicion: {}, codigos },
    entidadId: 'r_x',
    antes: { on: true, value: true },
    despues,
  });

  it('una regla flag con 1 de 2 columnas dice «1 de 2 columnas»', () => {
    const t = textos(lote({ cambios: [cambio('flag', ['A_1', 'A_2'], { on: true, value: true, columnas: ['A_2'] })] }));
    expect(t).toContain('Activo, 1 de 2 columnas');
  });

  it('una ventana con 1 de 2 columnas dice «1 de 2 columnas»', () => {
    const t = textos(
      lote({ cambios: [cambio('window', ['B_1', 'B_2_6'], { on: true, meses: 6, monto: 0, columnas: ['B_1'] })] }),
    );
    expect(t).toContain('1 de 2 columnas');
  });
});

describe('construirTarjeta', () => {
  it('es un mensaje de Teams con una Adaptive Card', () => {
    const m = construirTarjeta(lote());
    expect(m.type).toBe('message');
    expect(m.attachments[0].contentType).toBe('application/vnd.microsoft.card.adaptive');
    expect(m.attachments[0].content).toMatchObject({ type: 'AdaptiveCard', version: '1.4' });
  });

  it('incluye autor, rol, cambio antes → después, comentario, hora de Chile y enlace', () => {
    const t = textos(lote());
    expect(t).toContain('Ana Rojas (ana.rojas@demo.local)');
    expect(t).toContain('"Editor"');
    expect(t).toContain('Renta mínima');
    expect(t).toContain('Mínimo: $1.000.000 → Mínimo: $1.500.000');
    expect(t).toContain('Ajuste trimestral');
    expect(t).toContain('11-11-2026 14:32 (hora de Chile)');
    expect(card(lote()).actions).toEqual([
      { type: 'Action.OpenUrl', title: 'Abrir en el mantenedor', url: 'http://localhost:4200/restricciones' },
    ]);
  });

  it('usa la hora de Santiago en invierno (UTC-4) y el enlace de la sección del primer cambio', () => {
    expect(fechaHoraChile(new Date('2026-07-01T16:05:00Z'))).toBe('01-07-2026 12:05');
    const c: CambioItem = { ...cambioSlider(), seccion: 'parametros' };
    expect(card(lote({ cambios: [c] })).actions[0]).toMatchObject({ url: 'http://localhost:4200/parametros' });
  });

  it('muestra Inactivo al desactivar y detalla un ítem borrado sin valores', () => {
    const off: CambioItem = { ...cambioSlider(), accion: 'desactivar', despues: { on: false, value: 1000000 } };
    expect(textos(lote({ cambios: [off] }))).toContain('Desactivó');
    expect(textos(lote({ cambios: [off] }))).toContain('→ Inactivo');
    const huerfano: CambioItem = { ...cambioSlider(), item: null };
    const t = textos(lote({ cambios: [huerfano] }));
    expect(t).toContain('r_renta_min');
    expect(t).toContain('— → —');
  });

  it('resume los cambios que exceden el máximo', () => {
    const muchos = Array.from({ length: MAX_CAMBIOS_EN_TARJETA + 5 }, (_, i) => cambioSlider(`Ítem ${i}`));
    const t = textos(lote({ cambios: muchos }));
    expect(t).toContain(`${MAX_CAMBIOS_EN_TARJETA + 5} cambios`);
    expect(t).toContain('… y 5 más');
    expect(t).not.toContain(`Ítem ${MAX_CAMBIOS_EN_TARJETA}`);
  });

  it('omite el comentario vacío', () => {
    expect(textos(lote({ comentario: null }))).not.toContain('Comentario');
    expect(textos(lote({ comentario: '   ' }))).not.toContain('Comentario');
  });

  describe('RUT', () => {
    it('una excepción por RUT sale con el RUT enmascarado y nunca completo', () => {
      for (const rut of ['12345678-5', '12.345.678-5', '123456785']) {
        const l = lote({
          comentario: null,
          cambios: [
            {
              clase: 'excepcion',
              accion: 'crear',
              rut,
              antes: null,
              despues: { tipo: 'SIEMPRE', vigenteHasta: '2026-12-31' },
            },
          ],
        });
        const t = textos(l);
        expect(t).toContain('RUT 12.***.***-5');
        expect(t).toContain('— → Siempre a Experian, hasta el 31-12-2026');
        expect(t).not.toContain('345');
        expect(t).not.toMatch(RUT_COMPLETO);
      }
    });

    it('enmascara el RUT que el usuario escribió en el comentario, el nombre o el correo', () => {
      const l = lote({
        comentario: 'Cliente 12.345.678-5 y también 7654321-0, pedido por 98765432-1 (rut 111111111)',
        autor: { nombre: 'Ana 12.345.678-5', correo: '12345678-5@demo.local', rol: 'Editor' },
        cambios: [cambioSlider('Filtro 12.345.678-5')],
      });
      const t = textos(l);
      expect(t).not.toMatch(RUT_COMPLETO);
      expect(t).not.toContain('345.678');
      expect(t).toContain('12.***.***-5');
      expect(t).toContain('7.***.***-0');
    });
  });

  describe('texto del comentario', () => {
    it('escapa el markdown y los enlaces', () => {
      const s = textoSeguro('**negrita** [clic](http://malo.cl) _x_ `código` <b>html</b>');
      expect(s).toBe('\\*\\*negrita\\*\\* \\[clic\\]\\(http:​//malo.cl\\) \\_x\\_ \\`código\\` \\<b\\>html\\</b\\>');
      expect(textoSeguro('- punto\n1. uno')).toBe('\\- punto\n\\1. uno');
    });

    it('enmascara antes de recortar: un RUT en el borde no sale partido', () => {
      for (const borde of [488, 489, 490, 491, 495, 499]) {
        const s = textoSeguro('a'.repeat(borde) + ' 12.345.678-5 fin');
        expect(s).not.toMatch(/\d\.\d{3}|\d{3}\.|345|678/);
        expect(s.length).toBeLessThanOrEqual(520);
      }
      expect(textoSeguro('a'.repeat(490) + ' 12.345.678-5')).toContain('12.\\*\\*\\*');
    });

    it('quita caracteres de control y de dirección, y acota el largo', () => {
      expect(textoSeguro('a\u0000b‮c​d')).toBe('abcd');
      expect(textoSeguro('x'.repeat(600)).length).toBe(500);
    });

    it('el comentario viaja dentro de un TextBlock y no puede cerrar la estructura JSON', () => {
      const raro = '"}],"actions":[{"type":"Action.OpenUrl","url":"http://malo.cl"}]';
      const c = card(lote({ comentario: raro }));
      expect(c.actions).toHaveLength(1);
      expect(JSON.parse(JSON.stringify(c))).toEqual(c);
    });
  });
});
