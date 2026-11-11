import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { UiTag } from '../../../../shared/ui/tag/ui-tag';
import type { DataFecha } from '../tipos';

/** Control `date` (`p_full`): fecha y etiqueta de si hoy se ejecuta FULL. */
@Component({
  selector: 'app-control-fecha',
  imports: [UiTag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-fecha.html',
  styleUrl: './control-fecha.scss',
  host: { class: 'block' },
})
export class ControlFecha {
  readonly data = model.required<DataFecha>();
  /** Hoy en `YYYY-MM-DD` (zona de negocio); la fecha es vigente si es hoy o posterior. */
  readonly hoy = input.required<string>();
  readonly deshabilitado = input(false);
  readonly etiqueta = input('Proceso full hasta');

  protected readonly vigente = computed(() => {
    const fecha = this.data().value;
    return !!fecha && fecha >= this.hoy();
  });

  protected cambiar(evento: Event): void {
    const valor = (evento.target as HTMLInputElement).value;
    this.data.set({ ...this.data(), value: valor || null });
  }
}
