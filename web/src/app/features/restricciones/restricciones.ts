import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { DataItem, ItemConfig } from '@originacion/contracts';
import { ModalService } from '../../shared/modal/modal.service';
import { UiEmpty } from '../../shared/ui/empty/ui-empty';
import { CategoriaFiltro, EstadoFiltro, UiFiltro } from '../../shared/ui/filtro/ui-filtro';
import { ProcesoMaestro } from '../../core/shell/proceso-maestro/proceso-maestro';
import { PublicacionApi } from '../../state/publicacion.api';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { coincide, estaActiva, SIN_FILTROS } from './filtros';
import { GRUPOS_RESTRICCION } from './grupos';
import { ReglasAplicadas } from './reglas-aplicadas/reglas-aplicadas';
import { reglasActivas } from './reglas';
import { TarjetaRegla } from './tarjeta-regla/tarjeta-regla';

const CLAVES_GRUPOS = GRUPOS_RESTRICCION.map((g) => g.clave);

/** Pantalla de restricciones: barra de filtros, "Ver reglas aplicadas" y las tarjetas agrupadas por categoría. */
@Component({
  selector: 'app-restricciones',
  imports: [UiFiltro, UiEmpty, TarjetaRegla],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './restricciones.html',
  styleUrl: './restricciones.scss',
  host: { class: 'block' },
})
export class Restricciones {
  private readonly store = inject(ConfiguracionStore);
  /** Con el proceso detenido la lista se atenúa y queda sin edición (como el prototipo). */
  protected readonly detenido = inject(ProcesoMaestro).detenido;
  private readonly modal = inject(ModalService);
  private readonly publicacion = inject(PublicacionApi);
  protected readonly cargada = this.store.cargada;
  /** Cambios de otros analistas sobre ítems que se editan, y contadores de destello de los ítems actualizados. */
  protected readonly remotos = this.store.remotos;
  protected readonly destellos = this.store.destellos;
  /** El Lector ve todo con los controles deshabilitados. */
  protected readonly soloLectura = computed(() => !this.store.puedeEditar());

  /** Ids de las restricciones que el proceso no aplica. Si la consulta falla, queda vacío (no se muestra el aviso). */
  protected readonly sinTraduccion = signal<ReadonlySet<string>>(new Set());

  constructor() {
    this.publicacion.sinTraduccion().then(
      (r) => this.sinTraduccion.set(new Set(r.ids)),
      () => undefined,
    );
  }

  protected readonly busqueda = signal(SIN_FILTROS.busqueda);
  protected readonly seleccion = signal<readonly string[] | null>(SIN_FILTROS.categorias);
  protected readonly estado = signal<EstadoFiltro>(SIN_FILTROS.estado);

  private readonly restricciones = computed(() => this.store.items().filter((i) => i.seccion === 'restricciones'));
  private readonly sucios = computed(() => new Set(this.store.dirtyIds()));
  private readonly datos = (item: ItemConfig): DataItem => this.store.draft()[item.id] ?? item.data;

  /** Categorías del filtro con sus conteos activas/total (sobre todas las reglas, sin filtrar). */
  protected readonly categorias = computed<readonly CategoriaFiltro[]>(() => {
    const todas = this.restricciones();
    return GRUPOS_RESTRICCION.map(({ clave, etiqueta }) => {
      const delGrupo = todas.filter((i) => i.grupo === clave);
      return {
        clave,
        etiqueta,
        activas: delGrupo.filter((i) => estaActiva(this.datos(i))).length,
        total: delGrupo.length,
      };
    });
  });

  protected readonly conteoActivas = computed(
    () => this.restricciones().filter((i) => estaActiva(this.datos(i))).length,
  );
  protected readonly total = computed(() => this.restricciones().length);
  protected readonly conteoReglas = computed(() => reglasActivas(this.restricciones(), this.store.draft()).length);

  private readonly visibles = computed(() => {
    const filtros = { busqueda: this.busqueda(), categorias: this.seleccion(), estado: this.estado() };
    return this.restricciones().filter((i) => coincide(i, this.datos(i), filtros, CLAVES_GRUPOS));
  });
  protected readonly mostrando = computed(() => this.visibles().length);

  /** Grupos con al menos una regla visible; "N de M activas" cuenta solo las tarjetas visibles (como el prototipo). */
  protected readonly grupos = computed(() =>
    GRUPOS_RESTRICCION.flatMap(({ clave, etiqueta }) => {
      const items = this.visibles().filter((i) => i.grupo === clave);
      return items.length
        ? [{ clave, etiqueta, items, activas: items.filter((i) => estaActiva(this.datos(i))).length }]
        : [];
    }),
  );

  /** Sin ninguna categoría elegida el vacío ofrece "Ver todas"; si no, "Limpiar filtros". */
  protected readonly sinCategorias = computed(() => this.seleccion()?.length === 0);

  protected datosDe(item: ItemConfig): DataItem {
    return this.datos(item);
  }

  protected esSucio(item: ItemConfig): boolean {
    return this.sucios().has(item.id);
  }

  protected editar(item: ItemConfig, data: DataItem): void {
    this.store.aplicar(item.id, data);
  }

  protected usarRemoto(item: ItemConfig): void {
    this.store.usarRemoto(item.id);
  }

  protected accionVacio(): void {
    if (this.sinCategorias()) {
      this.seleccion.set(null);
    } else {
      this.busqueda.set(SIN_FILTROS.busqueda);
      this.seleccion.set(SIN_FILTROS.categorias);
      this.estado.set(SIN_FILTROS.estado);
    }
  }

  /** Modal "Reglas aplicadas" (`showRules` del prototipo). */
  protected async verReglas(): Promise<void> {
    const n = this.conteoReglas();
    const hayCambios = this.restricciones().some((i) => this.sucios().has(i.id));
    await this.modal.abrir({
      titulo: 'Reglas aplicadas',
      texto: `Se excluye el RUT si cumple ${n === 1 ? 'esta <b>condición</b>' : `alguna de estas <b>${n} condiciones</b>`}.${
        hayCambios ? ' Incluye los cambios que aún no guardas.' : ''
      }`,
      contenido: ReglasAplicadas,
      ancho: true,
      comentario: false,
      cancelar: false,
      okEtiqueta: 'Cerrar',
    });
  }
}
