import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/**
 * Aviso de que otro analista guardó un ítem que el usuario está editando (`remoteHTML` y `.warn-ico` del prototipo),
 * con el botón para quedarse con la versión del otro. `nota` va en las tarjetas; `chip` en la fila de novedades.
 */
@Component({
  selector: 'ui-aviso-remoto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-aviso-remoto.html',
  styleUrl: './ui-aviso-remoto.scss',
  host: { '[class.chip]': "variante() === 'chip'" },
})
export class UiAvisoRemoto {
  readonly variante = input<'nota' | 'chip'>('nota');
  readonly porNombre = input.required<string>();
  readonly version = input.required<number>();
  /** Valor que guardó el otro analista, en texto. */
  readonly texto = input.required<string>();
  readonly deshabilitado = input(false);
  /** El usuario pidió quedarse con la versión del otro analista. */
  readonly usar = output<void>();

  protected resumen(): string {
    return `${this.porNombre()} guardó v${this.version()}: ${this.texto()}`;
  }
}
