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

  // Edición: la renta mínima baja de $2.100.000 a $1.500.000.
  await regla.getByRole('slider', { name: 'Renta mínima' }).fill('1500000');
  await expect(regla).toHaveClass(/dirty/);
  await expect(page.locator('.savebar')).toContainText('1 cambio sin guardar');

  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  const modal = dialogo(page);
  await expect(modal.getByRole('heading', { name: 'Guardar cambios' })).toBeVisible();
  await expect(modal).toContainText('Renta mínima prospecto');
  await expect(modal).toContainText(/2\.100\.000.*→.*1\.500\.000/);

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

test('Restricciones: 16 reglas en 4 grupos; las semanales son solo switch y no hay «Políticas y bloqueos»', async ({
  page,
}) => {
  await ingresar(page, 'Pedro Soto');
  await expect(page.locator('app-tarjeta-regla')).toHaveCount(16);
  await expect(page.getByRole('heading', { name: 'Políticas y bloqueos' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Perfil' })).toHaveCount(0);

  const semanales = ['r_mora_sem', 'r_venc_sem', 'r_cast_sem', 'r_venc_ind_sem', 'r_cast_ind_sem'];
  await expect(page.getByRole('heading', { name: 'CMF semanal' })).toBeVisible();
  for (const id of semanales) {
    const regla = tarjeta(page, id);
    await expect(regla.getByRole('switch')).toHaveCount(1);
    await expect(regla.getByRole('slider')).toHaveCount(0);
    await expect(regla.getByRole('button', { name: /Configurar columnas/ })).toHaveCount(0);
  }

  // La información técnica trae la condición de exclusión armada desde la definición.
  await expect(tarjeta(page, 'r_cast_int').locator('.info-pop')).toContainText(
    'Excluye si CAST_INT_1 > 0 o CAST_INT_2_6 > 0',
  );
});
