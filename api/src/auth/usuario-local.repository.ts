import { Injectable } from '@nestjs/common';
import { RolSchema, type Rol } from '@originacion/contracts';
import { SpannerService } from '../spanner/index.js';

/** Usuario de la tabla `usuario` (login simulado). */
export interface UsuarioLocal {
  correo: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

/** Búsqueda por correo que usan `POST /dev/token` y el verificador local. Solo se invoca con `AUTH_MODE=local`. */
@Injectable()
export class UsuarioLocalRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** El usuario con ese correo (se normaliza a minúsculas), o `undefined` si no está registrado. */
  async buscar(correo: string): Promise<UsuarioLocal | undefined> {
    const [fila] = await this.spanner.consultar<{ correo: string; nombre: string; rol: string; activo: boolean }>(
      'SELECT correo, nombre, rol, activo FROM mantenedor_config.usuario WHERE correo = @correo',
      { correo: correo.trim().toLowerCase() },
    );
    if (fila === undefined) return undefined;
    const rol = RolSchema.safeParse(fila.rol);
    if (!rol.success) return undefined;
    return { correo: fila.correo, nombre: fila.nombre, rol: rol.data, activo: fila.activo };
  }
}
