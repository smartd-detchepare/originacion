import { expect, test } from '@playwright/test';
import { dialogo, ingresar, tarjeta, toast } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

test.beforeEach(() => {
  reiniciarBase();
});

test('editar una restricción y guardarla: modal antes → después, comentario, aviso y versión', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  const regla = tarjeta(page, 'r_renta_min');
  await expect(regla).toContainText('v1 ·');

  // Edición: la renta mínima baja de $2.200.000 a $1.500.000.
  await regla.getByRole('slider', { name: 'Renta mínima' }).fill('1500000');
  await expect(regla).toHaveClass(/dirty/);
  await expect(page.locator('.savebar')).toContainText('1 cambio sin guardar');

  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  const modal = dialogo(page);
  await expect(modal.getByRole('heading', { name: 'Guardar cambios' })).toBeVisible();
  await expect(modal).toContainText('Renta mínima prospecto');
  await expect(modal).toContainText(/2\.200\.000.*→.*1\.500\.000/);

  const comentario = 'Ajuste de renta mínima (e2e)';
  await modal.getByLabel('Comentario para auditoría (opcional)').fill(comentario);
  await modal.getByRole('button', { name: 'Guardar', exact: true }).click();

  await expect(toast(page, '✓ 1 cambio guardado y registrado en auditoría')).toBeVisible();
  await expect(modal).toBeHidden();
  await expect(regla).not.toHaveClass(/dirty/);
  await expect(regla).toContainText('v2 · Pedro Soto');
  await expect(page.locator('.savebar')).toHaveAttribute('inert', '');

  // Persistió en el servidor: tras recargar sigue el valor nuevo y la versión 2.
  await page.reload();
  await expect(tarjeta(page, 'r_renta_min').getByRole('slider', { name: 'Renta mínima' })).toHaveValue('1500000');
  await expect(tarjeta(page, 'r_renta_min')).toContainText('v2 · Pedro Soto');

  // Y quedó registrado en el registro de actividad con su comentario.
  await page.getByRole('link', { name: 'Registro de actividad' }).click();
  await expect(page.getByText(`“${comentario}”`).first()).toBeVisible();
});
