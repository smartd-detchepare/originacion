import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type EstadoKpi = '' | 'ok' | 'stop' | 'idle';

/**
 * Tarjeta KPI (`.kpi` del prototipo). El ícono va proyectado en `[icono]` y el pie puede llevar contenido propio
 * en `[pie]` (por ejemplo, un avatar).
 */
@Component({
  selector: 'ui-kpi',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ui-kpi.html',
  styleUrl: './ui-kpi.scss',
  host: { class: 'block min-w-0' },
})
export class UiKpi {
  readonly etiqueta = input.required<string>();
  readonly valor = input<string | number>('—');
  /** Valor en texto (más pequeño), por ejemplo "Hoy 07:30"; el detalle queda bajo el valor. */
  readonly texto = input(false);
  /** Detalle junto al valor (o bajo él cuando `texto` es verdadero), por ejemplo "de 24 reglas". */
  readonly de = input('');
  /** Porcentaje de la barra de progreso; sin valor, no se muestra la barra. */
  readonly progreso = input<number | null>(null);
  /** Barra de progreso en verde (resultado correcto) en vez del degradado de acento. */
  readonly barraOk = input(false);
  readonly pie = input('');
  /** Color del ícono. */
  readonly estado = input<EstadoKpi>('');
  /** Color del punto que antecede al pie; vacío, sin punto. */
  readonly punto = input<'' | 'ok' | 'stop' | 'idle'>('');
}
