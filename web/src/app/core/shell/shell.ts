import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { Features } from './features';
import { VIEWS, VistaId, esVistaId } from './views';

export type CambiosPendientes = Readonly<Record<Exclude<VistaId, 'monitoreo'>, number>>;

const SIN_CAMBIOS: CambiosPendientes = { restricciones: 0, novedades: 0, excepciones: 0, parametros: 0 };

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.html',
  styleUrl: './shell.scss',
})
export class ShellComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly features = inject(Features);

  /** Cantidad de cambios pendientes por sección (punto en el menú si es mayor que 0). */
  readonly pendientes = input<CambiosPendientes>(SIN_CAMBIOS);
  readonly nombreUsuario = input('');
  readonly rolUsuario = input('');

  protected readonly iniciales = computed(() =>
    this.nombreUsuario()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join(''),
  );

  private readonly vistaId = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.leerVista()),
      startWith(this.leerVista()),
    ),
    { requireSync: true },
  );

  protected readonly vista = computed(() => {
    const id = this.vistaId();
    return id ? VIEWS[id] : null;
  });

  /** Lee `data.view` de la ruta hija activa más profunda. */
  private leerVista(): VistaId | null {
    let actual = this.route.snapshot;
    while (actual.firstChild) {
      actual = actual.firstChild;
    }
    const id: unknown = actual.data['view'];
    return esVistaId(id) ? id : null;
  }
}
