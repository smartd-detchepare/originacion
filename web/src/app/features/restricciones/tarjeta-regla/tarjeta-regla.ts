import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { fmtTs, type DataItem, type ItemConfig } from '@originacion/contracts';
import { AuthService } from '../../../core/auth/auth.service';
import type { RemotoInfo } from '../../../state/configuracion.store';
import { Destello } from '../../../shared/destello.directive';
import { UiAvisoRemoto } from '../../../shared/ui/aviso-remoto/ui-aviso-remoto';
import { UiInfoPop, type FilaInfo } from '../../../shared/ui/info-pop/ui-info-pop';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { UiTag } from '../../../shared/ui/tag/ui-tag';
import { ControlFlag } from '../controles/control-flag/control-flag';
import { ControlRange } from '../controles/control-range/control-range';
import { ControlSlider } from '../controles/control-slider/control-slider';
import { ControlWindow } from '../controles/control-window/control-window';
import { esDataFlag, esDataRange, esDataSlider, esDataWindow } from '../controles/tipos';

const APLICA_TXT: Readonly<Record<string, string>> = {
  Ambos: 'Clientes y prospectos',
  Clientes: 'Solo clientes',
  Prospectos: 'Solo prospectos',
};

/** Texto del tipo de control en la información técnica (`TYPE_LABEL` del prototipo). */
function textoTipo(item: ItemConfig): string {
  switch (item.tipo) {
    case 'window':
      return item.definicion.hasMonto ? 'Ventana + monto' : 'Ventana';
    case 'slider':
      return 'Slide';
    case 'range':
      return 'Between';
    case 'flag':
      return 'Sí / No';
    default:
      return item.tipo;
  }
}

/** Tarjeta de una regla (`cardHTML` del prototipo): info técnica, título, switch, descripción y control por tipo. */
@Component({
  selector: 'app-tarjeta-regla',
  imports: [
    Destello,
    UiAvisoRemoto,
    UiInfoPop,
    UiSwitch,
    UiTag,
    ControlWindow,
    ControlSlider,
    ControlFlag,
    ControlRange,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tarjeta-regla.html',
  styleUrl: './tarjeta-regla.scss',
  host: { class: 'block min-w-0' },
})
export class TarjetaRegla {
  /** Ítem guardado (definición y metadatos). */
  readonly item = input.required<ItemConfig>();
  /** Valor que se está editando (borrador). */
  readonly data = input.required<DataItem>();
  /** El ítem tiene cambios sin guardar. */
  readonly sucio = input(false);
  /** Otro analista guardó este ítem mientras se edita (`null` si no). */
  readonly remoto = input<RemotoInfo | null>(null);
  /** Sube cada vez que un sondeo actualiza el ítem: la tarjeta destella. */
  readonly destello = input(0);
  readonly deshabilitado = input(false);
  /** El proceso no aplica esta restricción: se publica sin condiciones (no hay columna equivalente en los tablones). */
  readonly sinTraduccion = input(false);
  /** Se editó algo: el valor nuevo del ítem completo. */
  readonly cambio = output<DataItem>();
  /** El usuario pidió quedarse con la versión del otro analista (descarta su cambio de este ítem). */
  readonly usarRemoto = output<void>();

  /** Sin sesión de Auth (pruebas aisladas) nadie edita límites: solo el Admin los ve. */
  private readonly auth = inject(AuthService, { optional: true });
  /** Solo el Admin ve «Editar límites». */
  protected readonly editarLimites = computed(() => this.auth?.esAdmin() ?? false);

  protected readonly activa = computed(() => {
    const d = this.data();
    return 'on' in d && d.on;
  });
  protected readonly conSwitch = computed(() => 'on' in this.data());

  protected readonly filas = computed<readonly FilaInfo[]>(() => {
    const item = this.item();
    const def = item.definicion;
    const esRestriccion = item.seccion === 'restricciones';
    return [
      { etiqueta: item.codigos.length > 1 ? 'Campos en base de datos' : 'Campo en base de datos', valor: item.codigos },
      { etiqueta: 'Aplica a', valor: esRestriccion ? APLICA_TXT[def.aplica ?? 'Ambos'] : null },
      { etiqueta: 'Motivo de exclusión', valor: esRestriccion ? def.motivo : null },
      { etiqueta: 'Tipo de control', valor: textoTipo(item) },
      {
        etiqueta: 'Última modificación',
        valor: `v${item.version} · ${item.porNombre} · ${fmtTs(Date.parse(item.en))}`,
      },
    ];
  });

  // Cada tipo de control recibe su `definicion` y su `data` ya estrechadas (sin conversiones).
  protected readonly ventana = computed(() => {
    const item = this.item();
    const data = this.data();
    return item.tipo === 'window' && esDataWindow(data) ? { def: item.definicion, data } : null;
  });
  protected readonly deslizador = computed(() => {
    const item = this.item();
    const data = this.data();
    return item.tipo === 'slider' && esDataSlider(data) ? { def: item.definicion, data } : null;
  });
  protected readonly bandera = computed(() => {
    const item = this.item();
    const data = this.data();
    return item.tipo === 'flag' && esDataFlag(data) ? { data } : null;
  });
  protected readonly rango = computed(() => {
    const item = this.item();
    const data = this.data();
    return item.tipo === 'range' && esDataRange(data) ? { def: item.definicion, data } : null;
  });

  protected alternar(on: boolean): void {
    const d = this.data();
    if ('on' in d) {
      this.cambio.emit({ ...d, on });
    }
  }
}
