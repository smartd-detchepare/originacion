import { TestBed } from '@angular/core/testing';
import { CategoriaFiltro, EstadoFiltro, UiFiltro } from './ui-filtro';

const CATEGORIAS: readonly CategoriaFiltro[] = [
  { clave: 'a', etiqueta: 'Antecedentes', activas: 2, total: 3 },
  { clave: 'b', etiqueta: 'Buro', activas: 1, total: 4 },
  { clave: 'c', etiqueta: 'Crédito', activas: 0, total: 2 },
];

describe('UiFiltro', () => {
  async function crear() {
    const fixture = TestBed.createComponent(UiFiltro);
    fixture.componentRef.setInput('categorias', CATEGORIAS);
    fixture.componentRef.setInput('conteoActivas', 3);
    fixture.componentRef.setInput('conteoInactivas', 6);
    fixture.componentRef.setInput('mostrando', 9);
    fixture.componentRef.setInput('total', 9);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const c = fixture.componentInstance;
    const eventos = {
      busqueda: [] as string[],
      seleccion: [] as (readonly string[] | null)[],
      estado: [] as EstadoFiltro[],
    };
    c.busqueda.subscribe((v) => eventos.busqueda.push(v));
    c.seleccion.subscribe((v) => eventos.seleccion.push(v));
    c.estado.subscribe((v) => eventos.estado.push(v));
    const boton = (texto: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === texto) as HTMLButtonElement;
    return { fixture, el, eventos, boton };
  }

  it('emite la búsqueda al escribir', async () => {
    const { el, eventos } = await crear();
    const input = el.querySelector('.search input') as HTMLInputElement;
    input.value = 'CAST_CMF';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(eventos.busqueda).toEqual(['CAST_CMF']);
  });

  it('emite el estado al elegir Activas', async () => {
    const { boton, eventos } = await crear();
    boton('Activas3').click();
    expect(eventos.estado).toEqual(['on']);
  });

  it('abre el desplegable, emite la selección de categorías y muestra los filtros aplicados', async () => {
    const { fixture, el, eventos, boton } = await crear();
    boton('Categoría').click();
    await fixture.whenStable();
    expect(boton('Categoría').getAttribute('aria-expanded')).toBe('true');

    const checks = Array.from(el.querySelectorAll<HTMLInputElement>('.fsel-opt input'));
    checks.at(1)?.click();
    expect(eventos.seleccion.at(-1)).toEqual(['a', 'c']);
    await fixture.whenStable();
    expect(el.querySelector('.fsel-count')?.textContent).toBe('2');
    expect(el.querySelectorAll('.afilter').length).toBe(2);

    boton('Ninguna').click();
    expect(eventos.seleccion.at(-1)).toEqual([]);
    boton('Todas').click();
    expect(eventos.seleccion.at(-1)).toBeNull();
  });

  it('"Solo esta" deja una única categoría', async () => {
    const { fixture, eventos, boton } = await crear();
    boton('Categoría').click();
    await fixture.whenStable();
    boton('Solo esta').click();
    expect(eventos.seleccion.at(-1)).toEqual(['a']);
  });

  it('el botón "Solo esta" no queda dentro de un label (HTML válido)', async () => {
    const { fixture, el, boton } = await crear();
    boton('Categoría').click();
    await fixture.whenStable();
    expect(el.querySelectorAll('.fsel-opt').length).toBe(3);
    expect(el.querySelector('label button')).toBeNull();
    expect(el.querySelector('.fsel-opt > .fsel-only')).not.toBeNull();
  });

  it('quitar un filtro aplicado y limpiar todo emiten los valores iniciales', async () => {
    const { fixture, el, eventos } = await crear();
    fixture.componentInstance.estado.set('off');
    fixture.componentInstance.busqueda.set('x');
    await fixture.whenStable();
    expect(el.querySelectorAll('.afilter').length).toBe(2);
    (el.querySelector('[aria-label="Quitar filtro de estado"]') as HTMLButtonElement).click();
    expect(eventos.estado.at(-1)).toBe('all');
    (el.querySelector('.clear') as HTMLButtonElement | null)?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.busqueda()).toBe('');
  });

  it('Esc cierra el desplegable', async () => {
    const { fixture, boton } = await crear();
    boton('Categoría').click();
    await fixture.whenStable();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(boton('Categoría').getAttribute('aria-expanded')).toBe('false');
  });
});
