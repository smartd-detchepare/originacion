/** Parámetros del JWT de desarrollo (`AUTH_MODE=local`), compartidos por quien lo emite y quien lo verifica. */
export const ALGORITMO_LOCAL = 'HS256';
export const EMISOR_LOCAL = 'originacion-mantenedor-local';
export const DURACION_TOKEN_LOCAL = '8h';

export const claveLocal = (secreto: string): Uint8Array => new TextEncoder().encode(secreto);
