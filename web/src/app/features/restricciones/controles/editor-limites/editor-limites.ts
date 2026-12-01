import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { validarLimites, type LimitesBarra } from '@originacion/contracts';

let siguiente = 0;

/** Mínimo y máximo de una barra, tal como los emite el editor. */
export type ExtremosBarra = Pick<LimitesBarra, 'min' | 'max'>;

/**
 * «Editar límites» de una barra de Restricciones (solo Admin; quien lo usa decide si lo muestra). Dos campos,
 * Mínimo y Máximo; valida al teclear pero solo emite al confirmar (Enter o salir del campo) con los dos números válidos.
 */
@Component({
  selector: 'app-editor-limites',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './editor-limites.html',
  host: { class: 'block' },
})
export class EditorLimites {
  /** Límites efectivos actuales de la barra. */
  readonly limites = input.required<LimitesBarra>();
  /** Formato de la barra (`$`, `%`, unidad) para la ayuda bajo cada campo. */
  readonly formato = input<(valor: number) => string>((v) => String(v));
  /** Nombre de la barra, para el texto del botón y de los campos. */
  readonly etiqueta = input('');
  readonly deshabilitado = input(false);
  /** Límites nuevos y válidos. */
  readonly limitesChange = output<ExtremosBarra>();

  protected readonly id = `limites-${siguiente++}`;
  protected readonly abierto = signal(false);
  private readonly injector = inject(Injector);
  private readonly campoMin = viewChild<ElementRef<HTMLInputElement>>('campoMin');
  private readonly botonAbrir = viewChild<ElementRef<HTMLButtonElement>>('botonAbrir');
  // Se reinician solo cuando cambian los extremos (no con cada objeto nuevo de límites).
  private readonly extremos = computed(() => this.limites(), { equal: (a, b) => a.min === b.min && a.max === b.max });
  protected readonly minTxt = linkedSignal(() => String(this.extremos().min));
  protected readonly maxTxt = linkedSignal(() => String(this.extremos().max));

  private static numero(txt: string): number {
    return txt.trim() === '' ? Number.NaN : Number(txt);
  }

  protected readonly errores = computed(() => {
    const errores = validarLimites({
      min: EditorLimites.numero(this.minTxt()),
      max: EditorLimites.numero(this.maxTxt()),
      step: this.limites().step,
    });
    return {
      min: errores.find((e) => e.campo === 'min')?.mensaje ?? null,
      max: errores.find((e) => e.campo === 'max')?.mensaje ?? null,
    };
  });

  protected ayuda(txt: string): string | null {
    const n = EditorLimites.numero(txt);
    return Number.isFinite(n) ? this.formato()(n) : null;
  }

  /** Al teclear solo se guarda el borrador (y se muestran los errores): los números a medio escribir no se emiten. */
  protected editar(campo: 'min' | 'max', evento: Event): void {
    (campo === 'min' ? this.minTxt : this.maxTxt).set((evento.target as HTMLInputElement).value);
  }

  /** Al confirmar (Enter o salir del campo) se emite si los dos números son válidos y cambiaron. */
  private ultimoEmitido: string | null = null;

  protected confirmar(): void {
    const { min, max } = this.errores();
    if (min !== null || max !== null) return;
    const nuevo = { min: EditorLimites.numero(this.minTxt()), max: EditorLimites.numero(this.maxTxt()) };
    const actual = this.limites();
    if (nuevo.min === actual.min && nuevo.max === actual.max) return;
    // Enter y la salida del campo pueden confirmar lo mismo dos veces seguidas: se emite una sola.
    const clave = `${nuevo.min}|${nuevo.max}`;
    if (clave === this.ultimoEmitido) return;
    this.ultimoEmitido = clave;
    this.limitesChange.emit(nuevo);
  }

  protected abrir(): void {
    this.ultimoEmitido = null;
    this.abierto.set(true);
    afterNextRender(() => this.campoMin()?.nativeElement.focus(), { injector: this.injector });
  }

  protected cerrar(): void {
    // Un borrador inválido no sobrevive al cierre: al reabrir se ven los límites vigentes.
    this.minTxt.set(String(this.limites().min));
    this.maxTxt.set(String(this.limites().max));
    this.ultimoEmitido = null;
    this.abierto.set(false);
    afterNextRender(() => this.botonAbrir()?.nativeElement.focus(), { injector: this.injector });
  }
}
