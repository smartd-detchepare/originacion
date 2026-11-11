import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { fmtTs, rel } from '@originacion/contracts';
import { UiAvatar } from '../../../shared/ui/avatar/ui-avatar';
import { UiKpi } from '../../../shared/ui/kpi/ui-kpi';
import { ConfiguracionStore } from '../../../state/configuracion.store';

/** Los 4 KPI de la cabecera (`.kpis` del prototipo), alimentados por `store.kpis`. */
@Component({
  selector: 'app-kpis-cabecera',
  imports: [UiKpi, UiAvatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kpis-cabecera.html',
  styleUrl: './kpis-cabecera.scss',
})
export class KpisCabecera {
  private readonly store = inject(ConfiguracionStore);

  protected readonly kpis = this.store.kpis;

  protected readonly pieRestricciones = computed(() => {
    const r = this.kpis().restricciones;
    return `${r.pct}% activas · ${r.porConfirmar} por confirmar`;
  });
  protected readonly pieNovedades = computed(() => {
    const n = this.kpis().novedades;
    return `${n.pct}% activas · ${n.conUmbral} con umbral`;
  });

  /** "Recién" en lugar de "hace unos segundos", como el prototipo. */
  protected readonly ultimaRelativa = computed(() => {
    const ultima = this.kpis().ultimaModificacion;
    if (!ultima) {
      return '—';
    }
    const texto = rel(Date.parse(ultima.en), this.store.ahora());
    return texto === 'hace unos segundos' ? 'Recién' : texto;
  });
  protected readonly ultimaFecha = computed(() => {
    const ultima = this.kpis().ultimaModificacion;
    return ultima ? fmtTs(Date.parse(ultima.en)) : '';
  });
}
