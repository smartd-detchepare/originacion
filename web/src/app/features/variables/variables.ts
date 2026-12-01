import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DiccionarioVariableSchema, type CrearVariable, type Variable } from '@originacion/contracts';
import { escaparHtml } from '../../shared/escapar-html';
import { ModalService } from '../../shared/modal/modal.service';
import { ToastService } from '../../shared/toast/toast.service';
import { UiEmpty } from '../../shared/ui/empty/ui-empty';
import { UiSelect, type OpcionSelect } from '../../shared/ui/select/ui-select';
import { UiSwitch } from '../../shared/ui/switch/ui-switch';
import { UiTag } from '../../shared/ui/tag/ui-tag';
import { LimitesBarras } from './limites-barras/limites-barras';
import { VariableForm } from './variable-form/variable-form';
import { ETIQUETA_TIPO, EstadoFormulario, diferencias, validarFormulario } from './validacion';
import { VariablesStore, type FiltroDiccionario, type ResultadoEscritura } from './variables.store';

const OPCIONES_DICCIONARIO: readonly OpcionSelect<FiltroDiccionario>[] = [
  { valor: 'all', etiqueta: 'Todos los diccionarios' },
  ...DiccionarioVariableSchema.options.map((valor) => ({ valor, etiqueta: valor })),
];

/** Pestañas de la pantalla, en el orden en que se muestran. */
const PESTANAS = [
  { id: 'variables', etiqueta: 'Variables' },
  { id: 'limites', etiqueta: 'Límites de barras' },
] as const;
type Pestana = (typeof PESTANAS)[number]['id'];

type Accion = 'crear' | 'editar' | 'activar' | 'desactivar' | 'eliminar';

const MENSAJE_OK: Readonly<Record<Accion, string>> = {
  crear: 'Variable creada',
  editar: 'Variable guardada',
  activar: 'Variable activada',
  desactivar: 'Variable desactivada',
  eliminar: 'Variable eliminada',
};

/** Configuración del formulario modal de nueva variable / edición. */
interface OpcionesFormulario {
  titulo: string;
  texto: string;
  okEtiqueta: string;
  estado: EstadoFormulario;
  /** Un problema que impide enviar (por ejemplo, «No hay cambios que guardar»), o `null`. */
  verificar?: (datos: CrearVariable) => string | null;
  enviar: (datos: CrearVariable) => Promise<ResultadoEscritura>;
}

/**
 * Pantalla del catálogo de variables (solo Admin): listado con buscador y filtro por diccionario, switch
 * activa/inactiva que guarda al instante, y alta, edición y eliminación en modal. Es independiente de los filtros de
 * la configuración. Los textos de las fichas se muestran como texto: Angular los escapa.
 */
@Component({
  selector: 'app-variables',
  imports: [LimitesBarras, UiEmpty, UiSelect, UiSwitch, UiTag],
  providers: [VariablesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './variables.html',
  host: { class: 'block' },
})
export class Variables {
  protected readonly store = inject(VariablesStore);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  protected readonly pestanas = PESTANAS;
  protected readonly pestana = signal<Pestana>('variables');
  protected readonly opcionesDiccionario = OPCIONES_DICCIONARIO;
  protected readonly etiquetaTipo = ETIQUETA_TIPO;
  /** Un 403 dejó un aviso fijo en pantalla (además del aviso general del interceptor). */
  protected readonly sinPermiso = signal(false);

  protected readonly textoConteo = computed(() => {
    if (this.store.error() || (this.store.cargando() && this.store.items().length === 0)) {
      return '';
    }
    const n = this.store.items().length;
    return n === 1 ? '1 variable' : `${n} variables`;
  });

  /** Flechas, Inicio y Fin (patrón tabs): activan la pestaña vecina y le pasan el foco. */
  protected tecla(evento: KeyboardEvent): void {
    const n = PESTANAS.length;
    const actual = PESTANAS.findIndex((p) => p.id === this.pestana());
    const destino =
      evento.key === 'ArrowRight'
        ? (actual + 1) % n
        : evento.key === 'ArrowLeft'
          ? (actual - 1 + n) % n
          : evento.key === 'Home'
            ? 0
            : evento.key === 'End'
              ? n - 1
              : -1;
    if (destino < 0) return;
    evento.preventDefault();
    this.pestana.set(PESTANAS[destino]?.id ?? 'variables');
    const tabs = (evento.currentTarget as HTMLElement).parentElement?.querySelectorAll<HTMLElement>('[role="tab"]');
    tabs?.[destino]?.focus();
  }

  protected buscar(evento: Event): void {
    this.store.buscar((evento.target as HTMLInputElement).value);
  }

  /** «Nueva variable»: el modal valida con el esquema y, si la API rechaza el código, vuelve a abrirse con el error. */
  protected async nueva(): Promise<void> {
    const resultado = await this.abrirFormulario({
      titulo: 'Nueva variable',
      texto: 'Agrega una ficha al catálogo. El cambio queda registrado en la auditoría.',
      okEtiqueta: 'Crear',
      estado: new EstadoFormulario(),
      enviar: (datos) => this.store.crear(datos),
    });
    this.avisar(resultado, 'crear');
  }

  protected async editar(variable: Variable): Promise<void> {
    const resultado = await this.abrirFormulario({
      titulo: 'Editar variable',
      texto: 'Cambia los datos de la ficha. El cambio queda registrado en la auditoría.',
      okEtiqueta: 'Guardar',
      estado: EstadoFormulario.desde(variable),
      verificar: (datos) =>
        Object.keys(diferencias(variable, datos)).length === 0 ? 'No hay cambios que guardar.' : null,
      enviar: (datos) => this.store.editar(variable, diferencias(variable, datos)),
    });
    this.avisar(resultado, 'editar');
  }

  /** El switch guarda al instante con la versión de la ficha. */
  protected async alternar(variable: Variable, activa: boolean): Promise<void> {
    if (activa === variable.activa) {
      return;
    }
    const resultado = await this.store.alternarActiva(variable, activa);
    this.avisar(resultado, activa ? 'activar' : 'desactivar');
  }

  protected async eliminar(variable: Variable): Promise<void> {
    const confirmado = await this.modal.abrir({
      titulo: 'Eliminar variable',
      texto: `¿Eliminar <b>${escaparHtml(variable.codigo)}</b> (${escaparHtml(variable.nombre)}) del catálogo? El cambio queda registrado en la auditoría.`,
      okEtiqueta: 'Eliminar',
      peligro: true,
      comentario: false,
    });
    if (confirmado) {
      this.avisar(await this.store.eliminar(variable), 'eliminar');
    }
  }

  /**
   * Abre el formulario y envía lo confirmado. Si la API rechaza un campo (400, por ejemplo código duplicado), deja el
   * mensaje en ese campo y abre el modal otra vez con lo escrito. Devuelve `null` si se cancela.
   */
  private async abrirFormulario(o: OpcionesFormulario): Promise<ResultadoEscritura | null> {
    for (;;) {
      const captura: { datos: CrearVariable | null } = { datos: null };
      const respuesta = await this.modal.abrir({
        titulo: o.titulo,
        texto: o.texto,
        contenido: VariableForm,
        entradas: { estado: o.estado },
        comentario: false,
        okEtiqueta: o.okEtiqueta,
        alConfirmar: () => {
          const r = validarFormulario(o.estado.valores());
          if (!r.ok) {
            o.estado.errores.set(r.errores);
            return false;
          }
          const problema = o.verificar?.(r.datos) ?? null;
          if (problema) {
            o.estado.errores.set({});
            o.estado.general.set(problema);
            return false;
          }
          captura.datos = r.datos;
          return true;
        },
      });
      if (!respuesta || !captura.datos) {
        return null;
      }
      const resultado = await o.enviar(captura.datos);
      if (resultado.tipo !== 'validacion') {
        return resultado;
      }
      o.estado.errores.set(resultado.errores);
      o.estado.general.set(resultado.general);
    }
  }

  /** Aviso según el resultado de una escritura (`null`: se canceló el formulario). */
  private avisar(resultado: ResultadoEscritura | null, accion: Accion): void {
    if (resultado === null) {
      return;
    }
    switch (resultado.tipo) {
      case 'ok':
        this.sinPermiso.set(false);
        this.toast.mostrar(MENSAJE_OK[accion]);
        break;
      case 'conflicto':
        this.toast.mostrar(
          resultado.servidor
            ? 'La variable cambió: otro administrador la modificó. Se cargó la versión actual; revisa y vuelve a intentar.'
            : 'La variable cambió: otro administrador la eliminó. Ya no está en el catálogo.',
        );
        break;
      case 'sinPermiso':
        this.sinPermiso.set(true);
        break;
      case 'noEncontrada':
        this.toast.mostrar('La variable ya no existe en el catálogo. Se actualizó la lista.');
        break;
      case 'validacion':
        this.toast.mostrar(resultado.general ?? 'Los datos de la variable no son válidos.');
        break;
      case 'error':
        this.toast.mostrar('No se pudo guardar el cambio. Inténtalo de nuevo.');
        break;
    }
  }
}
