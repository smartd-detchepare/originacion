import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { fmtTs, procesoActivo, stopTxt, ZONA_NEGOCIO, type ItemConfig } from '@originacion/contracts';
import { Destello } from '../../../shared/destello.directive';
import { UiInfoPop, type FilaInfo } from '../../../shared/ui/info-pop/ui-info-pop';

/**
 * Tarjeta "Detención del proceso" (`procesoCardHTML` del prototipo): muestra el estado guardado del ítem `proceso`.
 * Como en el prototipo, solo informa: el estado se cambia con el switch maestro del shell (`ProcesoMaestro`, T4.4).
 */
@Component({
  selector: 'app-tarjeta-proceso',
  imports: [Destello, UiInfoPop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tarjeta-proceso.html',
  host: { class: 'block min-w-0' },
})
export class TarjetaProceso {
  readonly item = input.required<ItemConfig>();
  /** Instante actual en ms (una detención "hasta" una fecha pasada ya no cuenta). */
  readonly ahora = input.required<number>();
  /** Sube cada vez que un sondeo actualiza el proceso: la tarjeta destella. */
  readonly destello = input(0);

  protected readonly filas = computed<readonly FilaInfo[]>(() => {
    const item = this.item();
    return [
      { etiqueta: 'Campo en base de datos', valor: item.codigos },
      { etiqueta: 'Tipo de control', valor: 'Fecha (switch de estado)' },
      {
        etiqueta: 'Última modificación',
        valor: `v${item.version} · ${item.porNombre} · ${fmtTs(Date.parse(item.en))}`,
      },
    ];
  });

  private readonly datos = computed(() => {
    const item = this.item();
    return item.tipo === 'proceso' ? item.data : null;
  });
  protected readonly activo = computed(() => {
    const datos = this.datos();
    return datos ? procesoActivo(datos, this.ahora(), ZONA_NEGOCIO) : true;
  });
  protected readonly estado = computed(() => {
    const datos = this.datos();
    return this.activo() || !datos ? 'ACTIVO' : 'DETENIDO ' + stopTxt(datos).toUpperCase();
  });
}
