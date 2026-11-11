import { Module } from '@nestjs/common';
import { PresenciaController } from './presencia.controller.js';
import { PresenciaRepository } from './presencia.repository.js';
import { PresenciaService } from './presencia.service.js';

@Module({
  controllers: [PresenciaController],
  providers: [PresenciaService, PresenciaRepository],
})
export class PresenciaModule {}
