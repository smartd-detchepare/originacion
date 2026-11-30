import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
  type ElementRef,
} from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';

const FORMATO_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ingreso de desarrollo (`authMode: 'local'`): simula el flujo de Microsoft Entra ID en dos pasos (botón y correo). */
@Component({
  selector: 'app-login-dev',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login-dev.html',
  styleUrl: './login-dev.scss',
})
export class LoginDev {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');
  private readonly botonMicrosoft = viewChild<ElementRef<HTMLButtonElement>>('botonMicrosoft');

  protected readonly paso = signal<1 | 2>(1);
  protected readonly correo = signal('');
  protected readonly ingresando = signal(false);
  private readonly error = signal<'formato' | 'noRegistrado' | 'red' | null>(null);

  protected readonly mensajeError = computed(() => {
    switch (this.error()) {
      case 'formato':
        return 'Escribe un correo válido.';
      case 'noRegistrado':
        return 'Este correo no está registrado.';
      case 'red':
        return 'No se pudo iniciar sesión. Revisa que la API esté en ejecución.';
      default:
        return null;
    }
  });

  protected irAPaso2(): void {
    this.paso.set(2);
    afterNextRender(() => this.campo()?.nativeElement.focus(), { injector: this.injector });
  }

  protected atras(): void {
    this.error.set(null);
    this.paso.set(1);
    afterNextRender(() => this.botonMicrosoft()?.nativeElement.focus(), { injector: this.injector });
  }

  protected alEscribir(evento: Event): void {
    this.correo.set((evento.target as HTMLInputElement).value);
    this.error.set(null);
  }

  protected async enviar(evento: Event): Promise<void> {
    evento.preventDefault();
    if (this.ingresando()) {
      return;
    }
    const correo = this.correo().trim();
    if (!FORMATO_CORREO.test(correo)) {
      this.error.set('formato');
      return;
    }
    this.error.set(null);
    this.ingresando.set(true);
    try {
      await this.auth.iniciarSesion(correo);
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.error.set(e instanceof HttpErrorResponse && e.status === 400 ? 'noRegistrado' : 'red');
    } finally {
      this.ingresando.set(false);
    }
  }
}
