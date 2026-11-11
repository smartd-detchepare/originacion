import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { DataItem, ItemConfig } from '@originacion/contracts';
import { AuthService } from '../../core/auth/auth.service';
import { UiEmpty } from '../../shared/ui/empty/ui-empty';
import { CategoriaFiltro, EstadoFiltro, UiFiltro } from '../../shared/ui/filtro/ui-filtro';
import { ProcesoMaestro } from '../../core/shell/proceso-maestro/proceso-maestro';
import { ConfiguracionStore } from '../../state/configuracion.store';
import { coincide, estaActiva, SIN_FILTROS } from '../restricciones/filtros';
import { agruparPorDiccionario, DICCIONARIOS } from './diccionarios';
import { FilaNovedad } from './fila-novedad/fila-novedad';

const CLAVES = DICCIONARIOS.map((d) => d.clave);

/** Pantalla de novedades: barra de filtros y una tabla con las variables agrupadas por diccionario. */
@Component({
  selector: 'app-novedades',
  imports: [UiFiltro, UiEmpty, FilaNovedad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './novedades.html',
  host: { class: 'block' },
})
export class Novedades {
  private readonly store = inject(ConfiguracionStore);
  /** Con el proceso detenido la lista se atenúa y queda sin edición (como el prototipo). */
  protected readonly detenido = inject(ProcesoMaestro).detenido;
  private readonly auth = inject(AuthService);
  protected readonly cargada = this.store.cargada;
  /** Cambios de otros analistas sobre ítems que se editan, y contadores de destello de los ítems actualizados. */
  protected readonly remotos = this.store.remotos;
  protected readonly destellos = this.store.destellos;
  /** El Lector ve todo con los controles deshabilitados. */
  protected readonly soloLectura = computed(() => !this.auth.puedeEditar());

  protected readonly busqueda = signal(SIN_FILTROS.busqueda);
  protected readonly seleccion = signal<readonly string[] | null>(SIN_FILTROS.categorias);
  protected readonly estado = signal<EstadoFiltro>(SIN_FILTROS.estado);

  private readonly novedades = computed(() => this.store.items().filter((i) => i.seccion === 'novedades'));
  private readonly sucios = computed(() => new Set(this.store.dirtyIds()));
  private readonly datos = (item: ItemConfig): DataItem => this.store.draft()[item.id] ?? item.data;

  /** Categorías del filtro: un diccionario con su descripción y conteo activas/total (sobre todas las variables). */
  protected readonly categorias = computed<readonly CategoriaFiltro[]>(() => {
    const todas = this.novedades();
    return DICCIONARIOS.map(({ clave, descripcion }) => {
      const delGrupo = todas.filter((i) => i.grupo === clave);
      return {
        clave,
        etiqueta: clave,
        sub: descripcion,
        activas: delGrupo.filter((i) => estaActiva(this.datos(i))).length,
        total: delGrupo.length,
      };
    });
  });

  protected readonly conteoActivas = computed(() => this.novedades().filter((i) => estaActiva(this.datos(i))).length);
  protected readonly total = computed(() => this.novedades().length);

  private readonly visibles = computed(() => {
    const filtros = { busqueda: this.busqueda(), categorias: this.seleccion(), estado: this.estado() };
    return this.novedades().filter((i) => coincide(i, this.datos(i), filtros, CLAVES));
  });
  protected readonly mostrando = computed(() => this.visibles().length);

  /** Diccionarios con al menos una variable visible; "N de M activas" cuenta solo las filas visibles. */
  protected readonly grupos = computed(() =>
    agruparPorDiccionario(this.visibles()).map((g) => ({
      ...g,
      activas: g.items.filter((i) => estaActiva(this.datos(i))).length,
    })),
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
}
