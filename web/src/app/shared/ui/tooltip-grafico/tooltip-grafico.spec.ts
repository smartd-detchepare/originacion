import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TooltipGraficoService, UiTooltipGrafico } from './tooltip-grafico';

@Component({
  imports: [UiTooltipGrafico],
  template: `<i class="a" [uiTt]="'15-07-2026\\n3 cambios'"></i><i class="b" uiTt="Otro"></i>`,
})
class Anfitrion {}

describe('Tooltip de los gráficos', () => {
  const globo = () => document.querySelector<HTMLElement>('.chart-tt');

  afterEach(() => document.querySelectorAll('.chart-tt').forEach((g) => g.remove()));

  it('al pasar el mouse muestra el globo con el texto (como texto, no HTML) y al salir lo oculta', async () => {
    const fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(globo()).toBeNull();

    el.querySelector('.a')?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(globo()?.getAttribute('role')).toBe('tooltip');
    expect(globo()?.classList.contains('show')).toBe(true);
    expect(globo()?.textContent).toBe('15-07-2026\n3 cambios');

    el.querySelector('.b')?.dispatchEvent(new MouseEvent('mouseenter'));
    expect(globo()?.textContent).toBe('Otro');
    expect(document.querySelectorAll('.chart-tt')).toHaveLength(1);

    el.querySelector('.b')?.dispatchEvent(new MouseEvent('mouseleave'));
    expect(globo()?.classList.contains('show')).toBe(false);
  });

  it('el texto no se interpreta como HTML', () => {
    const servicio = TestBed.inject(TooltipGraficoService);
    const ancla = document.createElement('div');
    document.body.appendChild(ancla);
    servicio.mostrar('<img src=x onerror=alert(1)>', ancla);
    expect(globo()?.querySelector('img')).toBeNull();
    expect(globo()?.textContent).toBe('<img src=x onerror=alert(1)>');
    ancla.remove();
  });

  it('se posiciona sobre el elemento y no se sale por la izquierda de la ventana', () => {
    const servicio = TestBed.inject(TooltipGraficoService);
    const ancla = document.createElement('div');
    ancla.style.cssText = 'position:fixed;left:0;top:100px;width:4px;height:4px';
    document.body.appendChild(ancla);
    servicio.mostrar('texto', ancla);
    expect(parseFloat(globo()?.style.left ?? '')).toBeGreaterThanOrEqual(8);
    expect(parseFloat(globo()?.style.top ?? '')).toBeLessThan(100);
    ancla.remove();
  });
});
