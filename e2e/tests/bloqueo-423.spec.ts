import { expect, test } from '@playwright/test';
import { dialogo, ingresar, tarjeta } from '../support/app.ts';
import { reiniciarBase } from '../support/base.ts';

test.beforeEach(() => {
  reiniciarBase();
});

// La interfaz bloquea la edición con la hora del servidor, así que un 423 real solo llega si el bloqueo empieza
// entre que el usuario edita y guarda. Aquí se simula esa carrera respondiendo 423 al guardado (lo único simulado).
test('un 423 al guardar muestra el modal "Edición bloqueada" y conserva los cambios en pantalla', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  await page.route('**/api/v1/configuracion/cambios', async (ruta) => {
    if (ruta.request().method() !== 'POST') return ruta.fallback();
    return ruta.fulfill({
      status: 423,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso: '2026-11-12T04:00:00-03:00' }),
    });
  });

  const regla = tarjeta(page, 'r_renta_min');
  await regla.getByRole('slider', { name: 'Renta mínima' }).fill('1500000');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await dialogo(page).getByRole('button', { name: 'Guardar', exact: true }).click();

  const bloqueo = dialogo(page);
  await expect(bloqueo.getByRole('heading', { name: 'Edición bloqueada' })).toBeVisible();
  await expect(bloqueo).toContainText('Tus cambios siguen en pantalla');
  await bloqueo.getByRole('button', { name: 'Entendido' }).click();

  await expect(bloqueo).toBeHidden();
  await expect(regla).toHaveClass(/dirty/);
  await expect(regla.getByRole('slider', { name: 'Renta mínima' })).toHaveValue('1500000');
});
