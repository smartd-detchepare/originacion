import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { fmtDate, fmtTs, type WhereRespuesta } from '@originacion/contracts';
import { AuthService } from '../../../core/auth/auth.service';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { ConfiguracionStore } from '../../../state/configuracion.store';
import { PublicacionApi } from '../../../state/publicacion.api';
import { reglasActivas, textoCondicion } from '../reglas';

/**
 * Contenido del modal "Reglas aplicadas" (`rulesBodyHTML`): una etiqueta por condición activa, separadas por "O" (basta una para excluir).
 * Solo el Admin ve además el interruptor "Ver SQL": el WHERE de la última configuración guardada, para copiarlo.
 */
@Component({
  selector: 'app-reglas-aplicadas',
  imports: [UiSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reglas-aplicadas.html',
  styleUrl: './reglas-aplicadas.scss',
  host: { class: 'block mb-4' },
})
export class ReglasAplicadas {
  private readonly store = inject(ConfiguracionStore);
  private readonly api = inject(PublicacionApi);
  protected readonly esAdmin = inject(AuthService).esAdmin;

  protected readonly verSql = signal(false);
  protected readonly cargando = signal(false);
  protected readonly fallo = signal(false);
  protected readonly respuesta = signal<WhereRespuesta | null>(null);
  protected readonly copiado = signal(false);
  private pedido = false;

  /** Cuándo se generó el texto, en Santiago: `10-11-2026 23:30`; sin hora si se armó al vuelo (aún no hay guardados). */
  protected readonly generado = computed(() => {
    const r = this.respuesta();
    if (r === null) return '';
    if (r.generado_en === null) return fmtDate(r.fecha);
    return `${fmtDate(r.fecha)} ${fmtTs(Date.parse(r.generado_en)).slice(-5)}`; // fmtTs: `DD-MM HH:mm`
  });

  protected readonly textos = computed(() => {
    const draft = this.store.draft();
    const restricciones = this.store.items().filter((i) => i.seccion === 'restricciones');
    return reglasActivas(restricciones, draft).map((i) => textoCondicion(i, draft[i.id] ?? i.data));
  });

  protected async alternarSql(activo: boolean): Promise<void> {
    this.verSql.set(activo);
    if (!activo || this.pedido) return;
    this.pedido = true;
    this.cargando.set(true);
    this.fallo.set(false);
    try {
      this.respuesta.set(await this.api.where());
    } catch {
      this.fallo.set(true);
      this.pedido = false; // permite reintentar al volver a encender
    } finally {
      this.cargando.set(false);
    }
  }

  protected async copiar(): Promise<void> {
    const sql = this.respuesta()?.sql;
    if (sql === undefined) return;
    try {
      await navigator.clipboard.writeText(sql);
    } catch {
      return; // sin permiso del navegador: el texto sigue disponible para seleccionarlo a mano
    }
    this.copiado.set(true);
    setTimeout(() => this.copiado.set(false), 2000);
  }
}
