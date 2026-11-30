import { Module, NotFoundException, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { DevTokenService } from '../auth/dev-token.service.js';
import { ConfiguracionModule } from '../configuracion/configuracion.module.js';
import { UsuariosController } from './usuarios.controller.js';
import { UsuariosRepository } from './usuarios.repository.js';
import { UsuariosService } from './usuarios.service.js';

@Module({
  imports: [AuthModule, AuditoriaModule, ConfiguracionModule],
  controllers: [UsuariosController],
  providers: [UsuariosService, UsuariosRepository],
})
export class UsuariosModule implements NestModule {
  constructor(private readonly devToken: DevTokenService) {}

  /** Los guards globales corren antes que los del controller: sin esto, en modo `entra` un request sin token daría 401 y no 404. */
  configure(consumidor: MiddlewareConsumer): void {
    consumidor
      .apply((_req: unknown, _res: unknown, siguiente: () => void) => {
        if (!this.devToken.habilitado) throw new NotFoundException();
        siguiente();
      })
      .forRoutes(UsuariosController);
  }
}
