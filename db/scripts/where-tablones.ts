import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { generarWhere, hoyISO } from '@originacion/contracts';
import { crearCliente, leerConfiguracion, leerPublicacion } from './cliente.ts';
import { leerParaWhere } from './filtro-sql.ts';

/**
 * `npm run db:where -- [--fecha AAAA-MM-DD] [--novedades] [--salida archivo.sql]`
 * Lee la configuración publicada en el schema de `PUBLICACION_SCHEMA` (por defecto `mantenedor_propuesta`) y escribe el WHERE para filtrar los tablones.
 * El SQL sale por la salida estándar (o al archivo de --salida); los avisos, por la salida de error.
 */

const AYUDA = `Uso: npm run db:where -- [opciones]

  --fecha AAAA-MM-DD   Fecha del proceso (por defecto, hoy en America/Santiago)
  --novedades          Agrega el filtro de novedades (compara con la carga anterior, alias ANT_<TABLA>)
  --salida ARCHIVO     Escribe el SQL en ARCHIVO en vez de la pantalla
  --ayuda              Muestra esta ayuda

Antes: npm run db:propuesta (publica la configuración actual en mantenedor_propuesta).`;

const { values } = parseArgs({
  options: {
    fecha: { type: 'string' },
    novedades: { type: 'boolean', default: false },
    salida: { type: 'string' },
    ayuda: { type: 'boolean', default: false },
  },
});

if (values.ayuda) {
  process.stdout.write(`${AYUDA}\n`);
  process.exit(0);
}

const fecha = values.fecha ?? hoyISO(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
  process.stderr.write(`Fecha inválida: ${fecha}. Formato AAAA-MM-DD.\n`);
  process.exit(1);
}

const config = leerConfiguracion();
const spanner = crearCliente(config);

try {
  const S = leerPublicacion().schema;
  const base = spanner.instance(config.instancia).database(config.base);
  const publicado = await leerParaWhere(base, S, fecha);
  await base.close();

  const { sql, avisos } = generarWhere({
    fecha,
    ...publicado,
    incluirNovedades: values.novedades,
  });

  if (values.salida) {
    writeFileSync(values.salida, sql);
    process.stderr.write(`SQL escrito en ${values.salida}\n`);
  } else {
    process.stdout.write(sql);
  }
  for (const a of avisos) process.stderr.write(`Aviso: ${a}\n`);
} catch (error) {
  process.stderr.write(`No se pudo generar el WHERE: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
} finally {
  spanner.close();
}
