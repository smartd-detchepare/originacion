import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { clp, columnasActivas, mesesTxt } from '@originacion/contracts';
import { UiSelect, type OpcionSelect } from '../../../../shared/ui/select/ui-select';
import { UiSlider } from '../../../../shared/ui/slider/ui-slider';
import type { DataWindow, DefinicionWindow } from '../tipos';

/** Tope, paso y formato del monto tolerado (fijos en el prototipo). */
const MONTO_MAX = 2_000_000;
const MONTO_PASO = 50_000;

/** La ventana de observación está oculta (la elige el selector de columnas); el código se conserva por si vuelve. */
const MOSTRAR_VENTANA = false;

/** Control `window`: columnas que revisa, monto tolerado si la regla lo pide y, oculta, la ventana de observación. */
@Component({
  selector: 'app-control-window',
  imports: [UiSelect, UiSlider],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './control-window.html',
  host: { class: 'block' },
})
export class ControlWindow {
  readonly definicion = input.required<DefinicionWindow>();
  readonly data = model.required<DataWindow>();
  readonly deshabilitado = input(false);
  /** Columnas del tablón que cubre la regla (con 2 o más se puede elegir cuáles revisar). */
  readonly codigos = input<readonly string[]>([]);

  protected readonly mostrarVentana = MOSTRAR_VENTANA;
  protected readonly montoMax = MONTO_MAX;
  protected readonly montoPaso = MONTO_PASO;
  protected readonly clp = clp;

  protected readonly opciones = computed<readonly OpcionSelect<number>[]>(() =>
    this.definicion().buckets.map((m) => ({ valor: m, etiqueta: m === 1 ? 'Último mes' : 'Últimos ' + mesesTxt(m) })),
  );

  /** Valor fijo cuando hay una sola ventana (o corte semanal), igual al prototipo. */
  protected readonly ventanaFija = computed(() => {
    const [unica] = this.definicion().buckets;
    return unica === undefined ? 'Corte semanal CMF' : 'Último ' + mesesTxt(unica).replace('1 mes', 'mes');
  });

  protected readonly textoMonto = computed(() => {
    const monto = this.data().monto;
    return monto ? `Excluye sobre ${clp(monto)}` : '$0 · cualquier monto excluye';
  });

  /** Columnas marcadas: las elegidas o, si nunca se tocó el selector, las que cubre la ventana actual. */
  protected readonly activas = computed(() =>
    columnasActivas({ codigos: this.codigos(), definicion: this.definicion(), data: this.data() }),
  );
  protected readonly conSelector = computed(() => this.codigos().length >= 2);

  protected marcada(codigo: string): boolean {
    return this.activas().includes(codigo);
  }

  /** La última columna marcada no se puede desmarcar: la regla siempre revisa al menos una. */
  protected esUltima(codigo: string): boolean {
    const activas = this.activas();
    return activas.length === 1 && activas[0] === codigo;
  }

  protected cambiarColumna(codigo: string, evento: Event): void {
    const marcar = (evento.target as HTMLInputElement).checked;
    const elegidas = new Set(this.activas());
    if (marcar) elegidas.add(codigo);
    else elegidas.delete(codigo);
    if (elegidas.size === 0) return;
    this.data.set({ ...this.data(), columnas: this.codigos().filter((c) => elegidas.has(c)) });
  }

  protected cambiarMeses(meses: number): void {
    this.data.set({ ...this.data(), meses });
  }

  protected cambiarMonto(monto: number): void {
    this.data.set({ ...this.data(), monto });
  }
}
