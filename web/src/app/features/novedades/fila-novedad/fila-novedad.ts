import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { fmtTs, type DataItem, type ItemConfig } from '@originacion/contracts';
import type { RemotoInfo } from '../../../state/configuracion.store';
import { Destello } from '../../../shared/destello.directive';
import { UiAvisoRemoto } from '../../../shared/ui/aviso-remoto/ui-aviso-remoto';
import { UiInfoPop, type FilaInfo } from '../../../shared/ui/info-pop/ui-info-pop';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { UiTag } from '../../../shared/ui/tag/ui-tag';
import { descripcionDiccionario } from '../diccionarios';
import { esDataRango, MILES } from '../tipos';

/**
 * Fila de la tabla de novedades (`rowHTML` del prototipo): switch, variable con información técnica y etiquetas,
 * uso y condición de cambio (`rango`: umbral en M$ y meses; `literal`: cualquier cambio vs. ayer).
 */
@Component({
  selector: 'app-fila-novedad',
  imports: [UiAvisoRemoto, UiInfoPop, UiSwitch, UiTag],
  hostDirectives: [{ directive: Destello, inputs: ['appDestello: destello'] }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fila-novedad.html',
  styleUrl: './fila-novedad.scss',
  host: {
    class: 'table-row',
    role: 'row',
    '[class.off]': '!activa()',
    '[class.dirty]': 'sucio()',
    '[class.conflict]': 'remoto() !== null',
    '[attr.data-item]': 'item().id',
  },
})
export class FilaNovedad {
  /** Ítem guardado (definición y metadatos). */
  readonly item = input.required<ItemConfig>();
  /** Valor que se está editando (borrador). */
  readonly data = input.required<DataItem>();
  readonly sucio = input(false);
  /** Otro analista guardó este ítem mientras se edita (`null` si no). */
  readonly remoto = input<RemotoInfo | null>(null);
  readonly deshabilitado = input(false);
  /** Se editó algo: el valor nuevo del ítem completo. */
  readonly cambio = output<DataItem>();
  /** El usuario pidió quedarse con la versión del otro analista (descarta su cambio de esta variable). */
  readonly usarRemoto = output<void>();

  protected readonly activa = computed(() => {
    const d = this.data();
    return 'on' in d && d.on;
  });
  protected readonly rango = computed(() => {
    const d = this.data();
    return this.item().tipo === 'rango' && esDataRango(d) ? d : null;
  });
  protected readonly montoMiles = computed(() => (this.rango()?.monto ?? 0) / MILES);
  protected readonly noExiste = computed(() => this.item().definicion.missing === true);
  protected readonly inactiva = computed(() => this.item().definicion.inactiva === true);
  /** Regla de recálculo del BBP; solo se muestra si hay y dice algo distinto del detalle (el diccionario adicional repite «Por definir»). */
  protected readonly regla = computed(() => {
    const { regla, detalle } = this.item().definicion;
    return regla && regla !== detalle ? regla : null;
  });

  protected readonly filas = computed<readonly FilaInfo[]>(() => {
    const item = this.item();
    return [
      { etiqueta: 'Campo en base de datos', valor: item.codigos },
      { etiqueta: 'Regla de recálculo', valor: item.definicion.regla ?? null },
      { etiqueta: 'Diccionario', valor: `${item.grupo} · ${descripcionDiccionario(item.grupo)}` },
      {
        etiqueta: 'Tipo de validación',
        valor:
          item.tipo === 'rango'
            ? 'Rango: el cambio debe superar un umbral'
            : 'Literal: cualquier cambio vs. la última ejecución',
      },
      {
        etiqueta: 'Última modificación',
        valor: `v${item.version} · ${item.porNombre} · ${fmtTs(Date.parse(item.en))}`,
      },
    ];
  });

  protected alternar(on: boolean): void {
    const d = this.data();
    if ('on' in d) {
      this.cambio.emit({ ...d, on });
    }
  }

  /** Mientras se escribe solo se aplican enteros válidos; al confirmar (`change`) se normaliza como el prototipo. */
  protected editarMonto(evento: Event, final: boolean): void {
    const campo = evento.target as HTMLInputElement;
    const miles = this.numero(campo, 0, final);
    const d = this.rango();
    if (miles !== null && d) {
      this.cambio.emit({ ...d, monto: miles * MILES });
    }
  }

  protected editarMeses(evento: Event, final: boolean): void {
    const campo = evento.target as HTMLInputElement;
    const meses = this.numero(campo, 1, final);
    const d = this.rango();
    if (meses !== null && d) {
      this.cambio.emit({ ...d, meses });
    }
  }

  private numero(campo: HTMLInputElement, minimo: number, final: boolean): number | null {
    if (campo.value === '') {
      return null;
    }
    const n = Number(campo.value);
    if (!Number.isFinite(n) || (!final && (!Number.isInteger(n) || n < minimo))) {
      return null;
    }
    const valor = Math.max(minimo, Math.round(n));
    if (final) {
      campo.value = String(valor);
    }
    return valor;
  }
}
