import {
  CrearVariableSchema,
  type CrearVariable,
  type DiccionarioVariable,
  type TipoVariable,
  type Variable,
} from '@originacion/contracts';
import { signal } from '@angular/core';

export type CampoVariable = 'codigo' | 'nombre' | 'diccionario' | 'tipo' | 'descripcion';
export type ErroresVariable = Partial<Record<CampoVariable, string>>;

const CAMPOS: readonly CampoVariable[] = ['codigo', 'nombre', 'diccionario', 'tipo', 'descripcion'];

export const esCampoVariable = (valor: unknown): valor is CampoVariable =>
  typeof valor === 'string' && (CAMPOS as readonly string[]).includes(valor);

export const ETIQUETA_TIPO: Readonly<Record<TipoVariable, string>> = { literal: 'Literal', rango: 'Rango' };

/** Lo que el usuario escribe en el formulario de nueva variable / edición; el llamador lo crea y lo lee al confirmar. */
export class EstadoFormulario {
  readonly codigo = signal('');
  readonly nombre = signal('');
  readonly diccionario = signal<DiccionarioVariable>('BANCO');
  readonly tipo = signal<TipoVariable>('literal');
  readonly descripcion = signal('');
  readonly activa = signal(true);
  /** Error por campo (de la validación local o de la API). */
  readonly errores = signal<ErroresVariable>({});
  /** Error que no es de un campo (por ejemplo, «No hay cambios que guardar»). */
  readonly general = signal<string | null>(null);

  /** Estado inicial de la edición: los datos de la ficha. */
  static desde(v: Variable): EstadoFormulario {
    const e = new EstadoFormulario();
    e.codigo.set(v.codigo);
    e.nombre.set(v.nombre);
    e.diccionario.set(v.diccionario);
    e.tipo.set(v.tipo);
    e.descripcion.set(v.descripcion);
    e.activa.set(v.activa);
    return e;
  }

  valores(): Readonly<Record<keyof CrearVariable, unknown>> {
    return {
      codigo: this.codigo(),
      nombre: this.nombre(),
      diccionario: this.diccionario(),
      tipo: this.tipo(),
      descripcion: this.descripcion(),
      activa: this.activa(),
    };
  }

  /** Quita el error de un campo cuando el usuario lo vuelve a escribir. */
  limpiarError(campo: CampoVariable): void {
    this.general.set(null);
    if (this.errores()[campo] !== undefined) {
      this.errores.update((errores) => {
        const copia = { ...errores };
        delete copia[campo];
        return copia;
      });
    }
  }
}

export type ResultadoValidacion = { ok: true; datos: CrearVariable } | { ok: false; errores: ErroresVariable };

/** Valida el formulario con el mismo esquema que la API (`CrearVariableSchema`); devuelve los datos ya recortados. */
export function validarFormulario(valores: Readonly<Record<keyof CrearVariable, unknown>>): ResultadoValidacion {
  const r = CrearVariableSchema.safeParse(valores);
  if (r.success) {
    return { ok: true, datos: r.data };
  }
  const errores: ErroresVariable = {};
  for (const issue of r.error.issues) {
    const campo = issue.path[0];
    if (esCampoVariable(campo) && errores[campo] === undefined) {
      errores[campo] = issue.message;
    }
  }
  return { ok: false, errores };
}

/** Campos de `actual` que difieren de `datos` (lo que va en el `PATCH`). */
export function diferencias(actual: Variable, datos: CrearVariable): Partial<CrearVariable> {
  const cambios: Partial<CrearVariable> = {};
  if (datos.codigo !== actual.codigo) {
    cambios.codigo = datos.codigo;
  }
  if (datos.nombre !== actual.nombre) {
    cambios.nombre = datos.nombre;
  }
  if (datos.diccionario !== actual.diccionario) {
    cambios.diccionario = datos.diccionario;
  }
  if (datos.tipo !== actual.tipo) {
    cambios.tipo = datos.tipo;
  }
  if (datos.descripcion !== actual.descripcion) {
    cambios.descripcion = datos.descripcion;
  }
  if (datos.activa !== actual.activa) {
    cambios.activa = datos.activa;
  }
  return cambios;
}
