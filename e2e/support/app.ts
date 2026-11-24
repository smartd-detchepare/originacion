import { expect, type Locator, type Page } from '@playwright/test';

/** Entra por `/login-dev` con un usuario de demo (por nombre) y espera la pantalla de inicio. */
export async function ingresar(page: Page, nombre: string): Promise<void> {
  await page.goto('/login-dev');
  await page.getByRole('button', { name: new RegExp(nombre) }).click();
  await expect(page).toHaveURL(/\/restricciones$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** Tarjeta de un ítem de configuración (`data-item`). */
export const tarjeta = (page: Page, id: string): Locator => page.locator(`article[data-item="${id}"]`);

/** Diálogo modal abierto (CDK Dialog). */
export const dialogo = (page: Page): Locator => page.getByRole('dialog');

/** Aviso (toast) con ese texto. */
export const toast = (page: Page, texto: string | RegExp): Locator => page.locator('.toast', { hasText: texto });
