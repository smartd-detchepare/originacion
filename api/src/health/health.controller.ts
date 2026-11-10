import { Controller, Get } from '@nestjs/common';
import type { Health } from '@originacion/contracts';
import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  estado(): Promise<Health> {
    return this.health.estado();
  }
}
