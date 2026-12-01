import { expect, test } from '@playwright/test';
import { dialogo, ingresar, tarjeta, toast } from '../support/app.ts';
import { consultarBase, reiniciarBase } from '../support/base.ts';
import { hoyEnSantiago } from '../support/entorno.ts';

/** Esquema publicado en la base de e2e (`PUBLICACION_SCHEMA` por defecto). */
const PUBLICADO = 'mantenedor_propuesta';

test.beforeEach(() => {
  reiniciarBase();
});

const versionPublicada = (regla: string): number => {
  const [fila] = consultarBase<{ v: number | null }>(
    `SELECT MAX(version) AS v FROM ${PUBLICADO}.MANTENEDOR_REGLAS_FILTRO WHERE regla_id = '${regla}'`,
  );
  return Number(fila?.v ?? 0);
};

/** Fecha `AAAA-MM-DD` de hoy + `dias` en la zona de negocio. */
const sumarDiasHoy = (dias: number): string => {
  const fecha = new Date(`${hoyEnSantiago()}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
};

test('detener el proceso solo admite una fecha de hoy a hoy + 7 días, sin «Indefinidamente»', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  const maestro = page.locator('app-switch-maestro');
  await expect(maestro.locator('.status-pill')).toContainText('ACTIVO');

  await maestro.locator('label.switch').click();
  const detener = dialogo(page);
  await expect(detener.getByRole('heading', { name: 'Detener proceso' })).toBeVisible();
  const fecha = detener.getByLabel('Detener hasta (risk-start)');
  await expect(fecha).toHaveAttribute('max', sumarDiasHoy(7));
  await expect(detener.getByRole('radio', { name: 'Indefinidamente' })).toHaveCount(0);
  await expect(detener).not.toContainText('Indefinidamente');

  await detener.getByRole('button', { name: 'Cancelar' }).click();
  await expect(detener).toBeHidden();
  await expect(maestro.locator('.status-pill')).toContainText('ACTIVO');
});

test('desmarcar una columna de una ventana publica la regla sin esa condición', async ({ page }) => {
  // «CMF_SDO_CAS_DIR_1» es una de las columnas que hoy se publica en `r_cast_dir_cmf` (ver publicacion.spec.ts).
  const regla = 'r_cast_dir_cmf';
  const columna = 'CMF_SDO_CAS_DIR_1';
  const versionAntes = versionPublicada(regla);

  await ingresar(page, 'Pedro Soto');
  const tarjetaRegla = tarjeta(page, regla);
  await expect(tarjetaRegla).not.toContainText('Ventana de observación');
  const casilla = tarjetaRegla.getByRole('checkbox', { name: columna, exact: true });
  await expect(casilla).toBeChecked();
  await casilla.uncheck();

  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await dialogo(page).getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(toast(page, '✓ 1 cambio guardado y registrado en auditoría')).toBeVisible();

  // Publicó una versión nueva y la condición de esa columna ya no está en ella.
  expect(versionPublicada(regla)).toBe(versionAntes + 1);
  const condiciones = consultarBase<{ nombre_columna: string }>(
    `SELECT nombre_columna FROM ${PUBLICADO}.MANTENEDOR_REGLAS_CONDICION
     WHERE regla_id = '${regla}' AND version = ${versionAntes + 1}`,
  );
  expect(condiciones.map((c) => c.nombre_columna)).not.toContain(columna);
});

test('un Editor no ve «Editar límites» en una barra', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  await expect(tarjeta(page, 'r_renta_min').getByRole('button', { name: 'Editar límites' })).toHaveCount(0);
});

test('Admin cambia el máximo de una barra; la barra llega al nuevo tope y queda guardado', async ({ page }) => {
  const regla = 'r_renta_min';
  await ingresar(page, 'Luis Pérez');
  const tarjetaRenta = tarjeta(page, regla);
  await tarjetaRenta.getByRole('button', { name: 'Editar límites' }).click();
  const maximo = tarjetaRenta.getByLabel('Máximo', { exact: true });
  await maximo.fill('10000000');
  await maximo.press('Enter');
  await tarjetaRenta.getByRole('button', { name: 'Listo' }).click();

  const barra = tarjetaRenta.getByRole('slider', { name: 'Renta mínima' });
  await expect(barra).toHaveAttribute('max', '10000000');
  await barra.fill('8000000');
  await expect(tarjetaRenta).toHaveClass(/dirty/);

  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await dialogo(page).getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(toast(page, '✓ 1 cambio guardado y registrado en auditoría')).toBeVisible();

  // Persistió: tras recargar la barra conserva su tope y su valor.
  await page.reload();
  const renta = tarjeta(page, regla).getByRole('slider', { name: 'Renta mínima' });
  await expect(renta).toHaveAttribute('max', '10000000');
  await expect(renta).toHaveValue('8000000');
});
