import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Usuario } from '@originacion/contracts';
import { SpannerService } from '../spanner/index.js';
import { SesionRepository } from './sesion.repository.js';

@Injectable()
export class SesionService {
  constructor(
    private readonly spanner: SpannerService,
    private readonly repo: SesionRepository,
  ) {}

  /** Registra el inicio de sesión del usuario autenticado en `sesion_log`. */
  async registrar(usuario: Usuario): Promise<void> {
    const sesion = { id: randomUUID(), usuario: usuario.correo, usuarioNombre: usuario.nombre };
    await this.spanner.runInTransaction((tx) => this.repo.registrar(tx, sesion));
  }
}
