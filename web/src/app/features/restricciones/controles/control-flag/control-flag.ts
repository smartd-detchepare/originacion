import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { UiSiNo } from '../../../../shared/ui/si-no/ui-si-no';
import type { DataFlag } from '../tipos';

/** Control `flag`: "Excluir cuando el valor es" Sí o No. */
@Component({
  selector: 'app-control-flag',
  imports: [UiSiNo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-flag.html',
  styleUrl: './control-flag.scss',
})
export class ControlFlag {
  readonly data = model.required<DataFlag>();
  readonly deshabilitado = input(false);

  protected cambiar(value: boolean): void {
    this.data.set({ ...this.data(), value });
  }
}
