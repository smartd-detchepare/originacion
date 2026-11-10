import { Injectable } from '@nestjs/common';
import { SpannerService } from '../spanner/index.js';

@Injectable()
export class HealthRepository {
  constructor(private readonly spanner: SpannerService) {}

  /** `SELECT 1` a Spanner; lanza si la base no responde. */
  async ping(): Promise<void> {
    await this.spanner.consultar('SELECT 1 AS ok');
  }
}
