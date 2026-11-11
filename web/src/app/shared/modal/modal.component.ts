import { NgComponentOutlet } from '@angular/common';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal, ViewEncapsulation } from '@angular/core';
import { OpcionesModal, ResultadoModal } from './modal.tipos';

/** Contenido del modal. Lo abre `ModalService`; no se usa directamente. */
@Component({
  selector: 'ui-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgComponentOutlet],
  // Sin encapsulación: el estilo del fondo (backdrop) y de la capa de CDK vive fuera de este componente.
  encapsulation: ViewEncapsulation.None,
  templateUrl: './modal.component.html',
  styleUrl: './modal.component.scss',
})
export class ModalComponent {
  static readonly ID_TITULO = 'ui-modal-titulo';

  protected readonly datos = inject<OpcionesModal>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<ResultadoModal | undefined>>(DialogRef);
  protected readonly comentario = signal('');

  protected readonly idTitulo = ModalComponent.ID_TITULO;
  protected readonly conComentario = this.datos.comentario ?? true;
  protected readonly conCancelar = this.datos.cancelar ?? true;

  protected escribir(evento: Event): void {
    this.comentario.set((evento.target as HTMLTextAreaElement).value);
  }

  protected confirmar(): void {
    if (this.datos.alConfirmar && !this.datos.alConfirmar()) {
      return;
    }
    this.ref.close({ comentario: this.conComentario ? this.comentario() : '' });
  }

  protected cancelar(): void {
    this.ref.close(undefined);
  }
}
