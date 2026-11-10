import { crearCliente, leerConfiguracion, log } from './cliente.ts';

const config = leerConfiguracion();
const spanner = crearCliente(config);

try {
  const instancia = spanner.instance(config.instancia);
  const [instanciaExiste] = await instancia.exists();
  if (instanciaExiste) {
    log(`Instancia '${config.instancia}' ya existe.`);
  } else {
    const [, operacion] = await spanner.createInstance(config.instancia, {
      config: 'emulator-config',
      nodes: 1,
      displayName: config.instancia,
    });
    await operacion.promise();
    log(`Instancia '${config.instancia}' creada.`);
  }

  const base = instancia.database(config.base);
  const [baseExiste] = await base.exists();
  if (baseExiste) {
    log(`Base '${config.base}' ya existe.`);
  } else {
    const [, operacion] = await instancia.createDatabase(config.base);
    await operacion.promise();
    log(`Base '${config.base}' creada.`);
  }
  await base.close();
} catch (error) {
  log(
    `No se pudo preparar el emulador en ${config.emulador}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
} finally {
  spanner.close();
}
