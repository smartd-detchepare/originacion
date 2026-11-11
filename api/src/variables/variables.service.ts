import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  CrearVariable,
  EditarVariable,
  EliminarVariableQuery,
  Usuario,
  Variable,
  VariableEliminadaRespuesta,
  VariableEscrituraRespuesta,
  VariablesQuery,
  VariablesRespuesta,
} from '@originacion/contracts';
import { AuditoriaService, type EntradaAuditoria } from '../auditoria/auditoria.service.js';
import type { AccionAuditoria } from '../auditoria/accion.js';
import { ConflictoVariableException } from '../common/errores-dominio.js';
import { ValidacionException } from '../common/zod/index.js';
import { ConfiguracionRepository } from '../configuracion/configuracion.repository.js';
import { SpannerService, type Tx } from '../spanner/index.js';
import { VariablesRepository, type DatosVariable, type FichaLeida } from './variables.repository.js';

/** Lo que va a `auditoria.antes/despues`: los campos de la ficha, sin versión ni autoría (esas ya van en la fila). */
const datosAuditoria = (d: DatosVariable): DatosVariable => ({
  codigo: d.codigo,
  nombre: d.nombre,
  diccionario: d.diccionario,
  tipo: d.tipo,
  descripcion: d.descripcion,
  activa: d.activa,
});

const CAMPOS = ['codigo', 'nombre', 'diccionario', 'tipo', 'descripcion', 'activa'] as const;

const NO_ENCONTRADA = { code: 'NO_ENCONTRADO', message: 'La variable no existe' };

/**
 * Catálogo de variables (solo Admin). Cada escritura va en UNA transacción: ficha, `lote_cambio` y `auditoria`.
 * No usa el bloqueo horario ni notifica a Teams (decisión de T7.1). Los errores (400, 404, 409) se lanzan dentro de la
 * transacción, así que hacen rollback y no dejan escrituras parciales. `runInTransaction` puede reintentar `fn`
 * si Spanner aborta (p. ej. dos altas del mismo código a la vez): `fn` no tiene efectos fuera de la transacción.
 */
@Injectable()
export class VariablesService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repositorio: VariablesRepository,
    private readonly configuracion: ConfiguracionRepository,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** `GET /variables`: fichas no eliminadas, activas e inactivas, por código. */
  async listar(consulta: VariablesQuery): Promise<VariablesRespuesta> {
    const texto = consulta.q?.toLowerCase();
    const items = await this.repositorio.listar({
      ...(consulta.diccionario !== undefined ? { diccionario: consulta.diccionario } : {}),
      ...(texto !== undefined && texto !== '' ? { texto } : {}),
    });
    return { items, total: items.length };
  }

  /** `POST /variables`: código repetido entre las fichas no eliminadas → 400. */
  async crear(usuario: Usuario, cuerpo: CrearVariable): Promise<VariableEscrituraRespuesta> {
    const id = randomUUID();
    const datos: DatosVariable = { ...cuerpo };
    const loteId = await this.spanner.runInTransaction(async (tx) => {
      await this.exigirCodigoLibre(tx, datos.codigo);
      await this.repositorio.insertar(tx, id, datos, usuario);
      return this.registrar(tx, usuario, {
        entidad: 'variable',
        entidadId: id,
        seccion: 'variables',
        accion: 'crear',
        antes: null,
        despues: datosAuditoria(datos),
        version: 1,
      });
    });
    return { variable: await this.releer(id), loteId };
  }

  /**
   * `PATCH /variables/:id`. Orden: existencia (404) → versión (409, con la ficha del servidor o null si ya fue
   * eliminada) → sin cambios (400) → código repetido (400) → escritura y auditoría. Solo cambia `activa` →
   * acción `activar`/`desactivar`; cualquier otro cambio → `editar`.
   */
  async editar(usuario: Usuario, id: string, cuerpo: EditarVariable): Promise<VariableEscrituraRespuesta> {
    const loteId = await this.spanner.runInTransaction(async (tx) => {
      const actual = this.exigirVersion(await this.repositorio.leer(id, tx), cuerpo.version);
      const antes = datosAuditoria(actual.variable);
      const datos: DatosVariable = {
        codigo: cuerpo.codigo ?? antes.codigo,
        nombre: cuerpo.nombre ?? antes.nombre,
        diccionario: cuerpo.diccionario ?? antes.diccionario,
        tipo: cuerpo.tipo ?? antes.tipo,
        descripcion: cuerpo.descripcion ?? antes.descripcion,
        activa: cuerpo.activa ?? antes.activa,
      };
      const cambiados = CAMPOS.filter((c) => datos[c] !== antes[c]);
      if (cambiados.length === 0) {
        throw new ValidacionException([{ ruta: '', mensaje: 'No hay cambios que guardar' }]);
      }
      if (datos.codigo.toLowerCase() !== antes.codigo.toLowerCase()) await this.exigirCodigoLibre(tx, datos.codigo, id);

      await this.repositorio.actualizar(tx, id, cuerpo.version, datos, usuario);
      const accion: AccionAuditoria =
        cambiados.length === 1 && cambiados[0] === 'activa' ? (datos.activa ? 'activar' : 'desactivar') : 'editar';
      return this.registrar(tx, usuario, {
        entidad: 'variable',
        entidadId: id,
        seccion: 'variables',
        accion,
        antes,
        despues: datosAuditoria(datos),
        version: actual.variable.version + 1,
      });
    });
    return { variable: await this.releer(id), loteId };
  }

  /** `DELETE /variables/:id?version=N`: borrado lógico (la fila queda con `eliminado_en`). */
  async eliminar(usuario: Usuario, id: string, consulta: EliminarVariableQuery): Promise<VariableEliminadaRespuesta> {
    const loteId = await this.spanner.runInTransaction(async (tx) => {
      const actual = this.exigirVersion(await this.repositorio.leer(id, tx), consulta.version);
      await this.repositorio.eliminar(tx, id, consulta.version, usuario);
      return this.registrar(tx, usuario, {
        entidad: 'variable',
        entidadId: id,
        seccion: 'variables',
        accion: 'eliminar',
        antes: datosAuditoria(actual.variable),
        despues: null,
        version: actual.variable.version + 1,
      });
    });
    return { id, loteId };
  }

  /** 404 si nunca existió; 409 si fue eliminada (`servidor: null`) o su versión cambió (`servidor`: la ficha actual). */
  private exigirVersion(ficha: FichaLeida | undefined, versionBase: number): FichaLeida {
    if (ficha === undefined) throw new NotFoundException(NO_ENCONTRADA);
    if (ficha.eliminada) throw new ConflictoVariableException(null);
    if (ficha.variable.version !== versionBase) throw new ConflictoVariableException(ficha.variable);
    return ficha;
  }

  private async exigirCodigoLibre(tx: Tx, codigo: string, exceptoId?: string): Promise<void> {
    if (await this.repositorio.codigoEnUso(tx, codigo, exceptoId)) {
      throw new ValidacionException([{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }]);
    }
  }

  /** Lote de una sola entrada. Las variables no suben la versión global de la configuración. */
  private async registrar(tx: Tx, usuario: Usuario, entrada: EntradaAuditoria): Promise<string> {
    return this.auditoria.registrar(tx, usuario, {
      configVersion: await this.configuracion.leerVersion(tx),
      entradas: [entrada],
    });
  }

  /** La ficha se relee después del commit: `actualizado_en` es PENDING_COMMIT_TIMESTAMP y no se puede leer antes. */
  private async releer(id: string): Promise<Variable> {
    const ficha = await this.repositorio.leer(id);
    if (ficha === undefined) throw new Error('La variable guardada no se pudo leer');
    return ficha.variable;
  }
}
