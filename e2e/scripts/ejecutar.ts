import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync } from 'node:fs';
import { connect } from 'node:net';
import { resolve } from 'node:path';
import { BASE_E2E } from '../support/entorno.ts';

/**
 * `npm run e2e`: prepara todo, corre Playwright y limpia.
 *  1. Emulador de Spanner: si ya responde en :9010 no se toca; si no, se levanta (y se detiene al terminar).
 *  2. Base propia `originacion-e2e` (se borra si quedó de antes): instancia, migraciones y seed con demo.
 *  3. Builds fuera de las carpetas de desarrollo: contracts, API (tsc a `e2e/.build/api`) y web de producción
 *     (`e2e/.build/web`). `E2E_SKIP_BUILD=1` reutiliza el build anterior.
 *  4. `playwright test` (levanta las dos APIs y las dos webs en puertos propios; ver `playwright.config.ts`).
 *  5. Borra la base de e2e. No toca :3000, :4200 ni la base de demo.
 */

const raiz = resolve(import.meta.dirname, '..', '..');
const bin = (nombre: string): string => resolve(raiz, 'node_modules', '.bin', nombre);
const escribir = (texto: string): void => void process.stdout.write(`[e2e] ${texto}\n`);
const entorno = { ...process.env, SPANNER_DATABASE: BASE_E2E, SPANNER_EMULATOR_HOST: 'localhost:9010' };

function puertoAbierto(puerto: number): Promise<boolean> {
  return new Promise((listo) => {
    const socket = connect({ host: '127.0.0.1', port: puerto });
    socket.once('connect', () => {
      socket.destroy();
      listo(true);
    });
    socket.once('error', () => listo(false));
  });
}

async function esperarPuerto(puerto: number, segundos: number): Promise<void> {
  const limite = Date.now() + segundos * 1000;
  while (Date.now() < limite) {
    if (await puertoAbierto(puerto)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`El puerto ${puerto} no respondió en ${segundos} s`);
}

function ejecutar(comando: string, args: string[], opciones: { env?: NodeJS.ProcessEnv } = {}): void {
  execFileSync(comando, args, { cwd: raiz, stdio: 'inherit', env: opciones.env ?? entorno });
}

let emuladorLevantado = false;
let hijo: ReturnType<typeof spawn> | null = null;

async function limpiar(): Promise<void> {
  try {
    execFileSync(bin('tsx'), [resolve(raiz, 'e2e', 'scripts', 'base.ts'), 'borrar'], {
      cwd: raiz,
      env: entorno,
      stdio: 'ignore',
    });
  } catch {
    escribir('No se pudo borrar la base de e2e (el emulador no responde).');
  }
  if (emuladorLevantado) {
    escribir('Deteniendo el emulador que levantó este script.');
    spawnSync('docker', ['compose', 'stop', 'spanner'], { cwd: raiz, stdio: 'ignore' });
  }
}

async function principal(): Promise<number> {
  if (await puertoAbierto(9010)) {
    escribir('Emulador ya en ejecución en :9010 (no se reinicia).');
  } else {
    escribir('Levantando el emulador de Spanner...');
    ejecutar('docker', ['compose', 'up', '-d', 'spanner']);
    emuladorLevantado = true;
    await esperarPuerto(9010, 90);
  }

  escribir(`Preparando la base '${BASE_E2E}'...`);
  execFileSync(bin('tsx'), [resolve(raiz, 'e2e', 'scripts', 'base.ts'), 'borrar'], {
    cwd: raiz,
    env: entorno,
    stdio: 'inherit',
  });
  const sembrado = { ...entorno, SEED_DEMO: 'true' };
  ejecutar(bin('tsx'), [resolve(raiz, 'db', 'scripts', 'setup-emulador.ts')]);
  ejecutar(bin('tsx'), [resolve(raiz, 'db', 'scripts', 'migrate.ts')]);
  ejecutar(bin('tsx'), [resolve(raiz, 'db', 'scripts', 'seed.ts'), '--reset'], { env: sembrado });

  if (process.env['E2E_SKIP_BUILD'] === '1') {
    escribir('E2E_SKIP_BUILD=1: se reutiliza el build anterior.');
  } else {
    escribir('Compilando contracts, API y web (producción)...');
    ejecutar('npm', ['-w', 'contracts', 'run', 'build']);
    ejecutar(bin('tsc'), ['-p', 'api/tsconfig.build.json', '--outDir', 'e2e/.build/api']);
    // `jose` vive en api/node_modules (no se eleva a la raíz): el build debe poder resolverlo desde su carpeta.
    const enlace = resolve(raiz, 'e2e', '.build', 'api', 'node_modules');
    if (!existsSync(enlace)) {
      mkdirSync(resolve(enlace, '..'), { recursive: true });
      symlinkSync(resolve(raiz, 'api', 'node_modules'), enlace, 'dir');
    }
    ejecutar('npm', ['-w', 'web', 'run', 'build', '--', '--output-path=../e2e/.build/web']);
  }

  escribir('Corriendo Playwright...');
  hijo = spawn(bin('playwright'), ['test', '--config', 'e2e/playwright.config.ts', ...process.argv.slice(2)], {
    cwd: raiz,
    stdio: 'inherit',
    env: entorno,
  });
  return new Promise((listo) => {
    hijo?.on('exit', (codigo) => listo(codigo ?? 1));
  });
}

for (const senal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(senal, () => {
    hijo?.kill(senal);
  });
}

let codigo = 1;
try {
  codigo = await principal();
} catch (error) {
  escribir(`Falló la preparación: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  await limpiar();
}
process.exit(codigo);
