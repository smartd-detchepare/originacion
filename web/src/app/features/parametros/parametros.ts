import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { hoyISO, ZONA_NEGOCIO, type DataItem, type ItemConfig } from '@originacion/contracts';
import { AuthService } from '../../core/auth/auth.service';
import { ProcesoMaestro } from '../../core/shell/proceso-maestro/proceso-maestro';
import { Reloj } from '../../shared/reloj/reloj';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { TarjetaParametro } from './tarjeta-parametro/tarjeta-parametro';
import { TarjetaProceso } from './tarjeta-proceso/tarjeta-proceso';

/** Pantalla de parámetros: tarjeta de detención del proceso y las de `p_full`, `p_ventana` y `p_bloqueo`. */
@Component({
  selector: 'app-parametros',
  imports: [TarjetaParametro, TarjetaProceso],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './parametros.html',
  host: { class: 'block' },
})
export class Parametros {
  private readonly store = inject(ConfiguracionStore);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(Reloj);
  /** Con el proceso detenido las tarjetas de parámetros se atenúan (como la lista del prototipo); la del proceso no. */
  protected readonly detenido = inject(ProcesoMaestro).detenido;

  protected readonly cargada = this.store.cargada;
  /** Cambios de otros analistas sobre ítems que se editan, y contadores de destello de los ítems actualizados. */
  protected readonly remotos = this.store.remotos;
  protected readonly destellos = this.store.destellos;
  /** El Lector ve todo con los controles deshabilitados. */
  protected readonly soloLectura = computed(() => !this.auth.puedeEditar());
  protected readonly ahora = this.reloj.ahora;
  protected readonly hoy = computed(() => hoyISO(this.ahora(), ZONA_NEGOCIO));

  protected readonly proceso = computed(() => this.store.base()['proceso'] ?? null);
  protected readonly parametros = computed(() => this.store.items().filter((i) => i.seccion === 'parametros'));
  private readonly sucios = computed(() => new Set(this.store.dirtyIds()));

  protected datosDe(item: ItemConfig): DataItem {
    return this.store.draft()[item.id] ?? item.data;
  }

  protected esSucio(item: ItemConfig): boolean {
    return this.sucios().has(item.id);
  }

  protected editar(item: ItemConfig, data: DataItem): void {
    this.store.aplicar(item.id, data);
  }

  protected usarRemoto(item: ItemConfig): void {
    this.store.usarRemoto(item.id);
  }
}
