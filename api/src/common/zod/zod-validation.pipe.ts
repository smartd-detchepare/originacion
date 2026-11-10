import { Injectable, type ArgumentMetadata, type PipeTransform } from '@nestjs/common';
import { esquemaDeDto } from './create-zod-dto.js';
import { ValidacionException } from './validacion.exception.js';

/** Valida con Zod los parámetros cuyo tipo es un DTO de `createZodDto`; el resto pasa sin cambios. */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type === 'custom') return value;
    const schema = esquemaDeDto(metadata.metatype);
    if (!schema) return value;

    const resultado = schema.safeParse(value);
    if (resultado.success) return resultado.data;

    // Solo ruta y mensaje: nunca el valor recibido (puede contener un RUT).
    throw new ValidacionException(
      resultado.error.issues.map((i) => ({ ruta: i.path.map(String).join('.'), mensaje: i.message })),
    );
  }
}
