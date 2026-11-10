import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { DevTokenRequestSchema, type DevTokenRespuesta } from '@originacion/contracts';
import { createZodDto } from '../common/zod/index.js';
import { Public } from './decoradores.js';
import { DevTokenHabilitadoGuard } from './dev-token.guard.js';
import { DevTokenService } from './dev-token.service.js';

class DevTokenRequestDto extends createZodDto(DevTokenRequestSchema) {}

/** `POST /dev/token`: login de desarrollo. Público, pero solo existe con `AUTH_MODE=local` y fuera de producción. */
@Controller('dev')
export class DevTokenController {
  constructor(private readonly devToken: DevTokenService) {}

  @Public()
  @UseGuards(DevTokenHabilitadoGuard)
  @Post('token')
  @HttpCode(200)
  emitir(@Body() cuerpo: DevTokenRequestDto): Promise<DevTokenRespuesta> {
    return this.devToken.emitir(cuerpo.correo);
  }
}
