import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { columnasActivas, fmtTs, type DataItem, type ItemConfig } from '@originacion/contracts';
import { ModalService } from '../../../shared/modal/modal.service';
import { escaparHtml } from '../../../shared/escapar-html';
import { DescripcionesColumnasApi } from '../../../state/descripciones-columnas.api';
import type { RemotoInfo } from '../../../state/configuracion.store';
import { Destello } from '../../../shared/destello.directive';
import { UiAvisoRemoto } from '../../../shared/ui/aviso-remoto/ui-aviso-remoto';
import { UiInfoPop, type FilaInfo } from '../../../shared/ui/info-pop/ui-info-pop';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { UiTag } from '../../../shared/ui/tag/ui-tag';
import { ControlFlag } from '../controles/control-flag/control-flag';
import { ControlRange } from '../controles/control-range/control-range';
import { ControlSlider } from '../controles/control-slider/control-slider';
import { SelectorColumnas } from '../selector-columnas/selector-columnas';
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

  private readonly modal = inject(ModalService);
  private readonly descripcionesColumnas = inject(DescripcionesColumnasApi);

  protected readonly activa = computed(() => {
    const d = this.data();
    return 'on' in d && d.on;
  });
  protected readonly conSwitch = computed(() => 'on' in this.data());

  /** Columnas que revisa la regla de ventana según la data en edición (`undefined` en los demás tipos). */
  private readonly columnasEnEdicion = computed(() => {
    const v = this.ventana();
    return v ? columnasActivas({ codigos: this.item().codigos, definicion: v.def, data: v.data }) : undefined;
  });

  protected readonly filas = computed<readonly FilaInfo[]>(() => {
    const item = this.item();
    const def = item.definicion;
    const esRestriccion = item.seccion === 'restricciones';
    return [
      {
        etiqueta: item.codigos.length > 1 ? 'Campos en base de datos' : 'Campo en base de datos',
        valor: item.codigos,
        activos: this.columnasEnEdicion(),
      },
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

  /** El engranaje: reglas de ventana con 2 o más columnas. */
  protected readonly conColumnas = computed(() => this.ventana() !== null && this.item().codigos.length >= 2);
  protected readonly columnasBloqueadas = computed(() => this.deshabilitado() || (this.conSwitch() && !this.activa()));

  /** Abre el modal de columnas; al aplicar con cambios, emite la data con `columnas` en el orden de la regla. */
  protected async configurarColumnas(): Promise<void> {
    const v = this.ventana();
    if (!v) return;
    const item = this.item();
    const inicial = columnasActivas({ codigos: item.codigos, definicion: v.def, data: v.data });
    const elegidas = signal<readonly string[]>(inicial);
    void this.descripcionesColumnas.cargar();
    const resultado = await this.modal.abrir({
      titulo: 'Columnas que revisa',
      texto: escaparHtml(item.nombre),
      contenido: SelectorColumnas,
      entradas: { codigos: item.codigos, elegidas, descripciones: this.descripcionesColumnas.descripciones },
      pie: computed(() => `${elegidas().length} de ${item.codigos.length} columnas activas`),
      okEtiqueta: 'Aplicar',
      comentario: false,
    });
    if (!resultado) return;
    const columnas = item.codigos.filter((c) => elegidas().includes(c));
    if (columnas.length === inicial.length && columnas.every((c, i) => c === inicial[i])) return;
    // La data pudo cambiar mientras el modal estaba abierto (sondeo): se parte de la vigente.
    const actual = this.ventana();
    if (actual) this.cambio.emit({ ...actual.data, columnas });
  }

  protected alternar(on: boolean): void {
    const d = this.data();
    if ('on' in d) {
      this.cambio.emit({ ...d, on });
    }
  }
}
