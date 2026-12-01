import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { idUnico } from '../id-unico';

export interface FilaInfo {
  etiqueta: string;
  /** Texto, o lista de códigos que se muestran como `<code>`. Las filas sin valor no se muestran. */
  valor: string | readonly string[] | null | undefined;
  /** Con una lista de códigos: los que están acá se marcan activos y el resto apagados. Sin esto, todos se ven igual. */
  activos?: readonly string[];
}

/** Ícono "i" con popover técnico en `dl` (`infoHTML` del prototipo). Se abre con hover o foco; Esc lo cierra. */
@Component({
  selector: 'ui-info-pop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-info-pop.html',
  styleUrl: './ui-info-pop.scss',
  host: {
    class: 'inline-flex flex-none',
    '(document:keydown.escape)': 'descartar()',
  },
})
export class UiInfoPop {
  readonly filas = input.required<readonly FilaInfo[]>();
  readonly etiqueta = input('Información del campo');

  protected readonly id = idUnico('info');
  protected readonly hover = signal(false);
  protected readonly foco = signal(false);
  private readonly descartado = signal(false);

  protected readonly abierto = computed(() => (this.hover() || this.foco()) && !this.descartado());
  protected readonly filasVisibles = computed(() =>
    this.filas().filter((f) => (Array.isArray(f.valor) ? f.valor.length > 0 : !!f.valor)),
  );

  protected descartar(): void {
    if (this.abierto()) {
      this.descartado.set(true);
    }
  }

  protected entrarHover(): void {
    this.hover.set(true);
  }

  protected salirHover(): void {
    this.hover.set(false);
    this.descartado.set(false);
  }

  protected entrarFoco(): void {
    this.foco.set(true);
  }

  protected salirFoco(): void {
    this.foco.set(false);
    this.descartado.set(false);
  }

  protected apagado(fila: FilaInfo, codigo: string): boolean {
    return fila.activos !== undefined && !fila.activos.includes(codigo);
  }

  protected codigos(valor: FilaInfo['valor']): readonly string[] | null {
    return Array.isArray(valor) ? (valor as readonly string[]) : null;
  }
}
