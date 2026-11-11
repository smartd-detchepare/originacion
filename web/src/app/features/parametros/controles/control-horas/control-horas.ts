import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { ControlRange } from '../../../restricciones/controles/control-range/control-range';
import type { DataRange, DefinicionRange } from '../../../restricciones/controles/tipos';

/** Control `range` de un parámetro (`p_ventana`): rango de horas "Bloqueado entre" (sin switch, el valor es `{value}`). */
@Component({
  selector: 'app-control-horas',
  imports: [ControlRange],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-horas.html',
  styleUrl: './control-horas.scss',
})
export class ControlHoras {
  readonly definicion = input.required<DefinicionRange>();
  readonly data = model.required<DataRange>();
  readonly deshabilitado = input(false);
}
