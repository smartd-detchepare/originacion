import { ChangeDetectionStrategy, Component, ElementRef, effect, input, viewChild } from '@angular/core';
import { DiccionarioVariableSchema, type DiccionarioVariable, type TipoVariable } from '@originacion/contracts';
import { UiSegmented, type OpcionSegmentada } from '../../../shared/ui/segmented/ui-segmented';
import { UiSelect, type OpcionSelect } from '../../../shared/ui/select/ui-select';
import { UiSwitch } from '../../../shared/ui/switch/ui-switch';
import { ETIQUETA_TIPO, EstadoFormulario, type CampoVariable } from '../validacion';

const OPCIONES_DICCIONARIO: readonly OpcionSelect<DiccionarioVariable>[] = DiccionarioVariableSchema.options.map(
  (valor) => ({ valor, etiqueta: valor }),
);
const OPCIONES_TIPO: readonly OpcionSegmentada[] = (['literal', 'rango'] as const).map((valor) => ({
  valor,
  etiqueta: ETIQUETA_TIPO[valor],
}));

/**
 * Formulario de «Nueva variable» y «Editar variable». Se muestra dentro de `ModalService`; la validación la hace el
 * llamador en `alConfirmar` (esquema de `@originacion/contracts`) y deja los errores en `estado`. Los textos de la
 * ficha se muestran como texto: Angular los escapa.
 */
@Component({
  selector: 'app-variable-form',
  imports: [UiSegmented, UiSelect, UiSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './variable-form.html',
  host: { class: 'block' },
})
export class VariableForm {
  readonly estado = input.required<EstadoFormulario>();

  protected readonly opcionesDiccionario = OPCIONES_DICCIONARIO;
  protected readonly opcionesTipo = OPCIONES_TIPO;

  private readonly campoCodigo = viewChild<ElementRef<HTMLInputElement>>('campoCodigo');
  private readonly campoNombre = viewChild<ElementRef<HTMLInputElement>>('campoNombre');
  private readonly campoDescripcion = viewChild<ElementRef<HTMLTextAreaElement>>('campoDescripcion');

  constructor() {
    // Al fallar una validación el foco va al primer campo de texto con error.
    effect(() => {
      const errores = this.estado().errores();
      const campo = errores.codigo
        ? this.campoCodigo()
        : errores.nombre
          ? this.campoNombre()
          : errores.descripcion
            ? this.campoDescripcion()
            : undefined;
      campo?.nativeElement.focus();
    });
  }

  protected escribir(campo: 'codigo' | 'nombre' | 'descripcion', evento: Event): void {
    const estado = this.estado();
    estado[campo].set((evento.target as HTMLInputElement | HTMLTextAreaElement).value);
    estado.limpiarError(campo);
  }

  protected elegirDiccionario(valor: DiccionarioVariable): void {
    this.estado().diccionario.set(valor);
  }

  protected elegirTipo(valor: string): void {
    this.estado().tipo.set(valor as TipoVariable);
  }

  protected error(campo: CampoVariable): string | undefined {
    return this.estado().errores()[campo];
  }
}
