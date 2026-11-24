import { expect, test } from '@playwright/test';
import { dialogo, ingresar, toast } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

test.beforeEach(() => {
  reiniciarBase();
});

test('detener y reactivar el proceso con el switch maestro', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  const maestro = page.locator('app-switch-maestro');
  const interruptor = maestro.getByRole('switch', { name: 'Estado del proceso diario de ofertas' });
  const estado = maestro.locator('.status-pill');
  await expect(estado).toContainText('ACTIVO');
  await expect(interruptor).toBeChecked();

  // Detener: modal con la duración (por omisión, hasta mañana), comentario y confirmación.
  await maestro.locator('label.switch').click();
  const detener = dialogo(page);
  await expect(detener.getByRole('heading', { name: 'Detener proceso' })).toBeVisible();
  await expect(detener.getByRole('radio', { name: 'Hasta una fecha' })).toBeChecked();
  await detener.getByRole('radio', { name: 'Indefinidamente' }).check();
  await detener.getByLabel('Comentario para auditoría (opcional)').fill('Detención de prueba e2e');
  await detener.getByRole('button', { name: 'Detener', exact: true }).click();

  await expect(toast(page, 'Proceso detenido indefinidamente')).toBeVisible();
  await expect(estado).toContainText('DETENIDO');
  await expect(interruptor).not.toBeChecked();
  await expect(page.getByText('Proceso detenido indefinidamente, hasta que se reactive')).toBeVisible();
  await expect(page.getByText('Detenido por Pedro Soto')).toBeVisible();

  // El estado persiste en el servidor.
  await page.reload();
  await expect(estado).toContainText('DETENIDO');

  // Reactivar.
  await maestro.locator('label.switch').click();
  const reactivar = dialogo(page);
  await expect(reactivar.getByRole('heading', { name: 'Reactivar proceso' })).toBeVisible();
  await reactivar.getByRole('button', { name: 'Reactivar', exact: true }).click();

  await expect(toast(page, 'Proceso reactivado')).toBeVisible();
  await expect(estado).toContainText('ACTIVO');
  await expect(interruptor).toBeChecked();
  await expect(page.getByText('Proceso detenido')).toBeHidden();
});

test('detener el proceso hasta una fecha muestra la fecha en el banner', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  const maestro = page.locator('app-switch-maestro');
  await maestro.locator('label.switch').click();
  const detener = dialogo(page);
  await detener.getByRole('button', { name: 'Detener', exact: true }).click();

  await expect(toast(page, /Proceso detenido hasta el \d{2}-\d{2}-\d{4}/)).toBeVisible();
  await expect(page.getByText(/Proceso detenido hasta el \d{2}-\d{2}-\d{4} \(risk-start\)/)).toBeVisible();
  await expect(maestro.locator('.status-pill')).toContainText('DETENIDO');
});
