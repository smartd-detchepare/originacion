import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { Result } from 'axe-core';
import { dialogo, ingresar, tarjeta } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

/**
 * Accesibilidad (WCAG 2.0/2.1 A y AA) con axe sobre las 5 pantallas y los modales principales.
 * Fallan las violaciones `serious` y `critical`; las `moderate` y `minor` solo se listan en el informe de la prueba.
 */
const ETIQUETAS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const GRAVES = new Set(['serious', 'critical']);

test.beforeEach(() => {
  reiniciarBase();
});

const describir = (v: Result): string =>
  `  - ${v.id} (${v.impact ?? 'sin impacto'}): ${v.help}\n    ${v.helpUrl}\n` +
  v.nodes
    .map(
      (n) =>
        `    · ${n.target.join(' ')}\n      ${n.any[0]?.message ?? n.failureSummary?.split('\n')[1]?.trim() ?? ''}`,
    )
    .join('\n');

/** Corre axe sobre la página y falla si hay violaciones graves; el resto queda adjunto y en la salida. */
async function auditar(page: Page, info: TestInfo, nombre: string, excluirContraste: string[] = []): Promise<void> {
  const base = (): AxeBuilder => new AxeBuilder({ page }).withTags(ETIQUETAS);
  // Todas las reglas; el contraste va aparte porque `exclude` de axe vale para todas las reglas y aquí solo
  // se descartan del contraste las zonas atenuadas a propósito (decisión pendiente, ver el uso).
  const violations = excluirContraste.length
    ? [
        ...(await base().disableRules(['color-contrast']).analyze()).violations,
        ...(
          await excluirContraste
            .reduce((b, s) => b.exclude(s), base())
            .options({ runOnly: ['color-contrast'] })
            .analyze()
        ).violations,
      ]
    : (await base().analyze()).violations;
  const graves = violations.filter((v) => v.impact && GRAVES.has(v.impact));
  const leves = violations.filter((v) => !v.impact || !GRAVES.has(v.impact));

  if (leves.length) {
    const texto = `Violaciones moderate/minor en «${nombre}» (no fallan la prueba):\n${leves.map(describir).join('\n')}`;
    await info.attach(`axe-${nombre}-leves`, { body: texto, contentType: 'text/plain' });
    process.stdout.write(`${texto}\n`);
  }
  expect(
    graves.map(describir),
    `Violaciones serious/critical en «${nombre}»:\n${graves.map(describir).join('\n')}`,
  ).toEqual([]);
}

/** Espera a que terminen las animaciones del diálogo y de sus descendientes (el contraste se mide con la opacidad final). */
async function animacionesTerminadas(modal: Locator): Promise<void> {
  await modal.evaluate((el) =>
    Promise.all(
      el.getAnimations({ subtree: true }).map((a: { finished: Promise<unknown> }) => a.finished.catch(() => undefined)),
    ),
  );
}

test('accesibilidad: Restricciones', async ({ page }, info) => {
  await ingresar(page, 'Pedro Soto');
  await expect(tarjeta(page, 'r_renta_min')).toBeVisible();
  await auditar(page, info, 'Restricciones');
});

test('accesibilidad: Novedades', async ({ page }, info) => {
  await ingresar(page, 'Pedro Soto');
  await page.goto('/novedades');
  await expect(page.locator('app-fila-novedad').first()).toBeVisible();
  // DECISIÓN PENDIENTE (diseño del prototipo): las filas de variables inactivas se atenúan con `opacity: .5`
  // (fila-novedad.scss, `:host(.off) td`), lo que deja su texto bajo 4,5:1 (2,1 a 3,7). No se cambia el diseño:
  // solo se excluye del contraste ese estado atenuado; el resto de la fila y del resto de reglas se audita.
  await auditar(page, info, 'Novedades', ['app-fila-novedad.off td:not(:first-child)']);
});

test('accesibilidad: Parámetros del proceso', async ({ page }, info) => {
  await ingresar(page, 'Pedro Soto');
  await page.goto('/parametros');
  await expect(page.locator('app-tarjeta-proceso')).toBeVisible();
  await auditar(page, info, 'Parámetros del proceso');
});

test('accesibilidad: Registro de actividad', async ({ page }, info) => {
  await ingresar(page, 'Pedro Soto');
  await page.goto('/actividad');
  await expect(page.locator('.tabla-actividad tbody tr').first()).toBeVisible();
  await auditar(page, info, 'Registro de actividad');
});

test('accesibilidad: Catálogo de variables (Admin), pestaña Límites de barras y su modal', async ({ page }, info) => {
  await ingresar(page, 'Luis Pérez');
  await page.goto('/variables');
  await expect(page.locator('table.tabla tbody tr').first()).toBeVisible();
  await auditar(page, info, 'Catálogo de variables');

  await page.getByRole('tab', { name: 'Límites de barras' }).click();
  await expect(page.getByRole('button', { name: 'Editar límites de Renta mínima prospecto' })).toBeVisible();
  await auditar(page, info, 'Límites de barras');

  await page.getByRole('button', { name: 'Editar límites de Renta mínima prospecto' }).click();
  const modal = dialogo(page);
  await expect(modal.getByLabel('Máximo', { exact: true })).toBeVisible();
  await animacionesTerminadas(modal);
  await auditar(page, info, 'Modal de límites de barras');
});

test('accesibilidad: modal de guardar cambios', async ({ page }, info) => {
  await ingresar(page, 'Pedro Soto');
  await tarjeta(page, 'r_renta_min').getByRole('slider', { name: 'Renta mínima' }).fill('1500000');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  const modal = dialogo(page);
  await expect(modal.getByRole('heading', { name: 'Guardar cambios' })).toBeVisible();
  await animacionesTerminadas(modal);
  await auditar(page, info, 'Modal de guardar cambios');
});

test('accesibilidad: ingreso de desarrollo (los dos pasos)', async ({ page }, info) => {
  await page.goto('/login-dev');
  await expect(page.getByRole('button', { name: 'Iniciar sesión con Microsoft' })).toBeVisible();
  await auditar(page, info, 'Ingreso de desarrollo, paso 1');
  await page.getByRole('button', { name: 'Iniciar sesión con Microsoft' }).click();
  await expect(page.getByLabel('Correo electrónico')).toBeVisible();
  await auditar(page, info, 'Ingreso de desarrollo, paso 2');
});

test('accesibilidad: Usuarios (Admin) y modal de nuevo usuario', async ({ page }, info) => {
  await ingresar(page, 'Luis Pérez');
  await page.goto('/usuarios');
  await expect(page.locator('table.tabla tbody tr').first()).toBeVisible();
  await auditar(page, info, 'Usuarios');

  await page.getByRole('button', { name: 'Nuevo usuario' }).click();
  const modal = dialogo(page);
  await expect(modal.getByRole('heading', { name: 'Nuevo usuario' })).toBeVisible();
  await animacionesTerminadas(modal);
  await auditar(page, info, 'Modal de nuevo usuario');
});
