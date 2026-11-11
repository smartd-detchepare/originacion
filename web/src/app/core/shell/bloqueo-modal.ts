import { hh, type EstadoBloqueo } from '@originacion/contracts';
import { ModalService } from '../../shared/modal/modal.service';

/** Modal "Edición bloqueada" (`lockedModal` del prototipo): ante un 423 de la API o un intento con el bloqueo activo. */
export function abrirModalBloqueo(modal: ModalService, horario: Pick<EstadoBloqueo, 'a' | 'b'>) {
  return modal.abrir({
    titulo: 'Edición bloqueada',
    texto: `Entre las <b>${hh(horario.a)}</b> y las <b>${hh(horario.b)}</b> no se pueden guardar cambios porque el proceso diario está usando la configuración vigente. Tus cambios siguen en pantalla: podrás guardarlos desde las ${hh(horario.b)}.`,
    comentario: false,
    cancelar: false,
    okEtiqueta: 'Entendido',
  });
}
