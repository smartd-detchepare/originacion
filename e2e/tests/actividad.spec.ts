import { expect, test, type Locator, type Page } from '@playwright/test';
import { ingresar } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

test.beforeEach(() => {
  reiniciarBase();
});

const conteo = (page: Page): Locator => page.locator('.detalle-cabecera .result-count');
const filas = (page: Page): Locator => page.locator('.tabla-actividad tbody tr');
/** Total del listado, leído de «Mostrando 1–15 de N». */
async function total(page: Page): Promise<number> {
  const texto = (await conteo(page).textContent()) ?? '';
  return Number(/de (\d+)$/.exec(texto.trim())?.[1]);
}

async function abrirActividad(page: Page): Promise<void> {
  await ingresar(page, 'Pedro Soto');
  await page.getByRole('link', { name: 'Registro de actividad' }).click();
  await expect(page).toHaveURL(/\/actividad$/);
  await expect(conteo(page)).toContainText(/Mostrando 1–15 de \d+/);
}

test('registro de actividad: paginación', async ({ page }) => {
  await abrirActividad(page);
  const n = await total(page);
  expect(n).toBeGreaterThan(15);
  await expect(filas(page)).toHaveCount(15);

  const paginacion = page.getByRole('navigation', { name: 'Paginación' });
  await expect(paginacion.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(paginacion.getByRole('button', { name: '1', exact: true })).toHaveAttribute('aria-current', 'page');

  await paginacion.getByRole('button', { name: 'Siguiente' }).click();
  await expect(conteo(page)).toContainText(`Mostrando 16–${Math.min(30, n)} de ${n}`);
  await expect(paginacion.getByRole('button', { name: '2', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(paginacion.getByRole('button', { name: 'Anterior' })).toBeEnabled();

  await paginacion.getByRole('button', { name: 'Anterior' }).click();
  await expect(conteo(page)).toContainText(`Mostrando 1–15 de ${n}`);
});

test('registro de actividad: filtros por usuario, sección y tipo', async ({ page }) => {
  await abrirActividad(page);
  const todos = await total(page);

  // Usuario: todas las filas son de ese usuario y el total baja.
  await page.getByLabel('Usuario').selectOption({ label: 'Luis Pérez' });
  await expect(conteo(page)).not.toContainText(`de ${todos}`);
  const porUsuario = await total(page);
  expect(porUsuario).toBeGreaterThan(0);
  expect(porUsuario).toBeLessThan(todos);
  for (const fila of await filas(page).all()) {
    await expect(fila.locator('td').nth(2)).toContainText('Luis Pérez');
  }

  // Sección (combinada con el usuario): solo filas de esa sección.
  await page.getByLabel('Sección').selectOption({ label: 'Restricciones' });
  await expect(conteo(page)).toContainText(/Mostrando/);
  await expect(async () => {
    expect(await total(page)).toBeLessThan(porUsuario);
  }).toPass();
  for (const fila of await filas(page).all()) {
    await expect(fila.locator('td').nth(4)).toHaveText('Restricciones');
    await expect(fila.locator('td').nth(2)).toContainText('Luis Pérez');
  }

  // Tipo: vuelve a todos los usuarios y secciones y deja solo inicios de sesión.
  await page.getByLabel('Usuario').selectOption({ label: 'Todos los usuarios' });
  await page.getByLabel('Sección').selectOption({ label: 'Todas las secciones' });
  await page.getByLabel('Tipo').selectOption({ label: 'Inicio de sesión' });
  await expect(async () => {
    expect(await total(page)).toBeLessThan(todos);
  }).toPass();
  for (const fila of await filas(page).all()) {
    await expect(fila.locator('td').nth(3)).toContainText('Inicio de sesión');
  }
});

test('registro de actividad: búsqueda y limpiar filtros', async ({ page }) => {
  await abrirActividad(page);
  const todos = await total(page);
  const buscador = page.getByLabel('Buscar en el detalle de la actividad');

  // Búsqueda que acierta: se parte de un texto que existe en la primera fila.
  const detalle = (
    (await filas(page).first().locator('td').nth(5).locator(':scope').innerText()).split('\n')[0] ?? ''
  ).trim();
  const termino = detalle.split(/\s+/).slice(0, 2).join(' ');
  await buscador.fill(termino);
  await expect(conteo(page)).toContainText(/Mostrando 1–\d+ de \d+/);
  await expect(filas(page).first()).toContainText(termino, { ignoreCase: true });
  expect(await total(page)).toBeLessThanOrEqual(todos);

  // Búsqueda sin resultados: estado vacío con "Limpiar filtros".
  await buscador.fill('zzzz-no-existe');
  await expect(page.getByText('No hay actividad que coincida con los filtros.')).toBeVisible();
  await expect(filas(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(buscador).toHaveValue('');
  await expect(conteo(page)).toContainText(`Mostrando 1–15 de ${todos}`);
});
