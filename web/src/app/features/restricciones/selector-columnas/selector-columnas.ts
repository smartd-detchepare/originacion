import { ChangeDetectionStrategy, Component, computed, input, type WritableSignal } from '@angular/core';

/**
 * Contenido del modal «Columnas que revisa»: una casilla por columna. La selección vive en una señal que comparte
 * la tarjeta (`elegidas`), que la lee al confirmar. La última columna marcada no se puede desmarcar.
 */
@Component({
  selector: 'app-selector-columnas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './selector-columnas.html',
  styleUrl: './selector-columnas.scss',
  host: { class: 'block' },
})
export class SelectorColumnas {
  readonly codigos = input.required<readonly string[]>();
  readonly elegidas = input.required<WritableSignal<readonly string[]>>();

  protected readonly conteo = computed(
    () => `${this.elegidas()().length} de ${this.codigos().length} columnas activas`,
  );

  protected marcada(codigo: string): boolean {
    return this.elegidas()().includes(codigo);
  }

  protected esUltima(codigo: string): boolean {
    const elegidas = this.elegidas()();
    return elegidas.length === 1 && elegidas[0] === codigo;
  }

  protected cambiar(codigo: string, evento: Event): void {
    const marcar = (evento.target as HTMLInputElement).checked;
    const elegidas = new Set(this.elegidas()());
    if (marcar) elegidas.add(codigo);
    else elegidas.delete(codigo);
    if (elegidas.size === 0) return;
    this.elegidas().set(this.codigos().filter((c) => elegidas.has(c)));
  }
}
