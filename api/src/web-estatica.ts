import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NestExpressApplication } from '@nestjs/platform-express';

/** Build de Angular dentro de la imagen: `api/dist/public` (lo copia `npm run build`). */
export const RUTA_WEB = fileURLToPath(new URL('./public', import.meta.url));

/**
 * Sirve el build de Angular desde la propia API (imagen única) con fallback SPA a `index.html`.
 * No toca `/api/*` ni `/config.json` (los resuelven los controllers) ni los archivos con extensión que no existen (404).
 * Si no hay build (desarrollo con `ng serve`), no hace nada. Devuelve si quedó activo.
 *
 * Se usa `useStaticAssets` de `@nestjs/platform-express` en vez de `ServeStaticModule` para no sumar dependencias.
 */
export function servirWeb(app: NestExpressApplication, ruta: string = RUTA_WEB): boolean {
  const indice = join(ruta, 'index.html');
  if (!existsSync(indice)) return false;
  app.useStaticAssets(ruta, { index: false });
  app.use(
    (
      req: { method: string; path: string; accepts: (t: string) => unknown },
      res: { sendFile: (p: string, o: object) => void },
      next: () => void,
    ) => {
      const esLectura = req.method === 'GET' || req.method === 'HEAD';
      const esApi = req.path === '/api' || req.path.startsWith('/api/') || req.path === '/config.json';
      const tieneExtension = /\.[^/]+$/.test(req.path);
      if (!esLectura || esApi || tieneExtension || !req.accepts('html')) {
        next();
        return;
      }
      res.sendFile(indice, { headers: { 'Cache-Control': 'no-cache' } });
    },
  );
  return true;
}
