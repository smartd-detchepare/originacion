import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { CrearUsuario, UsuarioRegistrado } from '@originacion/contracts';
import { ModalService } from '../../shared/modal/modal.service';
import { ToastService } from '../../shared/toast/toast.service';
import { UiEmpty } from '../../shared/ui/empty/ui-empty';
import { UiTag } from '../../shared/ui/tag/ui-tag';
import { UsuarioForm } from './usuario-form/usuario-form';
import { EstadoFormulario, diferencias, validarFormulario } from './validacion';
import { UsuariosStore, type ResultadoEscritura } from './usuarios.store';

type Accion = 'crear' | 'editar';

const MENSAJE_OK: Readonly<Record<Accion, string>> = {
  crear: 'Usuario creado',
  editar: 'Usuario guardado',
};

interface OpcionesFormulario {
  titulo: string;
  texto: string;
  okEtiqueta: string;
  estado: EstadoFormulario;
  /** Un problema que impide enviar (por ejemplo, «No hay cambios que guardar»), o `null`. */
  verificar?: (datos: CrearUsuario) => string | null;
  enviar: (datos: CrearUsuario) => Promise<ResultadoEscritura>;
}

const MSG_ULTIMO_ADMIN = 'Debe quedar al menos un Admin activo.';
const MSG_CORREO_DUPLICADO = 'Ya existe un usuario con ese correo.';

/**
 * Pantalla de usuarios del ingreso simulado (solo Admin y solo `authMode` local; temporal mientras no haya Entra):
 * listado con buscador y alta y edición (nombre, rol, activo) en modal. Los textos se muestran como texto.
 */
@Component({
  selector: 'app-usuarios',
  imports: [UiEmpty, UiTag],
  providers: [UsuariosStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './usuarios.html',
  host: { class: 'block' },
})
export class Usuarios {
  protected readonly store = inject(UsuariosStore);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  /** Un 403 dejó un aviso fijo en pantalla (además del aviso general del interceptor). */
  protected readonly sinPermiso = signal(false);

  protected readonly textoConteo = computed(() => {
    if (this.store.error() || (this.store.cargando() && this.store.items().length === 0)) {
      return '';
    }
    const n = this.store.filtrados().length;
    return n === 1 ? '1 usuario' : `${n} usuarios`;
  });

  protected buscar(evento: Event): void {
    this.store.buscar((evento.target as HTMLInputElement).value);
  }

  protected async nuevo(): Promise<void> {
    const resultado = await this.abrirFormulario({
      titulo: 'Nuevo usuario',
      texto: 'Agrega un usuario de prueba para el ingreso simulado. El cambio queda registrado en la auditoría.',
      okEtiqueta: 'Crear',
      estado: new EstadoFormulario(),
      enviar: (datos) => this.store.crear(datos),
    });
    this.avisar(resultado, 'crear');
  }

  protected async editar(usuario: UsuarioRegistrado): Promise<void> {
    const resultado = await this.abrirFormulario({
      titulo: 'Editar usuario',
      texto: 'Cambia el nombre, el rol o el estado. El cambio queda registrado en la auditoría.',
      okEtiqueta: 'Guardar',
      estado: EstadoFormulario.desde(usuario),
      verificar: (datos) =>
        Object.keys(diferencias(usuario, datos)).length === 0 ? 'No hay cambios que guardar.' : null,
      enviar: (datos) => this.store.editar(usuario, diferencias(usuario, datos)),
    });
    this.avisar(resultado, 'editar');
  }

  /**
   * Abre el formulario y envía lo confirmado. Si la API rechaza un dato (400, correo duplicado o último Admin), deja
   * el mensaje en la ficha y la abre otra vez con lo escrito. Devuelve `null` si se cancela.
   */
  private async abrirFormulario(o: OpcionesFormulario): Promise<ResultadoEscritura | null> {
    for (;;) {
      const captura: { datos: CrearUsuario | null } = { datos: null };
      const respuesta = await this.modal.abrir({
        titulo: o.titulo,
        texto: o.texto,
        contenido: UsuarioForm,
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
      if (resultado.tipo === 'validacion') {
        o.estado.errores.set(resultado.errores);
        o.estado.general.set(resultado.general);
      } else if (resultado.tipo === 'correoDuplicado') {
        o.estado.errores.set({ correo: MSG_CORREO_DUPLICADO });
        o.estado.general.set(null);
      } else if (resultado.tipo === 'ultimoAdmin') {
        o.estado.errores.set({});
        o.estado.general.set(MSG_ULTIMO_ADMIN);
      } else {
        return resultado;
      }
    }
  }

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
          'El usuario cambió: otro administrador lo modificó. Se cargó la versión actual; revisa y vuelve a intentar.',
        );
        break;
      case 'sinPermiso':
        this.sinPermiso.set(true);
        break;
      case 'noEncontrado':
        this.toast.mostrar('El usuario ya no existe. Se actualizó la lista.');
        break;
      case 'error':
        this.toast.mostrar('No se pudo guardar el cambio. Inténtalo de nuevo.');
        break;
      default:
        break;
    }
  }
}
