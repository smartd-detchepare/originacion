import { Controller, Get } from '@nestjs/common';
import type { Health } from '@originacion/contracts';

@Controller('health')
export class HealthController {
  /** Por ahora sin Spanner (T2.2 agrega `SELECT 1`). */
  @Get()
  estado(): Health {
    return { status: 'ok', spanner: 'ok' };
  }
}
