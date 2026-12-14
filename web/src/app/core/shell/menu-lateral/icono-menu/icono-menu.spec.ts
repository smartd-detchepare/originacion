import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IconoMenu } from './icono-menu';

describe('IconoMenu', () => {
  let fixture: ComponentFixture<IconoMenu>;
  const el = () => fixture.nativeElement as HTMLElement;

  function crear(colapsado: boolean) {
    fixture = TestBed.createComponent(IconoMenu);
    fixture.componentRef.setInput('colapsado', colapsado);
    fixture.detectChanges();
  }

  it('expandido: dibuja 4 barras y no marca el estado colapsado', () => {
    crear(false);
    expect(el().querySelectorAll('svg rect.barra')).toHaveLength(4);
    expect(el().classList.contains('colapsado')).toBe(false);
  });

  it('colapsado: marca el estado y trae el chevron', () => {
    crear(true);
    expect(el().classList.contains('colapsado')).toBe(true);
    expect(el().querySelector('svg path.chevron')).not.toBeNull();
  });

  it('esconde el SVG a los lectores de pantalla', () => {
    crear(false);
    expect(el().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});
