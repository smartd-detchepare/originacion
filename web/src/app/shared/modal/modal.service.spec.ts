import { Dialog } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModalService } from './modal.service';

@Component({
  selector: 'app-contenido-prueba',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span class="extra">Contenido propio</span>',
})
class ContenidoPrueba {}

@Component({
  selector: 'app-contenido-con-entrada',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<span class="extra">{{ saludo() }}</span>',
})
class ContenidoConEntrada {
  readonly saludo = input('');
}

describe('ModalService', () => {
  let servicio: ModalService;

  const raiz = () => document.querySelector('ui-modal') as HTMLElement | null;
  const boton = (texto: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>('ui-modal button')).find(
      (b) => b.textContent?.trim() === texto,
    );
  async function dibujar() {
    TestBed.tick();
    await Promise.resolve();
    TestBed.tick();
  }

  beforeEach(() => {
    servicio = TestBed.inject(ModalService);
  });

  afterEach(() => {
    TestBed.inject(Dialog).closeAll();
  });

  it('resuelve con el comentario al confirmar', async () => {
    const resultado = servicio.abrir({ titulo: 'Guardar cambios', texto: 'Se guardarán <b>3</b> cambios.' });
    await dibujar();
    expect(raiz()?.querySelector('h3')?.textContent).toBe('Guardar cambios');
    expect(raiz()?.querySelector('p b')?.textContent).toBe('3');
    const area = raiz()?.querySelector('textarea') as HTMLTextAreaElement;
    area.value = 'ajuste mensual';
    area.dispatchEvent(new Event('input', { bubbles: true }));
    boton('Confirmar')?.click();
    expect(await resultado).toEqual({ comentario: 'ajuste mensual' });
    await dibujar();
    expect(raiz()).toBeNull();
  });

  it('resuelve con comentario vacío si no se escribe nada', async () => {
    const resultado = servicio.abrir({ titulo: 'Confirmar' });
    await dibujar();
    boton('Confirmar')?.click();
    expect(await resultado).toEqual({ comentario: '' });
  });

  it('resuelve con null al cancelar', async () => {
    const resultado = servicio.abrir({ titulo: 'Descartar' });
    await dibujar();
    boton('Cancelar')?.click();
    expect(await resultado).toBeNull();
  });

  it('resuelve con null al cerrar con Esc', async () => {
    const resultado = servicio.abrir({ titulo: 'Descartar' });
    await dibujar();
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }),
    );
    expect(await resultado).toBeNull();
  });

  it('oculta el comentario y el botón Cancelar, y usa la etiqueta indicada', async () => {
    const resultado = servicio.abrir({
      titulo: 'Edición bloqueada',
      comentario: false,
      cancelar: false,
      okEtiqueta: 'Entendido',
    });
    await dibujar();
    expect(raiz()?.querySelector('textarea')).toBeNull();
    expect(boton('Cancelar')).toBeUndefined();
    boton('Entendido')?.click();
    expect(await resultado).toEqual({ comentario: '' });
  });

  it('usa el botón de peligro y expone el diálogo como modal accesible', async () => {
    const resultado = servicio.abrir({ titulo: 'Eliminar', peligro: true, okEtiqueta: 'Eliminar' });
    await dibujar();
    expect(boton('Eliminar')?.classList.contains('danger')).toBe(true);
    const dialogo = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialogo.getAttribute('aria-modal')).toBe('true');
    expect(dialogo.getAttribute('aria-labelledby')).toBe('ui-modal-titulo');
    boton('Cancelar')?.click();
    await resultado;
  });

  it('muestra el componente de contenido bajo el texto', async () => {
    const resultado = servicio.abrir({
      titulo: 'Reglas aplicadas',
      texto: 'Texto',
      contenido: ContenidoPrueba,
      comentario: false,
      cancelar: false,
      okEtiqueta: 'Cerrar',
    });
    await dibujar();
    expect(raiz()?.querySelector('.extra')?.textContent).toBe('Contenido propio');
    boton('Cerrar')?.click();
    await resultado;
  });

  it('pasa las entradas al componente de contenido', async () => {
    const resultado = servicio.abrir({
      titulo: 'Con entradas',
      contenido: ContenidoConEntrada,
      entradas: { saludo: 'Hola' },
      comentario: false,
      cancelar: false,
    });
    await dibujar();
    expect(raiz()?.querySelector('.extra')?.textContent).toBe('Hola');
    boton('Confirmar')?.click();
    await resultado;
  });

  it('con `alConfirmar` que devuelve false el modal sigue abierto; al devolver true se cierra', async () => {
    let valido = false;
    const resultado = servicio.abrir({
      titulo: 'Con validación',
      comentario: false,
      alConfirmar: () => valido,
    });
    await dibujar();
    boton('Confirmar')?.click();
    await dibujar();
    expect(raiz()).not.toBeNull();
    valido = true;
    boton('Confirmar')?.click();
    expect(await resultado).toEqual({ comentario: '' });
    await dibujar();
    expect(raiz()).toBeNull();
  });

  it('con `pie` muestra el texto a la izquierda de los botones y se actualiza con la señal', async () => {
    const pie = signal('3 de 4');
    const resultado = servicio.abrir({ titulo: 'Con pie', comentario: false, pie });
    await dibujar();
    expect(raiz()?.querySelector('.modal-pie')?.textContent).toBe('3 de 4');
    pie.set('2 de 4');
    await dibujar();
    expect(raiz()?.querySelector('.modal-pie')?.textContent).toBe('2 de 4');
    boton('Confirmar')?.click();
    await resultado;
  });

  it('sin `pie` no muestra el texto de pie', async () => {
    const resultado = servicio.abrir({ titulo: 'Sin pie', comentario: false });
    await dibujar();
    expect(raiz()?.querySelector('.modal-pie')).toBeNull();
    boton('Confirmar')?.click();
    await resultado;
  });
});
