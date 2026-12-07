import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { fmtTs, rel } from '@originacion/contracts';
import { UiAvatar } from '../../../shared/ui/avatar/ui-avatar';
import { RouterLink } from '@angular/router';
import { ConfiguracionStore } from '../../../state/configuracion.store';
import { IconoVista } from '../icono-vista';
import { VistaId } from '../views';

/** Franja de 4 indicadores dentro del header, alimentada por `store.kpis`; resalta la celda de la vista actual. */
@Component({
  selector: 'app-kpis-cabecera',
  imports: [UiAvatar, RouterLink, IconoVista],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './kpis-cabecera.html',
  styleUrl: './kpis-cabecera.scss',
})
export class KpisCabecera {
  /** Vista activa (resalta su celda). */
  readonly vista = input<VistaId | null>(null);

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
