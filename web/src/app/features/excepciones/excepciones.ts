import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { fmtDate, fmtRut, fmtTs, TIPO_EXCEPCION_TXT } from '@originacion/contracts';
import { ModalService } from '../../shared/modal/modal.service';
import { ToastService } from '../../shared/toast/toast.service';
import { UiEmpty } from '../../shared/ui/empty/ui-empty';
import { UiPager } from '../../shared/ui/pager/ui-pager';
import { UiSegmented, type OpcionSegmentada } from '../../shared/ui/segmented/ui-segmented';
import { UiTag } from '../../shared/ui/tag/ui-tag';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { ExcepcionesStore, type FilaExcepcion } from '../../state/excepciones.store';
import { EstadoFormulario, ExcepcionForm } from './excepcion-form/excepcion-form';
import { validarAlta, validarEdicion } from './validacion';

/** Filas por página (`EX_PAGE` del prototipo). */
export const FILAS_POR_PAGINA = 10;

type FiltroTipo = 'all' | 'SIEMPRE' | 'NUNCA';

/** Quita puntos, guion y espacios: "12.345.678-5" → "123456785" (búsqueda por RUT). */
const soloRut = (s: string): string => s.replace(/[.\-\s]/g, '');

/**
 * Pantalla de excepciones por RUT (`exViewHTML` del prototipo): lista con estado vigente/vencida, agregar varios RUT
 * a la vez, quitar y editar. Los cambios quedan como borrador (se ven en la lista) hasta que se guardan con la
 * barra de guardado, igual que el resto de la configuración. Los valores de usuario (motivo, nombre) se muestran
 * como texto: Angular los escapa.
 */
@Component({
  selector: 'app-excepciones',
  imports: [UiSegmented, UiPager, UiTag, UiEmpty],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './excepciones.html',
  styleUrl: './excepciones.scss',
  host: { class: 'block' },
})
export class Excepciones {
  private readonly store = inject(ExcepcionesStore);
  private readonly configuracion = inject(ConfiguracionStore);
  private readonly modal = inject(ModalService);
  private readonly toast = inject(ToastService);

  protected readonly fmtRut = fmtRut;
  protected readonly fmtDate = fmtDate;
  protected readonly tipoTxt = TIPO_EXCEPCION_TXT;

  protected readonly cargada = this.store.cargada;
  protected readonly errorCarga = signal(false);
  /** El Lector y el horario de bloqueo dejan la lista solo para leer. */
  protected readonly soloLectura = computed(() => !this.configuracion.puedeEditar());

  protected readonly busqueda = signal('');
  protected readonly tipo = signal<FiltroTipo>('all');
  protected readonly pagina = signal(1);

  private readonly todas = this.store.filas;
  /** Cuántas hay por decisión, sin contar las que se quitarán (los contadores del control segmentado). */
  private readonly conteo = (t: FiltroTipo): number =>
    this.todas().filter((f) => f.st !== 'quitado' && (t === 'all' || f.tipo === t)).length;

  protected readonly opcionesTipo = computed<readonly OpcionSegmentada[]>(() => [
    { valor: 'all', etiqueta: 'Todas', contador: this.conteo('all') },
    { valor: 'SIEMPRE', etiqueta: 'Siempre a Experian', contador: this.conteo('SIEMPRE') },
    { valor: 'NUNCA', etiqueta: 'Nunca a Experian', contador: this.conteo('NUNCA') },
  ]);

  private readonly filtradas = computed(() => {
    const q = this.busqueda().trim().toLowerCase();
    const qd = soloRut(q);
    const tipo = this.tipo();
    return this.todas().filter(
      (f) =>
        (tipo === 'all' || f.tipo === tipo) &&
        (!q ||
          (qd !== '' && soloRut(f.rut).toLowerCase().includes(qd)) ||
          f.motivo.toLowerCase().includes(q) ||
          f.porNombre.toLowerCase().includes(q)),
    );
  });

  protected readonly paginas = computed(() => Math.max(1, Math.ceil(this.filtradas().length / FILAS_POR_PAGINA)));
  /** Página efectiva: si el filtro dejó menos páginas, la última. */
  protected readonly paginaActual = computed(() => Math.min(Math.max(1, this.pagina()), this.paginas()));
  protected readonly filas = computed(() => {
    const desde = (this.paginaActual() - 1) * FILAS_POR_PAGINA;
    return this.filtradas().slice(desde, desde + FILAS_POR_PAGINA);
  });

  protected readonly textoConteo = computed(() => {
    const total = this.filtradas().length;
    if (this.paginas() > 1) {
      const desde = (this.paginaActual() - 1) * FILAS_POR_PAGINA;
      return `Mostrando ${desde + 1}–${desde + this.filas().length} de ${total}`;
    }
    return `Mostrando ${total} de ${this.todas().length}`;
  });

  constructor() {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.errorCarga.set(false);
    try {
      await this.store.cargar();
    } catch {
      this.errorCarga.set(true);
    }
  }

  protected fecha(f: FilaExcepcion): string {
    return f.creadoEn === null ? 'Sin guardar' : fmtTs(Date.parse(f.creadoEn));
  }

  protected cambiarTipo(valor: string): void {
    this.tipo.set(valor as FiltroTipo);
    this.pagina.set(1);
  }

  protected buscar(evento: Event): void {
    this.busqueda.set((evento.target as HTMLInputElement).value);
    this.pagina.set(1);
  }

  protected limpiar(): void {
    this.busqueda.set('');
    this.tipo.set('all');
    this.pagina.set(1);
  }

  /** "Agregar" (`exOpen` y `exAdd`): el modal valida con el módulo 11 y sigue abierto mientras haya un error. */
  protected async agregar(): Promise<void> {
    const estado = new EstadoFormulario();
    const hoy = this.store.hoy();
    let alta: { ruts: readonly string[]; motivo: string; vigenteHasta: string | null } | null = null;
    const respuesta = await this.modal.abrir({
      titulo: 'Agregar RUT',
      texto:
        'Los RUT con excepción vigente se revisan antes de las restricciones y novedades, y su decisión manda sobre ellas.',
      contenido: ExcepcionForm,
      entradas: { estado, modo: 'agregar', minimo: hoy },
      comentario: false,
      okEtiqueta: 'Agregar',
      alConfirmar: () => {
        const r = validarAlta({
          texto: estado.rut(),
          motivo: estado.motivo(),
          hasta: estado.hasta(),
          hoy,
          existentes: this.store.existentes(),
        });
        if (!r.ok) {
          estado.error.set(r.error);
          return false;
        }
        alta = r;
        return true;
      },
    });
    if (!respuesta || !alta) {
      return;
    }
    const { ruts, motivo, vigenteHasta } = alta as {
      ruts: readonly string[];
      motivo: string;
      vigenteHasta: string | null;
    };
    this.store.agregar(ruts, { tipo: estado.tipo(), motivo, vigenteHasta });
    this.limpiar();
    this.toast.mostrar(
      `${ruts.length === 1 ? 'RUT agregado' : `${ruts.length} RUT agregados`} a la lista. Guarda los cambios para aplicarlos.`,
    );
  }

  /** "Editar": cambia la decisión, el motivo o la vigencia de un RUT (el RUT no se cambia). */
  protected async editar(fila: FilaExcepcion): Promise<void> {
    const estado = new EstadoFormulario();
    estado.tipo.set(fila.tipo);
    estado.motivo.set(fila.motivo);
    estado.hasta.set(fila.vigenteHasta ?? '');
    const hoy = this.store.hoy();
    let edicion: { motivo: string; vigenteHasta: string | null } | null = null;
    const respuesta = await this.modal.abrir({
      titulo: 'Editar RUT',
      texto: 'Cambia la decisión, el motivo o la vigencia. El cambio queda registrado en la auditoría al guardar.',
      contenido: ExcepcionForm,
      entradas: { estado, modo: 'editar', rutTexto: fmtRut(fila.rut) },
      comentario: false,
      okEtiqueta: 'Aceptar',
      alConfirmar: () => {
        const r = validarEdicion({
          motivo: estado.motivo(),
          hasta: estado.hasta(),
          hoy,
          hastaActual: fila.vigenteHasta,
        });
        if (!r.ok) {
          estado.error.set(r.error);
          return false;
        }
        edicion = r;
        return true;
      },
    });
    if (!respuesta || !edicion) {
      return;
    }
    const { motivo, vigenteHasta } = edicion as { motivo: string; vigenteHasta: string | null };
    this.store.editar(fila.rut, { tipo: estado.tipo(), motivo, vigenteHasta });
  }

  protected quitar(fila: FilaExcepcion): void {
    this.store.quitar(fila.rut);
  }

  protected deshacer(fila: FilaExcepcion): void {
    this.store.deshacer(fila.rut);
  }
}
