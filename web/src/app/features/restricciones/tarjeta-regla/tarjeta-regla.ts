import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import {
  columnasActivas,
  fmtTs,
  textoExclusion,
  textoPlantilla,
  type DataItem,
  type ItemConfig,
} from '@originacion/contracts';
import { ModalService } from '../../../shared/modal/modal.service';
import { escaparHtml } from '../../../shared/escapar-html';
import { DescripcionesColumnasApi } from '../../../state/descripciones-columnas.api';
import type { RemotoInfo } from '../../../state/configuracion.store';
import { Destello } from '../../../shared/destello.directive';
import { UiAvisoRemoto } from '../../../shared/ui/aviso-remoto/ui-aviso-remoto';
import { UiInfoPop, type FilaInfo } from '../../../shared/ui/info-pop/ui-info-pop';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { UiTag } from '../../../shared/ui/tag/ui-tag';
import { ControlSlider } from '../controles/control-slider/control-slider';
import { SelectorColumnas } from '../selector-columnas/selector-columnas';
import { ControlWindow } from '../controles/control-window/control-window';
import { esDataFlag, esDataSlider, esDataWindow } from '../controles/tipos';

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
    case 'flag':
      return 'Solo switch';
    default:
      return item.tipo;
  }
}

/** Tarjeta de una regla (`cardHTML` del prototipo): info técnica, título, switch, descripción y control por tipo. */
@Component({
  selector: 'app-tarjeta-regla',
  imports: [Destello, UiAvisoRemoto, UiInfoPop, UiSwitch, UiTag, ControlWindow, ControlSlider],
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

  /** Solo switch con columnas elegibles (`definicion.elegirColumnas`): su data en edición. */
  private readonly switchColumnas = computed(() => {
    const item = this.item();
    const data = this.data();
    return item.tipo === 'flag' && item.definicion.elegirColumnas === true && esDataFlag(data) ? data : null;
  });

  /** Columnas que revisa la regla según la data en edición (`undefined` si no se pueden elegir). */
  private readonly columnasEnEdicion = computed(() => {
    const v = this.ventana();
    if (v) return columnasActivas({ codigos: this.item().codigos, definicion: v.def, data: v.data });
    const f = this.switchColumnas();
    return f ? columnasActivas({ codigos: this.item().codigos, definicion: {}, data: f }) : undefined;
  });

  /** Condición que excluye al RUT, con el valor y las columnas en edición (`null` si la regla no la declara). */
  private readonly condicion = computed(() => {
    const item = this.item();
    const d = this.data();
    return textoExclusion({
      tipo: item.tipo,
      codigos: item.codigos,
      definicion: item.definicion,
      data: {
        ...('meses' in d ? { meses: d.meses } : {}),
        ...('monto' in d ? { monto: d.monto } : {}),
        ...('columnas' in d ? { columnas: d.columnas } : {}),
        ...('value' in d ? { value: d.value } : {}),
      },
    });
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
      { etiqueta: 'Condición de exclusión', valor: esRestriccion ? this.condicion() : null },
      { etiqueta: 'Condición adicional', valor: esRestriccion ? textoPlantilla(def) : null },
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

  /** Solo switch (`flag`): la tarjeta no lleva control, solo el switch y la descripción. */
  protected readonly conControl = computed(() => this.ventana() !== null || this.deslizador() !== null);

  /** El engranaje: reglas de ventana, o de solo switch con columnas elegibles, con 2 o más columnas. */
  protected readonly conColumnas = computed(
    () => (this.ventana() !== null || this.switchColumnas() !== null) && this.item().codigos.length >= 2,
  );
  protected readonly columnasBloqueadas = computed(() => this.deshabilitado() || (this.conSwitch() && !this.activa()));

  /** Abre el modal de columnas; al aplicar con cambios, emite la data con `columnas` en el orden de la regla. */
  protected async configurarColumnas(): Promise<void> {
    const v = this.ventana();
    const f = this.switchColumnas();
    if (!v && !f) return;
    const item = this.item();
    const inicial = this.columnasEnEdicion() ?? [];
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
    const ventana = this.ventana();
    const interruptor = this.switchColumnas();
    if (ventana) this.cambio.emit({ ...ventana.data, columnas });
    else if (interruptor) this.cambio.emit({ ...interruptor, columnas });
  }

  protected alternar(on: boolean): void {
    const d = this.data();
    if ('on' in d) {
      this.cambio.emit({ ...d, on });
    }
  }
}
