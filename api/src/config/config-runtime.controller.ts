import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ConfigRuntime } from '@originacion/contracts';
import { Public } from '../auth/index.js';
import type { Env } from './env.schema.js';

/** `GET /config.json` (fuera del prefijo `api/v1`): configuración de runtime para Angular. Público. */
@Controller()
export class ConfigRuntimeController {
  constructor(private readonly config: ConfigService<Env, true>) {}

  @Public()
  @Get('config.json')
  configRuntime(): ConfigRuntime {
    return {
      authMode: this.config.get('AUTH_MODE', { infer: true }),
      clientId: this.config.get('AZURE_SPA_CLIENT_ID', { infer: true }),
      tenantId: this.config.get('AZURE_TENANT_ID', { infer: true }),
      scope: `${this.config.get('AZURE_API_AUDIENCE', { infer: true })}/access_as_user`,
      features: { excepciones: this.config.get('FEATURE_EXCEPCIONES', { infer: true }) },
      pollMs: this.config.get('POLL_MS', { infer: true }),
    };
  }
}
