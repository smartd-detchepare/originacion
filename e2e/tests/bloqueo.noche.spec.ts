import { expect, test } from '@playwright/test';
import { ingresar, tarjeta } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

// Proyecto «noche»: la API corre con FAKE_NOW dentro del bloqueo horario por defecto (23:00–04:00).

test.beforeEach(() => {
  reiniciarBase();
});

test('en horario bloqueado la pantalla queda en solo lectura', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');

  await expect(page.getByText('Edición bloqueada hasta las 04:00.')).toBeVisible();
  await expect(
    page.getByText(/Entre las 23:00 y las 04:00 el proceso diario usa la configuración vigente/),
  ).toBeVisible();

  const regla = tarjeta(page, 'r_renta_min');
  await expect(regla.getByRole('slider', { name: 'Renta mínima' })).toBeDisabled();
  await expect(regla.getByRole('switch', { name: 'Activar Renta mínima prospecto' })).toBeDisabled();
  await expect(page.locator('app-switch-maestro').getByRole('switch')).toBeDisabled();
  await expect(page.locator('.savebar')).toHaveAttribute('inert', '');
});

test('el servidor responde 423 al guardar en horario bloqueado y no escribe nada', async ({ page, request }) => {
  await ingresar(page, 'Pedro Soto');
  const { token } = (await (
    await request.post('/api/v1/dev/token', { data: { correo: 'pedro.soto@demo.local' } })
  ).json()) as {
    token: string;
  };
  const cabeceras = { authorization: `Bearer ${token}` };

  const antes = (await (await request.get('/api/v1/configuracion', { headers: cabeceras })).json()) as {
    configVersion: number;
    items: Array<{ id: string; version: number; data: unknown }>;
  };
  const item = antes.items.find((i) => i.id === 'r_renta_min');
  expect(item).toBeDefined();

  const respuesta = await request.post('/api/v1/configuracion/cambios', {
    headers: cabeceras,
    data: {
      comentario: 'intento en horario bloqueado',
      cambios: [{ id: 'r_renta_min', version: item?.version, data: { ...(item?.data as object), value: 1_500_000 } }],
    },
  });
  expect(respuesta.status()).toBe(423);
  expect(await respuesta.json()).toMatchObject({ code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4 });

  const despues = (await (await request.get('/api/v1/configuracion', { headers: cabeceras })).json()) as typeof antes;
  expect(despues.configVersion).toBe(antes.configVersion);
  expect(despues.items.find((i) => i.id === 'r_renta_min')).toEqual(item);
});
