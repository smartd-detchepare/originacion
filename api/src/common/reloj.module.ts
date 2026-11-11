import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AppConfigService } from '../config/app-config.module.js';
import { Reloj, RelojSistema, resolverFakeNow } from './reloj.js';

/** Un único `Reloj` para toda la app (global): los servicios lo inyectan sin importar este módulo. */
@Global()
@Module({
  providers: [
    {
      provide: Reloj,
      inject: [ConfigService],
      // `FAKE_NOW` solo se respeta con NODE_ENV=development (ver `resolverFakeNow`).
      useFactory: (config: AppConfigService) =>
        new RelojSistema(resolverFakeNow(config.get('NODE_ENV'), config.get('FAKE_NOW'))),
    },
  ],
  exports: [Reloj],
})
export class RelojModule {}
