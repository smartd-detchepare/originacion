import { TestBed } from '@angular/core/testing';
import { DURACION_TOAST_MS, ToastService } from './toast.service';
import { ToastHostComponent } from './toast-host.component';

describe('ToastService', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('encola los avisos en orden', () => {
    const servicio = TestBed.inject(ToastService);
    servicio.mostrar('Uno');
    servicio.mostrar('Dos');
    expect(servicio.toasts().map((t) => t.mensaje)).toEqual(['Uno', 'Dos']);
  });

  it('cada aviso expira a los 3,5 s', () => {
    const servicio = TestBed.inject(ToastService);
    servicio.mostrar('Uno');
    vi.advanceTimersByTime(1000);
    servicio.mostrar('Dos');
    vi.advanceTimersByTime(DURACION_TOAST_MS - 1000);
    expect(servicio.toasts().map((t) => t.mensaje)).toEqual(['Dos']);
    vi.advanceTimersByTime(1000);
    expect(servicio.toasts()).toEqual([]);
  });

  it('admite una duración propia y cierre manual', () => {
    const servicio = TestBed.inject(ToastService);
    servicio.mostrar('Corto', 500);
    servicio.mostrar('Manual');
    vi.advanceTimersByTime(500);
    expect(servicio.toasts().map((t) => t.mensaje)).toEqual(['Manual']);
    servicio.cerrar(servicio.toasts().at(0)?.id ?? -1);
    expect(servicio.toasts()).toEqual([]);
  });

  it('el host dibuja los avisos en una región role=status', () => {
    const servicio = TestBed.inject(ToastService);
    const fixture = TestBed.createComponent(ToastHostComponent);
    servicio.mostrar('Proceso reactivado');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="status"]')).not.toBeNull();
    expect(el.querySelector('.toast')?.textContent).toBe('Proceso reactivado');
    vi.advanceTimersByTime(DURACION_TOAST_MS);
    fixture.detectChanges();
    expect(el.querySelector('.toast')).toBeNull();
  });
});
