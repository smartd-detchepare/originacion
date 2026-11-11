import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { fmtTs, type DataItem, type ItemConfig } from '@originacion/contracts';
import type { RemotoInfo } from '../../../state/configuracion.store';
import { Destello } from '../../../shared/destello.directive';
import { UiAvisoRemoto } from '../../../shared/ui/aviso-remoto/ui-aviso-remoto';
import { UiInfoPop, type FilaInfo } from '../../../shared/ui/info-pop/ui-info-pop';
import { esDataRange } from '../../restricciones/controles/tipos';
import { ControlFecha } from '../controles/control-fecha/control-fecha';
import { ControlHoras } from '../controles/control-horas/control-horas';
import { ControlLockwin } from '../controles/control-lockwin/control-lockwin';
import { esDataFecha, esDataLockwin } from '../controles/tipos';

/** Texto del tipo de control en la información técnica (`TYPE_LABEL` del prototipo). */
const TIPO_TXT: Readonly<Record<string, string>> = {
  lockwin: 'Horario (puede cruzar medianoche)',
  range: 'Between',
  date: 'Fecha',
};

/** Tarjeta de un parámetro del proceso (`cardHTML` del prototipo): sin switch, con el control de su tipo. */
@Component({
  selector: 'app-tarjeta-parametro',
  imports: [Destello, UiAvisoRemoto, UiInfoPop, ControlFecha, ControlHoras, ControlLockwin],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tarjeta-parametro.html',
  host: { class: 'block min-w-0' },
})
export class TarjetaParametro {
  /** Ítem guardado (definición y metadatos). */
  readonly item = input.required<ItemConfig>();
  /** Valor que se está editando (borrador). */
  readonly data = input.required<DataItem>();
  /** Hoy `YYYY-MM-DD` en la zona de negocio. */
  readonly hoy = input.required<string>();
  /** Instante actual en ms. */
  readonly ahora = input.required<number>();
  readonly sucio = input(false);
  /** Otro analista guardó este ítem mientras se edita (`null` si no). */
  readonly remoto = input<RemotoInfo | null>(null);
  /** Sube cada vez que un sondeo actualiza el ítem: la tarjeta destella. */
  readonly destello = input(0);
  readonly deshabilitado = input(false);
  /** Se editó algo: el valor nuevo del ítem completo. */
  readonly cambio = output<DataItem>();
  /** El usuario pidió quedarse con la versión del otro analista (descarta su cambio de este ítem). */
  readonly usarRemoto = output<void>();

  protected readonly filas = computed<readonly FilaInfo[]>(() => {
    const item = this.item();
    return [
      { etiqueta: item.codigos.length > 1 ? 'Campos en base de datos' : 'Campo en base de datos', valor: item.codigos },
      { etiqueta: 'Tipo de control', valor: TIPO_TXT[item.tipo] ?? item.tipo },
      {
        etiqueta: 'Última modificación',
        valor: `v${item.version} · ${item.porNombre} · ${fmtTs(Date.parse(item.en))}`,
      },
    ];
  });

  protected readonly fecha = computed(() => {
    const data = this.data();
    return this.item().tipo === 'date' && esDataFecha(data) ? { data } : null;
  });
  protected readonly horas = computed(() => {
    const item = this.item();
    const data = this.data();
    return item.tipo === 'range' && esDataRange(data) ? { def: item.definicion, data } : null;
  });
  protected readonly bloqueo = computed(() => {
    const item = this.item();
    const data = this.data();
    if (item.tipo !== 'lockwin' || !esDataLockwin(data)) {
      return null;
    }
    // El estado "Ahora: …" usa el horario guardado, que es el que aplica la API.
    return { data, vigente: item.data.value };
  });
}
