import { ChangeDetectionStrategy, Component, input, signal, type Signal, type WritableSignal } from '@angular/core';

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
  /** Descripción de cada columna (de la metadata); puede venir vacía o incompleta. */
  readonly descripciones = input<Signal<Readonly<Record<string, string>>>>(signal({}));
  readonly elegidas = input.required<WritableSignal<readonly string[]>>();

  protected descripcion(codigo: string): string | undefined {
    return this.descripciones()()[codigo];
  }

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
