import { ChangeDetectionStrategy, Component, Injector, afterNextRender, inject, linkedSignal } from '@angular/core';
import { fmtDate } from '@originacion/contracts';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { ProcesoMaestro } from '../proceso-maestro/proceso-maestro';

/**
 * Switch maestro de la topbar (`.master` del prototipo): pastilla de estado con el calendario de la detención y el
 * interruptor. El Lector lo ve deshabilitado (no oculto); la API es quien protege.
 */
@Component({
  selector: 'app-switch-maestro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiSwitch],
  templateUrl: './switch-maestro.html',
  styleUrl: './switch-maestro.scss',
})
export class SwitchMaestro {
  protected readonly proceso = inject(ProcesoMaestro);
  private readonly injector = inject(Injector);

  /** Posición visible del switch: sigue al estado guardado; tras un clic vuelve a su posición mientras el modal está abierto. */
  protected readonly interruptor = linkedSignal(() => this.proceso.activo());
  protected readonly fmt = fmtDate;

  /**
   * Confirma y guarda. Como el prototipo, el switch vuelve a su posición anterior mientras el modal está abierto
   * ("se revierte hasta confirmar") y al terminar muestra el estado realmente guardado.
   */
  protected async alternar(siguiente: boolean): Promise<void> {
    // Después de dibujar el clic (para que el cambio llegue al control nativo), se repone la posición guardada.
    afterNextRender(() => this.interruptor.set(this.proceso.activo()), { injector: this.injector });
    await this.proceso.alternar(siguiente);
    this.interruptor.set(this.proceso.activo());
  }
}
