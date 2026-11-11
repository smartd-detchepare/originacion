import { TestBed } from '@angular/core/testing';
import type { OtroConectado } from '../../../state/presencia.service';
import { PresenciaAvatares } from './presencia-avatares';

const LUIS: OtroConectado = { correo: 'luis.perez@demo.local', nombre: 'Luis Pérez' };
const CARLA: OtroConectado = { correo: 'carla.munoz@demo.local', nombre: 'Carla Muñoz' };

describe('PresenciaAvatares', () => {
  function crear(usuarios: readonly OtroConectado[]) {
    const fixture = TestBed.createComponent(PresenciaAvatares);
    fixture.componentRef.setInput('usuarios', usuarios);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('sin otros conectados no pinta nada', () => {
    const { el } = crear([]);
    expect(el.querySelector('.presencia')).toBeNull();
    expect(el.querySelectorAll('ui-avatar').length).toBe(0);
  });

  it('pinta un avatar con iniciales por cada conectado', () => {
    const { el } = crear([LUIS, CARLA]);
    const items = el.querySelectorAll('.presencia-item');
    expect(items.length).toBe(2);
    expect(items[0]?.querySelector('.avatar')?.textContent?.trim()).toBe('LP');
    expect(items[1]?.querySelector('.avatar')?.textContent?.trim()).toBe('CM');
  });

  it('muestra el nombre al pasar el cursor, con el tooltip del prototipo', () => {
    const { el } = crear([LUIS]);
    const item = el.querySelector('.presencia-item') as HTMLElement;
    expect(item.getAttribute('data-tip')).toBe('Luis Pérez · conectado ahora');
    expect(item.getAttribute('aria-label')).toBe('Luis Pérez · conectado ahora');
    expect(item.getAttribute('tabindex')).toBe('0');
  });

  it('resume a quién hay conectado en el contenedor', () => {
    const { el } = crear([LUIS, CARLA]);
    expect(el.querySelector('.presencia')?.getAttribute('aria-label')).toBe(
      'Conectados ahora: Luis Pérez, Carla Muñoz',
    );
  });

  it('actualiza los avatares cuando cambia la lista', () => {
    const { fixture, el } = crear([LUIS]);
    fixture.componentRef.setInput('usuarios', [CARLA]);
    fixture.detectChanges();
    expect(el.querySelectorAll('.presencia-item').length).toBe(1);
    expect(el.querySelector('.presencia-item')?.getAttribute('data-tip')).toBe('Carla Muñoz · conectado ahora');
  });
});
