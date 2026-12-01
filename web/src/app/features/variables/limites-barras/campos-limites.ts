import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { EstadoLimites } from './estado-limites';

let siguiente = 0;

/** Contenido del modal «Límites de …»: los campos Mínimo y Máximo, cada uno con su ayuda o su error. */
@Component({
  selector: 'app-campos-limites',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './campos-limites.html',
  host: { class: 'block' },
})
export class CamposLimites {
  readonly estado = input.required<EstadoLimites>();
  protected readonly id = `campos-limites-${siguiente++}`;

  protected escribir(campo: 'min' | 'max', evento: Event): void {
    const estado = this.estado();
    (campo === 'min' ? estado.minTxt : estado.maxTxt).set((evento.target as HTMLInputElement).value);
    estado.general.set(null);
  }
}
