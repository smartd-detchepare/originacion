import { expect, test } from '@playwright/test';
import { dialogo, ingresar, tarjeta, toast } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';
import { diaAnterior, hoyEnSantiago } from '../support/entorno.ts';

test.beforeEach(() => {
  reiniciarBase();
});

test('editar una restricción y guardarla: modal antes → después, comentario, aviso y versión', async ({
  page,
  request,
}) => {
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

  // Y quedó en la auditoría con su comentario. Se consulta la API con un rango que cubre la fecha real del guardado:
  // la pantalla de actividad filtra por la fecha simulada (`FAKE_NOW`), que puede ser anterior a la real.
  const sesion = await request.post('/api/v1/dev/token', { data: { correo: 'pedro.soto@demo.local' } });
  const { token } = (await sesion.json()) as { token: string };
  const hoy = hoyEnSantiago();
  const actividad = await request.get('/api/v1/actividad', {
    headers: { authorization: `Bearer ${token}` },
    params: { tipo: 'cambio', desde: diaAnterior(hoy), hasta: hoy, tamano: 5 },
  });
  const { items } = (await actividad.json()) as { items: Array<{ comentario: string | null; version: number | null }> };
  expect(items[0]).toMatchObject({ comentario, version: 2 });
});
