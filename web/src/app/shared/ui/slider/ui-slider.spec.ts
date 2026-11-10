import { TestBed } from '@angular/core/testing';
import { UiSlider } from './ui-slider';

describe('UiSlider', () => {
  async function crear(dir: 'left' | 'right', valor: number) {
    const fixture = TestBed.createComponent(UiSlider);
    fixture.componentRef.setInput('min', 0);
    fixture.componentRef.setInput('max', 200);
    fixture.componentRef.setInput('dir', dir);
    fixture.componentRef.setInput('valor', valor);
    await fixture.whenStable();
    return fixture;
  }

  it('rellena desde la izquierda con dir=left', async () => {
    const fill = (await crear('left', 50)).nativeElement.querySelector('.fill') as HTMLElement;
    expect(fill.style.left).toBe('0%');
    expect(fill.style.width).toBe('25%');
  });

  it('rellena hacia la derecha con dir=right', async () => {
    const fill = (await crear('right', 50)).nativeElement.querySelector('.fill') as HTMLElement;
    expect(fill.style.left).toBe('25%');
    expect(fill.style.width).toBe('75%');
  });

  it('actualiza el modelo al mover el control', async () => {
    const fixture = await crear('left', 50);
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.value = '120';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(fixture.componentInstance.valor()).toBe(120);
  });
});
