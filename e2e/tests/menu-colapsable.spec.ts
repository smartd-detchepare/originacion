import { expect, test } from '@playwright/test';
import { ingresar } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

test.beforeEach(() => {
  reiniciarBase();
});

test('colapsar el menú lateral, navegar con los íconos, ver el tooltip y recordar el estado', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await ingresar(page, 'Pedro Soto');
  const menu = page.locator('nav#menu-lateral');
  const colapsar = page.getByRole('button', { name: 'Colapsar menú lateral' });
  await expect(colapsar).toHaveAttribute('aria-expanded', 'true');
  const anchoExpandido = (await page.locator('aside.sidebar').boundingBox())?.width ?? 0;
  expect(anchoExpandido).toBeGreaterThan(200);

  await colapsar.click();
  const expandir = page.getByRole('button', { name: 'Expandir menú lateral' });
  await expect(expandir).toHaveAttribute('aria-expanded', 'false');
  await expect(async () => {
    expect((await page.locator('aside.sidebar').boundingBox())?.width ?? 0).toBeLessThan(100);
  }).toPass();

  // El enlace conserva su nombre accesible aunque el texto no se vea.
  const novedades = menu.getByRole('link', { name: 'Novedades' });
  await novedades.hover();
  // El globo aparece con una transición corta: se reintenta hasta que quede visible.
  await expect(async () => {
    const tooltip = await novedades.evaluate((a) => {
      const css = getComputedStyle(a, '::after');
      return { opacidad: css.opacity, contenido: css.content };
    });
    expect(tooltip.opacidad).toBe('1');
    expect(tooltip.contenido).toContain('Novedades');
  }).toPass();

  await novedades.click();
  await expect(page).toHaveURL(/\/novedades$/);
  await expect(novedades).toHaveAttribute('aria-current', 'page');

  // El estado se recuerda al recargar.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Expandir menú lateral' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('originacion.menuColapsado'))).toBe('true');

  await page.getByRole('button', { name: 'Expandir menú lateral' }).click();
  await expect(page.getByRole('button', { name: 'Colapsar menú lateral' })).toHaveAttribute('aria-expanded', 'true');
  await expect(async () => {
    expect((await page.locator('aside.sidebar').boundingBox())?.width ?? 0).toBeGreaterThan(200);
  }).toPass();
});
