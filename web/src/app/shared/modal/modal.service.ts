import { Dialog } from '@angular/cdk/dialog';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ModalComponent } from './modal.component';
import { OpcionesModal, ResultadoModal } from './modal.tipos';

/**
 * Modales de confirmación (`modal()` del prototipo) sobre CDK Dialog: Esc cierra, el foco queda atrapado y se
 * devuelve al elemento que abrió el modal.
 */
@Injectable({ providedIn: 'root' })
export class ModalService {
  private readonly dialog = inject(Dialog);

  /**
   * Abre el modal y resuelve con `{ comentario }` al confirmar (texto vacío si no hay campo de comentario o no se
   * escribió nada) o con `null` al cancelar, cerrar con Esc o hacer clic fuera.
   */
  async abrir(opciones: OpcionesModal): Promise<ResultadoModal | null> {
    const ref = this.dialog.open<ResultadoModal | undefined, OpcionesModal, ModalComponent>(ModalComponent, {
      data: opciones,
      role: 'dialog',
      ariaModal: true,
      ariaLabelledBy: ModalComponent.ID_TITULO,
      backdropClass: 'ui-modal-backdrop',
      width: opciones.ancho ? 'min(860px, 94vw)' : 'min(580px, 94vw)',
      maxWidth: '94vw',
      autoFocus: 'first-tabbable',
      restoreFocus: true,
    });
    const resultado = await firstValueFrom(ref.closed, { defaultValue: undefined });
    return resultado ?? null;
  }
}
