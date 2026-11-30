import { signal } from '@angular/core';
import { CrearUsuarioSchema, type CrearUsuario, type Rol, type UsuarioRegistrado } from '@originacion/contracts';

export type CampoUsuario = 'correo' | 'nombre' | 'rol';
export type ErroresUsuario = Partial<Record<CampoUsuario, string>>;

const CAMPOS: readonly CampoUsuario[] = ['correo', 'nombre', 'rol'];

export const esCampoUsuario = (valor: unknown): valor is CampoUsuario =>
  typeof valor === 'string' && (CAMPOS as readonly string[]).includes(valor);

/** Lo que se escribe en la ficha de usuario. El llamador lo crea y lo lee al confirmar. */
export class EstadoFormulario {
  readonly correo = signal('');
  readonly nombre = signal('');
  readonly rol = signal<Rol>('Lector');
  readonly activo = signal(true);
  readonly errores = signal<ErroresUsuario>({});
  /** Error que no es de un campo (por ejemplo, «Debe quedar al menos un Admin activo»). */
  readonly general = signal<string | null>(null);

  /** `true` al editar: el correo se muestra pero no se cambia. */
  constructor(readonly edicion = false) {}

  static desde(u: UsuarioRegistrado): EstadoFormulario {
    const e = new EstadoFormulario(true);
    e.correo.set(u.correo);
    e.nombre.set(u.nombre);
    e.rol.set(u.rol);
    e.activo.set(u.activo);
    return e;
  }

  valores(): Readonly<Record<keyof CrearUsuario, unknown>> {
    return { correo: this.correo(), nombre: this.nombre(), rol: this.rol(), activo: this.activo() };
  }

  limpiarError(campo: CampoUsuario): void {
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

export type ResultadoValidacion = { ok: true; datos: CrearUsuario } | { ok: false; errores: ErroresUsuario };

/** Valida con el mismo esquema que la API (`CrearUsuarioSchema`); devuelve los datos ya recortados. */
export function validarFormulario(valores: Readonly<Record<keyof CrearUsuario, unknown>>): ResultadoValidacion {
  const r = CrearUsuarioSchema.safeParse(valores);
  if (r.success) {
    return { ok: true, datos: r.data };
  }
  const errores: ErroresUsuario = {};
  for (const issue of r.error.issues) {
    const campo = issue.path[0];
    if (esCampoUsuario(campo) && errores[campo] === undefined) {
      errores[campo] = issue.message;
    }
  }
  return { ok: false, errores };
}

/** Campos editables de `actual` que difieren de `datos` (lo que va en el `PATCH`). */
export function diferencias(
  actual: UsuarioRegistrado,
  datos: CrearUsuario,
): Partial<Pick<CrearUsuario, 'nombre' | 'rol' | 'activo'>> {
  const cambios: Partial<Pick<CrearUsuario, 'nombre' | 'rol' | 'activo'>> = {};
  if (datos.nombre !== actual.nombre) {
    cambios.nombre = datos.nombre;
  }
  if (datos.rol !== actual.rol) {
    cambios.rol = datos.rol;
  }
  if (datos.activo !== actual.activo) {
    cambios.activo = datos.activo;
  }
  return cambios;
}
