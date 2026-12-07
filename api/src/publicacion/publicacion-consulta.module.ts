import { Module } from '@nestjs/common';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { PublicacionController } from './publicacion.controller.js';
import { PublicacionModule } from './publicacion.module.js';
import { SinTraduccionService } from './sin-traduccion.service.js';
import { WhereService } from './where.service.js';

/** Consultas de publicación. Va aparte de `PublicacionModule` porque `ConfiguracionModule` ya lo importa (evita el ciclo). */
@Module({
  imports: [ConfiguracionModule, PublicacionModule],
  controllers: [PublicacionController],
  providers: [SinTraduccionService, WhereService],
})
export class PublicacionConsultaModule {}
