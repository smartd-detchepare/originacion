import type { z } from 'zod';

/** Clase con el esquema Zod asociado; `ZodValidationPipe` la usa para validar `@Body()`, `@Query()` y `@Param()`. */
export interface ZodDtoClass<S extends z.ZodType> {
  new (): z.output<S>;
  readonly schema: S;
}

/** Crea una clase DTO a partir de un esquema Zod: sirve como tipo y como metadata para el pipe. */
export function createZodDto<S extends z.ZodType>(schema: S): ZodDtoClass<S> {
  class ZodDto {
    static readonly schema = schema;
  }
  return ZodDto as unknown as ZodDtoClass<S>;
}

/** Devuelve el esquema si `metatype` es un DTO creado con `createZodDto`. */
export function esquemaDeDto(metatype: unknown): z.ZodType | undefined {
  if (typeof metatype !== 'function') return undefined;
  const schema: unknown = (metatype as { schema?: unknown }).schema;
  return typeof (schema as { safeParse?: unknown } | undefined)?.safeParse === 'function'
    ? (schema as z.ZodType)
    : undefined;
}
