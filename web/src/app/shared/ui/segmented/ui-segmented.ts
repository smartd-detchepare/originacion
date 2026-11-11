import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

export interface OpcionSegmentada {
  valor: string;
  etiqueta: string;
  /** Número opcional que se muestra junto a la etiqueta (por ejemplo, el conteo del estado). */
  contador?: number;
}

/** Control segmentado (`.segctl` del prototipo): grupo de radios con botones. */
@Component({
  selector: 'ui-segmented',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-segmented.html',
  styleUrl: './ui-segmented.scss',
  host: { class: 'inline-flex flex-none' },
})
export class UiSegmented {
  readonly opciones = input.required<readonly OpcionSegmentada[]>();
  readonly valor = model('');
  /** Nombre accesible del grupo. */
  readonly etiqueta = input<string | null>(null);
  /** `sino` es la variante `.yesno` del prototipo (opción elegida en color de acento). */
  readonly variante = input<'normal' | 'sino'>('normal');
  readonly deshabilitado = input(false);

  /** Valor que entra en el orden de tabulación (tabindex móvil): la opción elegida o, sin ninguna, la primera. */
  protected readonly valorTab = computed(() => {
    const opciones = this.opciones();
    return opciones.some((o) => o.valor === this.valor()) ? this.valor() : (opciones[0]?.valor ?? '');
  });

  /** Flechas, Inicio y Fin (patrón radiogroup): mueven la selección y el foco entre las opciones. */
  protected teclado(evento: KeyboardEvent): void {
    if (this.deshabilitado()) {
      return;
    }
    const opciones = this.opciones();
    const n = opciones.length;
    const actual = opciones.findIndex((o) => o.valor === this.valorTab());
    let destino: number;
    switch (evento.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        destino = (actual + 1) % n;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        destino = (actual - 1 + n) % n;
        break;
      case 'Home':
        destino = 0;
        break;
      case 'End':
        destino = n - 1;
        break;
      default:
        return;
    }
    evento.preventDefault();
    const opcion = opciones[destino];
    if (!opcion) {
      return;
    }
    this.valor.set(opcion.valor);
    const botones = (evento.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLButtonElement>('button');
    botones?.[destino]?.focus();
  }
}
