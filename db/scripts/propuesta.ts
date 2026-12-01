import { crearCliente, leerConfiguracion, leerPublicacion, log } from './cliente.ts';
import { publicarPropuesta } from './publicar-propuesta.ts';

/** `npm run db:propuesta`: publica la configuración actual del mantenedor en el schema de publicación (`PUBLICACION_SCHEMA`, por defecto `mantenedor_propuesta`). */
const config = leerConfiguracion();
const spanner = crearCliente(config);

try {
  const base = spanner.instance(config.instancia).database(config.base);
  const opciones = leerPublicacion();
  const p = await publicarPropuesta(base, opciones);
  log(
    `Schema ${opciones.schema} publicado${opciones.excepciones ? '' : ' (sin excepciones: FEATURE_EXCEPCIONES no es true)'}:`,
  );
  log(`  reglas: ${p.reglas.length} (${p.reglas.filter((r) => r['estado_activo'] === true).length} activas)`);
  log(`  condiciones: ${p.condiciones.length}`);
  log(`  novedades: ${p.novedades.length}`);
  log(`  excepciones: ${p.excepciones.length}`);
  log(`  parámetros: ${p.parametros.length}`);
  log(`  control: ${p.control.length} tramo(s)`);
  if (p.observaciones.length > 0) {
    log('Observaciones:');
    for (const o of p.observaciones) log(`  - ${o}`);
  }
  await base.close();
} catch (error) {
  log(`Fallo la publicación: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  spanner.close();
}
