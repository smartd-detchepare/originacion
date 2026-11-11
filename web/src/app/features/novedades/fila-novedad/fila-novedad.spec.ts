import { TestBed } from '@angular/core/testing';
import type { DataItem, ItemConfig } from '@originacion/contracts';
import { textoVisible } from '../../../shared/texto-prueba';
import { N_BANCO_CUOTAS, N_BANCO_LIMITE, N_CMF_CONSUMO, N_RENTA_FALTA } from '../novedades.testing';
import { FilaNovedad } from './fila-novedad';

describe('FilaNovedad', () => {
  async function crear(item: ItemConfig, data: DataItem = item.data, deshabilitado = false) {
    const fixture = TestBed.createComponent(FilaNovedad);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('data', data);
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const emitidos: DataItem[] = [];
    fixture.componentInstance.cambio.subscribe((d) => emitidos.push(d));
    return { fixture, el, emitidos };
  }
  const montoMiles = (el: HTMLElement) =>
    el.querySelector<HTMLInputElement>('input[type="number"]:not(.meses)') as HTMLInputElement;
  const meses = (el: HTMLElement) => el.querySelector<HTMLInputElement>('input.meses') as HTMLInputElement;
  function escribir(campo: HTMLInputElement, valor: string, evento: 'input' | 'change') {
    campo.value = valor;
    campo.dispatchEvent(new Event(evento, { bubbles: true }));
  }

  it('rango: muestra variable, uso y el umbral en M$ y meses', async () => {
    const { el } = await crear(N_BANCO_CUOTAS);
    const celdas = Array.from(el.querySelectorAll('td'));
    expect(celdas.length).toBe(4);
    expect(textoVisible(el.querySelector('.code'))).toBe('BCO_DEU_CON_CUO');
    expect(textoVisible(celdas[2])).toBe('Recálculo Oferta');
    expect(montoMiles(el).value).toBe('500');
    expect(meses(el).value).toBe('1');
    expect(celdas[3]?.textContent?.replace(/\s+/g, ' ')).toContain('Δ > M$ · cada ≥');
    expect(el.querySelector('.tag')).toBeNull();
  });

  it('literal: "Cualquier cambio vs. ayer" y sin campos numéricos', async () => {
    const { el } = await crear(N_BANCO_LIMITE);
    expect(textoVisible(el.querySelectorAll('td')[3])).toBe('Cualquier cambio vs. ayer');
    expect(el.querySelector('input[type="number"]')).toBeNull();
  });

  it('información técnica del prototipo', async () => {
    const { el } = await crear(N_BANCO_CUOTAS);
    const filas = Array.from(el.querySelectorAll('.info-pop dl > div')).map((f) => [
      f.querySelector('dt')?.textContent?.trim(),
      textoVisible(f.querySelector('dd')),
    ]);
    expect(filas).toEqual([
      ['Campo en base de datos', 'BCO_DEU_CON_CUO'],
      ['Diccionario', 'BANCO · Deuda en el banco'],
      ['Tipo de validación', 'Rango: el cambio debe superar un umbral'],
      ['Última modificación', 'v3 · Ana Rojas · 10-07 10:00'],
    ]);
    const { el: elLiteral } = await crear(N_BANCO_LIMITE);
    expect(textoVisible(elLiteral.querySelectorAll('.info-pop dl > div')[2])).toBe(
      'Tipo de validación Literal: cualquier cambio vs. la última ejecución',
    );
  });

  it('etiquetas "No existe" e "Inactiva en 1.0"', async () => {
    const { el: falta } = await crear(N_RENTA_FALTA);
    expect(textoVisible(falta.querySelector('.tag'))).toBe('No existe');
    expect(falta.querySelector('[title]')?.getAttribute('title')).toBe(
      'No existe actualmente en el diccionario de renta',
    );
    const { el: inactiva } = await crear(N_CMF_CONSUMO);
    expect(textoVisible(inactiva.querySelector('.tag'))).toBe('Inactiva en 1.0');
  });

  it('el switch emite el ítem con el nuevo estado y la fila apagada se atenúa', async () => {
    const { fixture, el, emitidos } = await crear(N_BANCO_CUOTAS);
    expect(fixture.nativeElement.classList.contains('off')).toBe(false);
    (el.querySelector('input[role="switch"]') as HTMLInputElement).click();
    expect(emitidos).toEqual([{ on: false, monto: 500000, meses: 1 }]);
    const apagada = await crear(N_BANCO_CUOTAS, { on: false, monto: 500000, meses: 1 });
    expect(apagada.el.classList.contains('off')).toBe(true);
  });

  it('editar el monto convierte M$ a pesos; el ítem sucio se marca', async () => {
    const { fixture, el, emitidos } = await crear(N_BANCO_CUOTAS);
    escribir(montoMiles(el), '750', 'input');
    expect(emitidos.at(-1)).toEqual({ on: true, monto: 750000, meses: 1 });
    fixture.componentRef.setInput('sucio', true);
    await fixture.whenStable();
    expect(el.classList.contains('dirty')).toBe(true);
  });

  it('editar los meses; mientras se escribe ignora valores vacíos o decimales y al confirmar normaliza', async () => {
    const { el, emitidos } = await crear(N_BANCO_CUOTAS);
    escribir(meses(el), '', 'input');
    escribir(meses(el), '1.5', 'input');
    expect(emitidos).toEqual([]);
    escribir(meses(el), '3', 'input');
    expect(emitidos.at(-1)).toEqual({ on: true, monto: 500000, meses: 3 });
    escribir(meses(el), '0', 'change');
    expect(emitidos.at(-1)).toEqual({ on: true, monto: 500000, meses: 1 });
    expect(meses(el).value).toBe('1');
    escribir(montoMiles(el), '-5', 'change');
    expect(emitidos.at(-1)).toEqual({ on: true, monto: 0, meses: 1 });
    expect(montoMiles(el).value).toBe('0');
  });

  it('deshabilitada: switch y campos no se pueden editar', async () => {
    const { el } = await crear(N_BANCO_CUOTAS, N_BANCO_CUOTAS.data, true);
    const controles = Array.from(el.querySelectorAll<HTMLInputElement>('input'));
    expect(controles.length).toBe(3);
    expect(controles.every((c) => c.disabled)).toBe(true);
  });

  it('con un cambio remoto marca la fila en conflicto, muestra "⚠ nombre" y "Usar la suya" emite', async () => {
    const { fixture, el } = await crear(N_BANCO_CUOTAS);
    const fila = el as HTMLElement;
    expect(fila.classList.contains('conflict')).toBe(false);
    expect(el.querySelector('ui-aviso-remoto')).toBeNull();
    fixture.componentRef.setInput('remoto', { porNombre: 'Luis Pérez', version: 4, texto: 'Inactivo' });
    await fixture.whenStable();
    expect(fila.classList.contains('conflict')).toBe(true);
    expect(el.querySelector('.warn-ico')?.textContent?.trim()).toBe('⚠ Luis Pérez');
    expect(el.querySelector('.warn-ico')?.getAttribute('title')).toBe('Luis Pérez guardó v4: Inactivo');
    const usados: number[] = [];
    fixture.componentInstance.usarRemoto.subscribe(() => usados.push(1));
    el.querySelector<HTMLButtonElement>('ui-aviso-remoto button')?.click();
    expect(usados).toHaveLength(1);
  });
});
