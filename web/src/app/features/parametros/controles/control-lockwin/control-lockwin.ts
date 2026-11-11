import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { hh, lockStateText, lockText, type VentanaBloqueo } from '@originacion/contracts';
import { UiSelect, type OpcionSelect } from '../../../../shared/ui/select/ui-select';
import type { DataLockwin } from '../tipos';

const HORAS: readonly OpcionSelect<number>[] = Array.from({ length: 24 }, (_, h) => ({ valor: h, etiqueta: hh(h) }));

/**
 * Control `lockwin` (`p_bloqueo`): hora de inicio y fin del bloqueo de edición, el texto de la ventana y el estado
 * "Ahora: …". El estado se calcula con el horario guardado (`vigente`), que es el que aplica la API; el texto de la
 * ventana refleja lo que se está editando.
 */
@Component({
  selector: 'app-control-lockwin',
  imports: [UiSelect],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-lockwin.html',
  styleUrl: './control-lockwin.scss',
  host: { class: 'block' },
})
export class ControlLockwin {
  readonly data = model.required<DataLockwin>();
  /** Instante actual (ms); lo entrega el reloj del cliente. */
  readonly ahora = input.required<number>();
  /** Horario guardado; si no se indica se usa el que se edita. */
  readonly vigente = input<readonly [number, number] | null>(null);
  readonly deshabilitado = input(false);

  protected readonly horas = HORAS;
  protected readonly desde = computed(() => this.data().value[0]);
  protected readonly hasta = computed(() => this.data().value[1]);
  protected readonly texto = computed(() => lockText(this.data().value));
  protected readonly estado = computed(() => {
    const ventana: VentanaBloqueo = this.vigente() ?? this.data().value;
    return lockStateText(ventana, this.ahora());
  });

  protected cambiarDesde(hora: number): void {
    this.data.set({ ...this.data(), value: [hora, this.hasta()] });
  }

  protected cambiarHasta(hora: number): void {
    this.data.set({ ...this.data(), value: [this.desde(), hora] });
  }
}
