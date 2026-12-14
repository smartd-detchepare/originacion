import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { CAMBIOS_PENDIENTES } from '../../auth/cambios-pendientes';
import { ModalService } from '../../../shared/modal/modal.service';
import { PresenciaService } from '../../../state/presencia.service';
import { Features } from '../features';
import { IconoVista } from '../icono-vista';
import { MenuColapsado } from '../menu-colapsado';
import { IconoMenu } from './icono-menu/icono-menu';

/** Cambios pendientes por sección que muestra el menú. */
export type PuntosMenu = Readonly<Record<'restricciones' | 'novedades' | 'excepciones' | 'parametros', number>>;

/** Menú lateral: marca, botón de colapsar, navegación con íconos, usuario y cierre de sesión. */
@Component({
  selector: 'app-menu-lateral',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, IconoVista, IconoMenu],
  host: { '[class.colapsado]': 'colapsado()' },
  templateUrl: './menu-lateral.html',
  styleUrl: './menu-lateral.scss',
})
export class MenuLateral {
  /** Cantidad de cambios pendientes por sección (punto en el menú si es mayor que 0). */
  readonly puntos = input.required<PuntosMenu>();

  protected readonly features = inject(Features);
  protected readonly auth = inject(AuthService);
  protected readonly menu = inject(MenuColapsado);
  protected readonly colapsado = this.menu.colapsado;
  private readonly modal = inject(ModalService);
  private readonly cambiosPendientes = inject(CAMBIOS_PENDIENTES);
  private readonly presencia = inject(PresenciaService);

  /** Cerrar sesión: avisa si hay cambios sin guardar (textos del prototipo) y, al confirmar, cierra la sesión. */
  protected async salir(): Promise<void> {
    const confirmado = await this.modal.abrir({
      titulo: 'Cerrar sesión',
      texto: textoCierreSesion(this.cambiosPendientes()),
      okEtiqueta: 'Cerrar sesión',
      peligro: true,
      comentario: false,
    });
    if (confirmado) {
      // El DELETE de presencia necesita el token: va antes de que `cerrarSesion` lo borre.
      this.presencia.salir();
      await this.auth.cerrarSesion();
    }
  }
}

/** Texto del aviso de cierre de sesión: `n` es la cantidad de cambios sin guardar; `true`, hay pero no se sabe cuántos. */
function textoCierreSesion(pendientes: number | boolean): string {
  if (pendientes === true) {
    return 'Tienes <b>cambios sin guardar</b>. Si cierras sesión ahora, se perderán.';
  }
  const n = pendientes || 0;
  if (n <= 0) {
    return '¿Quieres cerrar tu sesión?';
  }
  return `Tienes <b>${n} ${n === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}</b>. Si cierras sesión ahora, ${n === 1 ? 'se perderá' : 'se perderán'}.`;
}
