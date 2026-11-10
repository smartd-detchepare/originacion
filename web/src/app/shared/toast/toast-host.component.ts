import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

/** Zona donde se dibujan los avisos de `ToastService`. Se monta una sola vez en el shell. */
@Component({
  selector: 'ui-toast-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="toasts" role="status" aria-live="polite">
    @for (toast of servicio.toasts(); track toast.id) {
      <div class="toast">{{ toast.mensaje }}</div>
    }
  </div>`,
  styleUrl: './toast-host.component.scss',
})
export class ToastHostComponent {
  protected readonly servicio = inject(ToastService);
}
