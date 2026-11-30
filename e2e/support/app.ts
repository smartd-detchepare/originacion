import { expect, type Locator, type Page } from '@playwright/test';

/** Correos de los usuarios de demo (igual que `USUARIOS_DEMO` de contracts). */
const CORREOS_DEMO: Record<string, string> = {
  'Ana Rojas': 'ana.rojas@demo.local',
  'Pedro Soto': 'pedro.soto@demo.local',
  'Luis Pérez': 'luis.perez@demo.local',
  'Carla Muñoz': 'carla.munoz@demo.local',
};

/** Entra por `/login-dev` simulando Entra (botón de Microsoft y correo) y espera la pantalla de inicio. */
export async function ingresar(page: Page, nombre: string): Promise<void> {
  const correo = CORREOS_DEMO[nombre];
  if (!correo) {
    throw new Error(`Usuario de demo desconocido: ${nombre}`);
  }
  await page.goto('/login-dev');
  await page.getByRole('button', { name: 'Iniciar sesión con Microsoft' }).click();
  await page.getByLabel('Correo electrónico').fill(correo);
  await page.getByLabel('Correo electrónico').press('Enter');
  await expect(page).toHaveURL(/\/restricciones$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/** Tarjeta de un ítem de configuración (`data-item`). */
export const tarjeta = (page: Page, id: string): Locator => page.locator(`article[data-item="${id}"]`);

/** Diálogo modal abierto (CDK Dialog). */
export const dialogo = (page: Page): Locator => page.getByRole('dialog');

/** Aviso (toast) con ese texto. */
export const toast = (page: Page, texto: string | RegExp): Locator => page.locator('.toast', { hasText: texto });
