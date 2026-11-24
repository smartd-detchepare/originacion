import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

/**
 * Servidor estático del build de producción de la web para e2e, con proxy a la API (como `proxy.conf.json` en
 * desarrollo): `/api` y `/config.json` van a la API; el resto sale de la carpeta del build, con `index.html` de
 * respaldo para las rutas de Angular. Uso: `tsx servidor-web.ts <carpeta> <puerto> <puerto-api>`.
 */

const [carpeta, puertoWeb, puertoApi] = process.argv.slice(2);
if (!carpeta || !puertoWeb || !puertoApi) {
  process.stderr.write('Uso: servidor-web.ts <carpeta> <puerto> <puerto-api>\n');
  process.exit(2);
}
const raiz = resolve(carpeta);

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
};

function aApi(req: IncomingMessage, res: ServerResponse): void {
  const salida = request(
    { host: '127.0.0.1', port: Number(puertoApi), method: req.method, path: req.url, headers: req.headers },
    (respuesta) => {
      res.writeHead(respuesta.statusCode ?? 502, respuesta.headers);
      respuesta.pipe(res);
    },
  );
  salida.on('error', () => {
    res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('API no disponible');
  });
  req.pipe(salida);
}

function archivo(req: IncomingMessage, res: ServerResponse): void {
  const ruta = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/'));
  let destino = join(raiz, ruta);
  if (!destino.startsWith(raiz)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(destino) || statSync(destino).isDirectory()) {
    destino = join(raiz, 'index.html');
  }
  res.writeHead(200, {
    'content-type': TIPOS[extname(destino)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  createReadStream(destino).pipe(res);
}

createServer((req, res) => {
  const url = req.url ?? '/';
  if (url.startsWith('/api/') || url === '/config.json') aApi(req, res);
  else archivo(req, res);
}).listen(Number(puertoWeb), '127.0.0.1', () => {
  process.stdout.write(`web e2e en http://127.0.0.1:${puertoWeb} -> api :${puertoApi}\n`);
});
