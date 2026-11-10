import { Controller, Get } from '@nestjs/common';
import type { Health } from '@originacion/contracts';
import { Public } from '../auth/index.js';
import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Public()
  @Get()
  estado(): Promise<Health> {
    return this.health.estado();
  }
}
