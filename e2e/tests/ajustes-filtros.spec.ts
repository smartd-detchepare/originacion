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
  // La tarjeta ya no tiene casillas: las columnas se configuran en el modal del engranaje.
  await expect(tarjetaRegla.getByRole('checkbox')).toHaveCount(0);

  await tarjetaRegla.getByRole('button', { name: 'Configurar columnas de Castigo Directo 60M' }).click();
  const modal = dialogo(page);
  await expect(modal.getByRole('heading', { name: 'Columnas que revisa' })).toBeVisible();
  // La descripción sale de la metadata (METADATA_TABLONES_ORIGINACION).
  await expect(modal.getByText('Saldo Castigado Directo CMF, monto, última disponible (cierre mensual)')).toBeVisible();
  const casilla = modal.getByRole('checkbox', { name: columna });
  await expect(casilla).toBeChecked();
  await casilla.uncheck();
  await modal.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(modal).toBeHidden();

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

test('desmarcar una columna de «Normalización» (solo switch) publica la regla sin esa condición', async ({ page }) => {
  const regla = 'r_norm';
  const columna = 'NORM_INT_1_3';
  const versionAntes = versionPublicada(regla);

  await ingresar(page, 'Pedro Soto');
  const tarjetaRegla = tarjeta(page, regla);
  await tarjetaRegla.getByRole('button', { name: 'Configurar columnas de Normalización, últimos 6 meses' }).click();
  const modal = dialogo(page);
  await expect(modal.getByRole('heading', { name: 'Columnas que revisa' })).toBeVisible();
  await expect(modal).toContainText('2 de 2 columnas activas');
  await modal.getByRole('checkbox', { name: columna }).uncheck();
  await expect(modal).toContainText('1 de 2 columnas activas');
  // La última columna marcada no se puede desmarcar.
  await expect(modal.getByRole('checkbox', { name: 'NORM_INT_4_6' })).toBeDisabled();
  await modal.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await expect(modal).toBeHidden();

  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await dialogo(page).getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(toast(page, '✓ 1 cambio guardado y registrado en auditoría')).toBeVisible();

  expect(versionPublicada(regla)).toBe(versionAntes + 1);
  const condiciones = consultarBase<{ nombre_columna: string }>(
    `SELECT nombre_columna FROM ${PUBLICADO}.MANTENEDOR_REGLAS_CONDICION
     WHERE regla_id = '${regla}' AND version = ${versionAntes + 1}`,
  );
  expect(condiciones.map((c) => c.nombre_columna)).toEqual(['NORM_INT_4_6']);

  // Recargar: la elección quedó guardada.
  await page.reload();
  await expect(tarjeta(page, regla)).toBeVisible();
  await tarjeta(page, regla)
    .getByRole('button', { name: 'Configurar columnas de Normalización, últimos 6 meses' })
    .click();
  await expect(dialogo(page)).toContainText('1 de 2 columnas activas');
});

test('un Editor no ve «Editar límites» en una barra', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  await expect(tarjeta(page, 'r_renta_min').getByRole('button', { name: 'Editar límites' })).toHaveCount(0);
});

test('Admin cambia el máximo de una barra desde el catálogo; Restricciones muestra el nuevo tope y queda guardado', async ({
  page,
}) => {
  const regla = 'r_renta_min';
  await ingresar(page, 'Luis Pérez');
  await expect(tarjeta(page, regla).getByRole('button', { name: 'Editar límites' })).toHaveCount(0);

  // Catálogo de variables (solo Admin), pestaña «Límites de barras».
  await page.goto('/variables');
  await page.getByRole('tab', { name: 'Límites de barras' }).click();
  await page.getByRole('button', { name: 'Editar límites de Nivel de Renta' }).click();
  const modal = dialogo(page);
  await modal.getByLabel('Máximo', { exact: true }).fill('10000000');
  await modal.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(toast(page, 'Límites guardados')).toBeVisible();

  // Restricciones: la barra llega al nuevo tope; se mueve y se guarda con la barra de cambios.
  await page.goto('/restricciones');
  const tarjetaRenta = tarjeta(page, regla);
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

test('el Catálogo de variables es de solo lectura: 388 columnas y el filtro por tablón CMF', async ({ page }) => {
  await ingresar(page, 'Luis Pérez');
  await page.goto('/variables');
  await expect(page.getByRole('tab', { name: 'Variables' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.result-count')).toHaveText('388 columnas');
  await expect(page.getByRole('button', { name: 'Nueva variable' })).toHaveCount(0);

  await page.getByLabel('Tablón').selectOption({ label: 'CMF (108)' });
  await expect(page.locator('.result-count')).toHaveText('108 de 388 columnas');
});

test('el Catálogo marca las columnas usadas en restricciones y novedades, y deja sin marca las que no se usan', async ({
  page,
}) => {
  await ingresar(page, 'Luis Pérez');
  await page.goto('/variables');
  const buscador = page.getByLabel('Buscar por columna o descripción');

  // CAST_INT_1 está en la restricción «Castigos internos, últimos 60 meses».
  await buscador.fill('CAST_INT_1');
  const usada = page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'CAST_INT_1', exact: true }) });
  await expect(usada).toHaveCount(1);
  await expect(usada.getByRole('cell').nth(2).locator('svg')).toHaveCount(1);
  await expect(usada.getByRole('cell').nth(2)).toContainText('Sí');

  // BCO_FECHA_PROCESO no está en ninguna regla.
  await buscador.fill('BCO_FECHA_PROCESO');
  const libre = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: 'BCO_FECHA_PROCESO', exact: true }) });
  await expect(libre).toHaveCount(1);
  await expect(libre.locator('svg')).toHaveCount(0);
  await expect(libre.getByRole('cell').nth(2)).toContainText('No');
  await expect(libre.getByRole('cell').nth(3)).toContainText('No');
});

test('el filtro «Uso» del Catálogo separa las columnas usadas de las que no', async ({ page }) => {
  await ingresar(page, 'Luis Pérez');
  await page.goto('/variables');
  const buscador = page.getByLabel('Buscar por columna o descripción');
  const fila = (columna: string) =>
    page.getByRole('row').filter({ has: page.getByRole('cell', { name: columna, exact: true }) });

  await page.getByLabel('Uso').selectOption({ label: 'Sin uso' });
  await buscador.fill('BCO_FECHA_PROCESO');
  await expect(fila('BCO_FECHA_PROCESO')).toHaveCount(1);
  await buscador.fill('CAST_INT_1');
  await expect(page.getByText('No hay columnas que coincidan con la búsqueda.')).toBeVisible();
  await expect(fila('CAST_INT_1')).toHaveCount(0);

  await page.getByLabel('Uso').selectOption({ label: 'En restricción' });
  await expect(fila('CAST_INT_1')).toHaveCount(1);
});

test('el Admin ve el SQL del filtro en «Reglas aplicadas» y el Editor no tiene el interruptor', async ({ page }) => {
  await ingresar(page, 'Luis Pérez');
  await page.getByRole('button', { name: /Ver reglas aplicadas/ }).click();
  const reglas = dialogo(page);
  await expect(reglas.getByRole('heading', { name: 'Reglas aplicadas' })).toBeVisible();
  await expect(reglas.getByLabel('SQL del filtro de restricciones')).toHaveCount(0);

  await reglas.locator('label.switch').click();
  const sql = reglas.getByLabel('SQL del filtro de restricciones');
  await expect(sql).toBeVisible();
  await expect(sql).toHaveValue(/WHERE/);
  await expect(sql).toHaveValue(/RTA_FINAL_MONTO/);
  await expect(sql).toHaveValue(/última configuración guardada/);
  await expect(
    reglas.getByText(/Es el WHERE de la última configuración guardada, generado el \d{2}-\d{2}-\d{4} \d{2}:\d{2}\./),
  ).toBeVisible();
  await expect(reglas.getByRole('button', { name: 'Copiar SQL' })).toBeVisible();
});

test('el Editor no ve «Ver SQL» en «Reglas aplicadas»', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  await page.getByRole('button', { name: /Ver reglas aplicadas/ }).click();
  const reglas = dialogo(page);
  await expect(reglas.getByRole('heading', { name: 'Reglas aplicadas' })).toBeVisible();
  await expect(reglas.getByRole('switch', { name: 'Ver SQL' })).toHaveCount(0);
});
