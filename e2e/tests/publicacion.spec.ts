import { expect, test } from '@playwright/test';
import { dialogo, ingresar, tarjeta, toast } from '../support/app.ts';
import { consultarBase, reiniciarBase } from '../support/base.ts';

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

test('un guardado publica la regla en el schema del proceso: versión nueva y valor nuevo', async ({ page }) => {
  // Ventana con monto: su «Monto tolerado» se traduce a condiciones `<= monto` (valor_corte), así que cambia la versión.
  const regla = 'r_cast_dir_cmf';
  const versionAntes = versionPublicada(regla);
  expect(versionAntes).toBe(1);

  await ingresar(page, 'Pedro Soto');
  await tarjeta(page, regla).getByRole('slider', { name: 'Monto tolerado' }).fill('100000');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await dialogo(page).getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(toast(page, '✓ 1 cambio guardado y registrado en auditoría')).toBeVisible();

  // La publicación subió en 1 versión y su condición sobre CMF_SDO_CAS_DIR_1 tiene el monto nuevo.
  expect(versionPublicada(regla)).toBe(versionAntes + 1);
  const condiciones = consultarBase<{ valor_corte: string; nombre_columna: string }>(
    `SELECT nombre_columna, valor_corte FROM ${PUBLICADO}.MANTENEDOR_REGLAS_CONDICION
     WHERE regla_id = '${regla}' AND version = ${versionAntes + 1} AND nombre_columna = 'CMF_SDO_CAS_DIR_1'`,
  );
  expect(condiciones).toEqual([{ nombre_columna: 'CMF_SDO_CAS_DIR_1', valor_corte: '100000' }]);
});

test('la pantalla marca las restricciones que no se publican al proceso', async ({ page }) => {
  await ingresar(page, 'Pedro Soto');
  await expect(tarjeta(page, 'r_reserva')).toContainText('No se publica al proceso');
  await expect(tarjeta(page, 'r_cast_dir_cmf')).not.toContainText('No se publica al proceso');
});
