import { crearCliente, leerConfiguracion, log } from './cliente.ts';
import { migrar } from './migrar.ts';

const config = leerConfiguracion();
const spanner = crearCliente(config);

try {
  const base = spanner.instance(config.instancia).database(config.base);
  const { aplicadas, yaAplicadas } = await migrar(base);
  for (const version of yaAplicadas) log(`= ${version} (ya aplicada)`);
  for (const version of aplicadas) log(`+ ${version} aplicada`);
  log(aplicadas.length === 0 ? 'Sin migraciones pendientes.' : `${aplicadas.length} migración(es) aplicada(s).`);
  await base.close();
} catch (error) {
  log(`Fallo la migración: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  spanner.close();
}
