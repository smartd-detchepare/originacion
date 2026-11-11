import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { BASE_E2E, HORA_DIA, HORA_NOCHE, PUERTOS, SECRETO_JWT_E2E, ZONA, fakeNow } from './support/entorno.ts';

const raiz = resolve(import.meta.dirname, '..');

/** API de e2e: build de `tsc` en `e2e/.build/api`, base propia y `FAKE_NOW` fijo (solo vale con NODE_ENV=development). */
const api = (puerto: number, hora: string) => ({
  command: 'node e2e/.build/api/main.js',
  cwd: raiz,
  url: `http://127.0.0.1:${puerto}/api/v1/health`,
  reuseExistingServer: false,
  timeout: 60_000,
  env: {
    NODE_ENV: 'development',
    PORT: String(puerto),
    TZ_NEGOCIO: ZONA,
    SPANNER_EMULATOR_HOST: 'localhost:9010',
    GCP_PROJECT: 'smartd-local',
    SPANNER_INSTANCE: 'local',
    SPANNER_DATABASE: BASE_E2E,
    AUTH_MODE: 'local',
    DEV_JWT_SECRET: SECRETO_JWT_E2E,
    FEATURE_EXCEPCIONES: 'false',
    POLL_MS: '1000',
    FAKE_NOW: fakeNow(hora),
    TEAMS_WEBHOOK_URL: '',
    WEB_URL_BASE: '',
  },
});

const web = (puerto: number, puertoApi: number) => ({
  command: `node_modules/.bin/tsx e2e/scripts/servidor-web.ts e2e/.build/web/browser ${puerto} ${puertoApi}`,
  cwd: raiz,
  url: `http://127.0.0.1:${puerto}/`,
  reuseExistingServer: false,
  timeout: 30_000,
});

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  // Una sola base compartida y reiniciada entre pruebas: todo en serie.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: './playwright-report' }]],
  use: {
    ...devices['Desktop Chrome'],
    locale: 'es-CL',
    timezoneId: ZONA,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'dia',
      testIgnore: /\.noche\.spec\.ts$/,
      use: { baseURL: `http://127.0.0.1:${PUERTOS.webDia}` },
    },
    {
      name: 'noche',
      testMatch: /\.noche\.spec\.ts$/,
      use: { baseURL: `http://127.0.0.1:${PUERTOS.webNoche}` },
    },
  ],
  webServer: [
    api(PUERTOS.apiDia, HORA_DIA),
    api(PUERTOS.apiNoche, HORA_NOCHE),
    web(PUERTOS.webDia, PUERTOS.apiDia),
    web(PUERTOS.webNoche, PUERTOS.apiNoche),
  ],
});
