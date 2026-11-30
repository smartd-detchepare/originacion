import { ChangeDetectionStrategy, Component, ElementRef, effect, input, viewChild } from '@angular/core';
import { RolSchema, type Rol } from '@originacion/contracts';
import { UiSegmented, type OpcionSegmentada } from '../../../shared/ui/segmented/ui-segmented';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { EstadoFormulario, type CampoUsuario } from '../validacion';

const OPCIONES_ROL: readonly OpcionSegmentada[] = RolSchema.options.map((valor) => ({ valor, etiqueta: valor }));

/**
 * Ficha de «Nuevo usuario» y «Editar usuario». Se muestra dentro de `ModalService`; la validación la hace el llamador
 * en `alConfirmar` y deja los errores en `estado`. Al editar, el correo se ve pero no se cambia.
 */
@Component({
  selector: 'app-usuario-form',
  imports: [UiSegmented, UiSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './usuario-form.html',
  host: { class: 'block' },
})
export class UsuarioForm {
  readonly estado = input.required<EstadoFormulario>();

  protected readonly opcionesRol = OPCIONES_ROL;

  private readonly campoCorreo = viewChild<ElementRef<HTMLInputElement>>('campoCorreo');
  private readonly campoNombre = viewChild<ElementRef<HTMLInputElement>>('campoNombre');

  constructor() {
    // Al fallar una validación el foco va al primer campo de texto con error.
    effect(() => {
      const errores = this.estado().errores();
      const campo = errores.correo ? this.campoCorreo() : errores.nombre ? this.campoNombre() : undefined;
      campo?.nativeElement.focus();
    });
  }

  protected escribir(campo: 'correo' | 'nombre', evento: Event): void {
    const estado = this.estado();
    estado[campo].set((evento.target as HTMLInputElement).value);
    estado.limpiarError(campo);
  }

  protected elegirRol(valor: string): void {
    this.estado().rol.set(valor as Rol);
  }

  protected error(campo: CampoUsuario): string | undefined {
    return this.estado().errores()[campo];
  }
}
