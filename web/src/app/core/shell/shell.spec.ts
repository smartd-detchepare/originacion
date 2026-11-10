import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { Features } from './features';
import { VIEWS, VistaId } from './views';

const RUTAS: readonly (readonly [string, VistaId])[] = [
  ['/restricciones', 'restricciones'],
  ['/novedades', 'novedades'],
  ['/parametros', 'parametros'],
  ['/actividad', 'monitoreo'],
];

describe('ShellComponent', () => {
  let harness: RouterTestingHarness;

  const el = () => harness.routeNativeElement as HTMLElement;
  const texto = (selector: string) => el().querySelector(selector)?.textContent?.trim();

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    harness = await RouterTestingHarness.create();
  });

  it('redirige la raíz a /restricciones', async () => {
    await harness.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/restricciones');
  });

  it.each(RUTAS)('muestra título, migas y descripción de %s según VIEWS', async (url, id) => {
    await harness.navigateByUrl(url);
    harness.detectChanges();
    expect(texto('h1')).toBe(VIEWS[id].title);
    expect(texto('.crumbs')).toBe(VIEWS[id].crumb);
    expect(texto('.view-desc')).toBe(VIEWS[id].desc);
  });

  it('cambia el título al navegar entre rutas', async () => {
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(texto('h1')).toBe('Restricciones');
    await harness.navigateByUrl('/novedades');
    harness.detectChanges();
    expect(texto('h1')).toBe('Validación de novedades');
    await harness.navigateByUrl('/parametros');
    harness.detectChanges();
    expect(texto('h1')).toBe('Parámetros del proceso');
  });

  it('marca con aria-current solo el enlace de la ruta activa', async () => {
    await harness.navigateByUrl('/novedades');
    harness.detectChanges();
    const activos = Array.from(el().querySelectorAll('.nav a[aria-current="page"]'));
    expect(activos.map((a) => a.textContent?.trim())).toEqual(['Novedades']);
  });

  it('muestra los textos del menú del prototipo, sin Excepciones mientras el flag esté apagado', async () => {
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    const items = Array.from(el().querySelectorAll('.nav > *')).map((n) => n.textContent?.trim());
    expect(items).toEqual([
      'Gestión',
      'Restricciones',
      'Novedades',
      'Parámetros del proceso',
      'Monitoreo',
      'Registro de actividad',
    ]);
  });

  it('muestra Excepciones por RUT cuando el flag está activo', async () => {
    TestBed.inject(Features).excepciones.set(true);
    await harness.navigateByUrl('/excepciones');
    harness.detectChanges();
    expect(texto('h1')).toBe('Excepciones por RUT');
    const items = Array.from(el().querySelectorAll('.nav a')).map((n) => n.textContent?.trim());
    expect(items).toContain('Excepciones por RUT');
  });

  it('/excepciones redirige a /restricciones si el flag está apagado', async () => {
    await harness.navigateByUrl('/excepciones');
    expect(TestBed.inject(Router).url).toBe('/restricciones');
  });

  it('no muestra puntos de cambios pendientes con valor 0', async () => {
    await harness.navigateByUrl('/restricciones');
    harness.detectChanges();
    expect(el().querySelectorAll('.dot').length).toBe(0);
  });
});
