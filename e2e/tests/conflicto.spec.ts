import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { dialogo, ingresar, tarjeta, toast } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

const contextos: BrowserContext[] = [];

test.beforeEach(() => {
  reiniciarBase();
});

// Los contextos abiertos a mano se cierran antes del siguiente reinicio de la base: si no, sus sondeos siguen vivos.
test.afterEach(async () => {
  await Promise.all(contextos.splice(0).map((c) => c.close()));
});

const ID = 'r_renta_min';
const deslizador = (page: Page) => tarjeta(page, ID).getByRole('slider', { name: 'Renta mínima' });

/** Un usuario en su propio contexto de navegador (sesión y almacenamiento separados). */
async function abrirComo(browser: Browser, baseURL: string | undefined, nombre: string): Promise<Page> {
  const contexto = await browser.newContext({ baseURL, locale: 'es-CL', timezoneId: 'America/Santiago' });
  contextos.push(contexto);
  const page = await contexto.newPage();
  await ingresar(page, nombre);
  await expect(tarjeta(page, ID)).toContainText('v1 ·');
  return page;
}

async function guardar(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await dialogo(page).getByRole('button', { name: 'Guardar', exact: true }).click();
}

/** Pedro y Ana editan la misma renta mínima; Pedro guarda primero y Ana queda con el borrador en conflicto. */
async function prepararConflicto(browser: Browser, baseURL: string | undefined) {
  const pedro = await abrirComo(browser, baseURL, 'Pedro Soto');
  const ana = await abrirComo(browser, baseURL, 'Ana Rojas');

  await deslizador(pedro).fill('3000000');
  await deslizador(ana).fill('1500000');

  await guardar(pedro);
  await expect(toast(pedro, '✓ 1 cambio guardado y registrado en auditoría')).toBeVisible();
  await expect(tarjeta(pedro, ID)).toContainText('v2 · Pedro Soto');

  // El sondeo avisa a Ana sin pisar lo que está editando.
  await expect(ana.getByText('campo que estás editando fue modificado por otro analista')).toBeVisible();
  await expect(deslizador(ana)).toHaveValue('1500000');
  return { pedro, ana };
}

test('conflicto: Ana elige mantener el suyo y se guarda sobre la versión de Pedro', async ({ browser, baseURL }) => {
  const { ana } = await prepararConflicto(browser, baseURL);

  await guardar(ana);
  const conflicto = dialogo(ana);
  await expect(conflicto.getByRole('heading', { name: 'Conflicto de edición' })).toBeVisible();
  await expect(conflicto).toContainText('No se guardó nada todavía');
  const opciones = conflicto.getByRole('group', { name: 'Renta mínima prospecto' });
  await expect(opciones).toContainText('Mantener el mío');
  await expect(opciones).toContainText('Usar el de Pedro Soto');
  await expect(opciones.getByRole('radio', { name: /Mantener el mío/ })).toBeChecked();

  await conflicto.getByRole('button', { name: 'Resolver y guardar' }).click();
  await expect(toast(ana, '✓ 1 cambio guardado y registrado en auditoría')).toBeVisible();
  await expect(tarjeta(ana, ID)).toContainText('v3 · Ana Rojas');
  await expect(deslizador(ana)).toHaveValue('1500000');
  await expect(ana.getByText('fue modificado por otro analista')).toBeHidden();
});

test('conflicto: Ana elige el de Pedro y su borrador adopta la versión del servidor', async ({ browser, baseURL }) => {
  const { ana } = await prepararConflicto(browser, baseURL);

  await guardar(ana);
  const conflicto = dialogo(ana);
  await expect(conflicto.getByRole('heading', { name: 'Conflicto de edición' })).toBeVisible();
  await conflicto.getByRole('radio', { name: /Usar el de Pedro Soto/ }).check();
  await conflicto.getByRole('button', { name: 'Resolver y guardar' }).click();

  await expect(conflicto).toBeHidden();
  await expect(deslizador(ana)).toHaveValue('3000000');
  await expect(tarjeta(ana, ID)).not.toHaveClass(/dirty/);
  // Con el valor de Pedro no hay nada que guardar: la versión sigue siendo la 2.
  await expect(tarjeta(ana, ID)).toContainText('v2 · Pedro Soto');
});
