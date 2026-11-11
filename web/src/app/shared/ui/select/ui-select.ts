import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface OpcionSelect<T extends string | number = string> {
  valor: T;
  etiqueta: string;
}

/** Lista desplegable nativa (`.value-select` del prototipo). El valor conserva su tipo (texto o número). */
@Component({
  selector: 'ui-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-select.html',
  styleUrl: './ui-select.scss',
  host: { class: 'inline-flex' },
})
export class UiSelect<T extends string | number = string> {
  readonly opciones = input.required<readonly OpcionSelect<T>[]>();
  readonly valor = model.required<T>();
  readonly etiqueta = input<string | null>(null);
  readonly deshabilitado = input(false);

  protected cambiar(evento: Event): void {
    const opcion = this.opciones()[Number((evento.target as HTMLSelectElement).value)];
    if (opcion) {
      this.valor.set(opcion.valor);
    }
  }
}
