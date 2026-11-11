import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ConfiguracionStore } from '../../../state/configuracion.store';
import { reglasActivas, textoCondicion } from '../reglas';

/** Contenido del modal "Reglas aplicadas" (`rulesBodyHTML`): una etiqueta por condición activa, separadas por "O". */
@Component({
  selector: 'app-reglas-aplicadas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reglas-aplicadas.html',
  styleUrl: './reglas-aplicadas.scss',
  host: { class: 'block mb-4' },
})
export class ReglasAplicadas {
  private readonly store = inject(ConfiguracionStore);

  protected readonly textos = computed(() => {
    const draft = this.store.draft();
    const restricciones = this.store.items().filter((i) => i.seccion === 'restricciones');
    return reglasActivas(restricciones, draft).map((i) => textoCondicion(i, draft[i.id] ?? i.data));
  });
}
