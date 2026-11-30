import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { hoyISO } from '@originacion/contracts';
import { crearCliente, leerConfiguracion, leerPublicacion } from './cliente.ts';
import {
  generarWhere,
  type FilaControl,
  type FilaExcepcion,
  type FilaNovedad,
  type FilaReglaVigente,
} from './where.ts';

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
  const consultar = async <T>(sql: string, params: Record<string, unknown> = {}): Promise<T[]> => {
    const [r] = await base.run({ sql, params, json: true });
    return r as T[];
  };

  const reglas = await consultar<FilaReglaVigente>(
    `SELECT v.regla_id, v.version, v.nombre, r.descripcion, v.tipo_regla, v.aplica_a, v.motivo_exclusion,
            v.efecto_oferta, v.condicion_id, v.nombre_tabla, v.nombre_columna, v.tipo_dato, v.operador,
            v.valor_corte, v.valor_corte_hasta, v.nulo_cumple
     FROM ${S}.V_REGLAS_VIGENTES AS v
     JOIN ${S}.MANTENEDOR_REGLAS_FILTRO AS r ON r.regla_id = v.regla_id AND r.version = v.version
     ORDER BY v.regla_id, v.condicion_id`,
  );
  const novedades = await consultar<FilaNovedad>(
    `SELECT n.nombre_tabla, n.nombre_columna, m.TIPO_DATO_BQ AS tipo_dato, n.tipo_novedad,
            CAST(n.monto_minimo AS STRING) AS monto_minimo, n.meses_minimos
     FROM ${S}.MANTENEDOR_NOVEDADES_FILTRO AS n
     LEFT JOIN ${S}.METADATA_TABLONES_ORIGINACION AS m
       ON m.NOMBRE_TABLA = n.nombre_tabla AND m.NOMBRE_COLUMNA = n.nombre_columna
     WHERE n.estado_activo
     ORDER BY n.nombre_tabla, n.nombre_columna`,
  );
  const excepciones = await consultar<FilaExcepcion>(
    `SELECT rut, decision, CAST(vigente_hasta AS STRING) AS vigente_hasta FROM ${S}.MANTENEDOR_EXCEPCION_RUT`,
  );
  const parametros = Object.fromEntries(
    (
      await consultar<{ parametro: string; valor: string }>(
        `SELECT parametro, valor FROM ${S}.MANTENEDOR_PARAMETROS_PROCESO`,
      )
    ).map((p) => [p.parametro, p.valor]),
  );
  const [control] = await consultar<FilaControl>(
    `SELECT CAST(fecha_desde AS STRING) AS fecha_desde, solicitar_pausa, tipo_envio, motivo_operacion
     FROM ${S}.MANTENEDOR_CONTROL_PAUSA
     WHERE fecha_desde <= CAST(@fecha AS DATE)
     ORDER BY fecha_desde DESC LIMIT 1`,
    { fecha },
  );
  await base.close();

  const { sql, avisos } = generarWhere({
    fecha,
    reglas,
    novedades,
    excepciones,
    parametros,
    control: control ?? null,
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
