import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { USUARIOS_DEMO } from '@originacion/contracts';
import { AuthService } from '../../../core/auth/auth.service';
import { UiAvatar } from '../../../shared/ui/avatar/ui-avatar';

/** Ingreso de desarrollo (`authMode: 'local'`): elegir uno de los usuarios de demo. */
@Component({
  selector: 'app-login-dev',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiAvatar],
  templateUrl: './login-dev.html',
  styleUrl: './login-dev.scss',
})
export class LoginDev {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly usuarios = USUARIOS_DEMO;
  protected readonly ingresando = signal<string | null>(null);
  protected readonly error = signal(false);

  protected async ingresar(correo: string): Promise<void> {
    if (this.ingresando()) {
      return;
    }
    this.error.set(false);
    this.ingresando.set(correo);
    try {
      await this.auth.iniciarSesion(correo);
      await this.router.navigateByUrl('/');
    } catch {
      this.error.set(true);
    } finally {
      this.ingresando.set(null);
    }
  }
}
