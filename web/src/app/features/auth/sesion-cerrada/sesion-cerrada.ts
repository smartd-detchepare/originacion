import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';

/** Pantalla posterior a cerrar sesión (`.signed-out` del prototipo). */
@Component({
  selector: 'app-sesion-cerrada',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sesion-cerrada.html',
  styleUrl: './sesion-cerrada.scss',
})
export class SesionCerrada {
  private readonly router = inject(Router);

  /** Vuelve a la aplicación: el guard del shell lleva al login que corresponda al modo. */
  protected volver(): void {
    void this.router.navigateByUrl('/');
  }
}
