import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { UiAvatar, colorAvatar } from '../../../shared/ui/avatar/ui-avatar';
import type { OtroConectado } from '../../../state/presencia.service';

/** Avatares de los otros conectados en la topbar (`.presence` del prototipo). Se superponen y muestran su nombre al pasar el cursor o enfocarlos. */
@Component({
  selector: 'app-presencia-avatares',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiAvatar],
  template: `
    @if (usuarios().length > 0) {
      <div class="presencia" [attr.aria-label]="'Conectados ahora: ' + nombres()">
        @for (usuario of usuarios(); track usuario.correo) {
          <span
            class="presencia-item"
            tabindex="0"
            role="img"
            [attr.aria-label]="tip(usuario)"
            [attr.data-tip]="tip(usuario)"
          >
            <ui-avatar [nombre]="usuario.nombre" tamano="sm" [color]="colorDe(usuario.nombre)" />
          </span>
        }
      </div>
    }
  `,
  styleUrl: './presencia-avatares.scss',
})
export class PresenciaAvatares {
  readonly usuarios = input.required<readonly OtroConectado[]>();

  protected tip(usuario: OtroConectado): string {
    return `${usuario.nombre} · conectado ahora`;
  }

  protected nombres(): string {
    return this.usuarios()
      .map((usuario) => usuario.nombre)
      .join(', ');
  }

  protected colorDe(nombre: string): string {
    return colorAvatar(nombre);
  }
}
