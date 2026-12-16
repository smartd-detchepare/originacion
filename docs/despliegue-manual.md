# Despliegue manual (sin gcloud ni Docker en tu equipo)

Esta guía sirve para llevar el mantenedor a GCP cuando en tu equipo no puedes usar `gcloud` ni Docker. Se hace en dos partes: la base de datos (Spanner, desde la consola web) y la aplicación (Cloud Run). Se puede repetir cada vez que haya una versión nueva.

## 1. Preparar los archivos en tu Mac

Con el emulador de Spanner corriendo (`npm run emulador`; este paso necesita Docker solo en la máquina donde se prepara):

1. `npm run db:reset` deja la base del emulador con los datos actuales.
2. `npm run db:exportar-sql` genera en `entregables/spanner/`:
   - `01-ddl.sql`: crea todas las tablas, índices y la vista.
   - `02-datos.sql` (o `02-datos-parte-1.sql`, `-parte-2.sql`… si pasa de ~1 MB): carga los datos.
   - `03-datos-demo.sql`: datos de demostración (opcional).
3. `npm run db:verificar-sql` prueba esos archivos en una base temporal del emulador y compara los conteos. Debe terminar en `RESULTADO: OK`.
4. `npm run empaquetar` compila todo y deja en `entregables/cloud-run/`:
   - la carpeta `originacion-mantenedor/` (código compilado y un `Dockerfile` de solo ejecución);
   - `originacion-mantenedor-AAAAMMDD.zip`, que es lo que se entrega.

La carpeta `entregables/` no se sube a git.

## 2. Crear la base en Spanner (consola web)

1. En la consola de GCP abre **Spanner**. Si no existe, **Crear instancia** (nombre, región, capacidad). Anota el nombre.
2. Dentro de la instancia, **Crear base de datos**: nombre `originacion-config` (o el que corresponda), dialecto **GoogleSQL**, sin esquema. Anota el nombre.
3. Abre la base y entra a **Spanner Studio**.
4. Pega **todo** el contenido de `01-ddl.sql` y pulsa **Ejecutar**. Espera a que termine (puede tardar unos minutos).
5. Pega y ejecuta `02-datos.sql`. Si hay partes, ejecútalas en orden numérico, una por vez.
6. Solo si quieres datos de demostración: pega y ejecuta `03-datos-demo.sql`.
7. Comprueba con `SELECT COUNT(*) FROM mantenedor_config.filtro;`. En una base nueva debe dar 155 (16 restricciones y 139 novedades del BBP v1.2). Una base que venía de la carga anterior y se ajustó con las secciones 7 y 9 da 174: las 16 restricciones y las 3 novedades que salen quedan con `eliminado = true`.

**Schema de las tablas propias:** desde el 16-12-2026 las tablas del mantenedor (`filtro`, `auditoria`, `usuario`, etc.) viven en el schema `mantenedor_config` y `01-ddl.sql` lo crea. Una base cargada con el DDL anterior (tablas en el schema por defecto) no se migra: se borra y se carga de cero con los archivos nuevos.

**Si algo falla a mitad:** borra la base (Spanner → la base → **Eliminar base de datos**), créala de nuevo y repite desde el paso 4. No intentes seguir desde la mitad.

**Cargar definiciones y metadata sin Node:** `db/seed/sql/definiciones.sql` y `db/seed/sql/metadata-tablones.sql` están versionados en git. Se pegan en Spanner Studio después de `01-ddl.sql`. `definiciones.sql` usa `INSERT OR IGNORE`: solo inserta los filtros y parámetros que faltan y no pisa lo que ya existe, así que se puede volver a correr sin perder cambios.

**Migraciones futuras:** cuando haya un archivo nuevo `db/migrations/V00N__*.sql` (N mayor que las ya aplicadas), no se vuelve a pegar `01-ddl.sql`. Pega en Spanner Studio solo las sentencias de esa migración nueva y, después, un `INSERT INTO mantenedor_config.schema_migrations (version, aplicada_en) VALUES ('V00N__nombre', CURRENT_TIMESTAMP());`. Si la migración trae datos, entrégalos aparte como INSERT.

## 3. Cloud Run

Cloud Run **no recibe archivos sueltos: solo una imagen de contenedor**. Por eso el zip incluye un `Dockerfile`; alguien tiene que construir la imagen. Tres caminos:

**A. Cloud Shell (en el navegador, sin instalar nada).**
1. Abre Cloud Shell desde la consola de GCP.
2. Sube el zip (menú de tres puntos → **Subir**).
3. `unzip originacion-mantenedor-AAAAMMDD.zip && cd originacion-mantenedor`
4. `gcloud run deploy originacion-mantenedor --source . --region southamerica-west1 --service-account <cuenta>@<proyecto>.iam.gserviceaccount.com --no-allow-unauthenticated`
   (agrega las variables del punto 4, con `--set-env-vars` y `--set-secrets`).
   Ojo: con `--no-allow-unauthenticated` el navegador no puede abrir la app directamente; hace falta IAP (o el acceso que defina el equipo de red). Abrirla al público solo es aceptable con Entra, nunca con el login simulado.

   `--source` construye la imagen con Cloud Build: el proyecto necesita Cloud Build y Artifact Registry habilitados, y salida a `registry.npmjs.org` (o el proxy npm del banco) para `npm ci`.

**B. Equipo de plataforma o pipeline.** Entrega el zip. Ellos construyen la imagen con el `Dockerfile` incluido (Cloud Build, Docker o su pipeline) y la despliegan en Cloud Run.

**C. Consola de Cloud Run.** Cuando la imagen ya está en Artifact Registry: Cloud Run → servicio → **Editar e implementar nueva revisión** → «Implementar una revisión desde una imagen existente» → elegir la imagen.

## 4. Configuración del servicio

**Cuenta de servicio** del servicio de Cloud Run con el rol `roles/spanner.databaseUser` sobre la base.

**Variables de entorno** (las reglas reales están en `api/src/config/env.schema.ts`):

| Variable | Ambiente de desarrollo (login simulado) | Producción |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` |
| `AUTH_MODE` | `local` | `entra` |
| `DEV_JWT_SECRET` | desde Secret Manager, mínimo 16 caracteres | no se usa |
| `AZURE_TENANT_ID`, `AZURE_SPA_CLIENT_ID` | no se usan | obligatorias |
| `AZURE_API_AUDIENCE` | no se usa | opcional (por defecto `api://originacion-mantenedor`) |
| `GCP_PROJECT` | id del proyecto | id del proyecto |
| `SPANNER_INSTANCE` | nombre de la instancia | nombre de la instancia |
| `SPANNER_DATABASE` | nombre de la base | nombre de la base |

- **No** definas `SPANNER_EMULATOR_HOST` (haría que la API busque el emulador) ni `PORT` (Cloud Run lo entrega).
- Opcionales: `TEAMS_WEBHOOK_URL` (https; en producción exige también `WEB_URL_BASE`), `WEB_URL_BASE`, `FEATURE_EXCEPCIONES` (`true`/`false`), `TZ_NEGOCIO`.
- Publicación al proceso (opcionales):
  - `PUBLICACION_SCHEMA`: schema donde cada guardado publica la configuración para el proceso diario. Por defecto `mantenedor_propuesta`. Solo letras, números y `_` (máximo 128); si no cumple, la API no arranca. Cuando BICE adopte el schema, basta cambiar esta variable.
  - `PUBLICACION_HABILITADA`: `true` o `false`. Por defecto `true`. Con `false` no se publica nada; úsala solo en un ambiente que no tenga las tablas.
- `AUTH_MODE=local` está prohibido con `NODE_ENV=production`: la API no arranca.

**Advertencia:** con login simulado cualquiera que tenga la URL entra si conoce un correo de usuario. Restringe el acceso (ingress «interno» o IAP, y sin acceso público) mientras uses `AUTH_MODE=local`.

## 5. Comprobar

1. `https://<url-del-servicio>/api/v1/health` debe responder `{"status":"ok","spanner":"ok"}`. Si `spanner` falla, revisa el rol de la cuenta de servicio y los nombres de instancia y base.
2. `https://<url-del-servicio>/config.json` debe mostrar `authMode`.
3. Abre la URL e ingresa con un usuario Admin inicial, por ejemplo `detchepare@bice.cl` (solo con login simulado). `02-datos.sql` trae los 5 usuarios iniciales; los `@demo.local` solo vienen en `03-datos-demo.sql` (opcional). La lista se define en `contracts/src/dominio/usuarios-iniciales.ts`; si se cambia, hay que regenerar los SQL.

## 6. Actualizar a una versión nueva

1. En el Mac: `npm run empaquetar`.
   **No vuelvas a cargar `02-datos.sql` en una base que ya está en uso**: pisaría lo que los usuarios cambiaron en Spanner. Los SQL completos (`01`, `02`, `03`) son solo para una base nueva; en una base en uso se aplican solo las migraciones nuevas (punto 2).
2. Si hay migraciones nuevas, aplícalas en Spanner Studio **antes** de desplegar (punto 2).
3. Entrega el zip nuevo y despliega de nuevo por A, B o C. Cloud Run crea una revisión nueva; la anterior queda disponible para volver atrás.
4. En una base en uso, la publicación al proceso se corrige sola en el siguiente guardado: no hace falta ningún paso aparte.

## 7. Fase 15: restricciones finales en una base con datos

Solo aplica a una base que ya tiene datos de antes de la fase 15 (la lista de 16 restricciones y la migración `V007`). Una base nueva creada desde `01-ddl.sql` ya trae todo: no hace falta nada de esta sección.

Orden: primero la base (pasos 1 a 3), después la app (paso 4), y al final el guardado (paso 5).

1. En Spanner Studio, pega y ejecuta las dos sentencias `ALTER TABLE` de `db/migrations/V007__cmf_semanal.sql`, en orden. Cambian el CHECK `regla_tipo_valido` para aceptar `CMF_SEMANAL`.
2. Pega y ejecuta: `INSERT INTO mantenedor_config.schema_migrations (version, aplicada_en) VALUES ('V007__cmf_semanal', CURRENT_TIMESTAMP());`
3. Pega y ejecuta `db/seed/sql/ajuste-restricciones-fase-15.sql` (se genera con `npm run db:ajuste-fase-15-sql`). **Ojo:** pisa el nombre, los códigos, la definición, el orden y el valor de las 14 restricciones que se mantienen, incluido lo que hayan cambiado los analistas. Avisa al equipo antes de correrlo. Crea las 2 restricciones nuevas (CMF semanal) y marca como eliminadas las 16 que salen. Si se corre dos veces, el resultado es el mismo.
4. Despliega la versión de la fase 15 con el punto 6 de esta guía.
5. Republica la salida al proceso. En un ambiente en uso, guarda cualquier cambio en Restricciones desde la app: cada guardado publica toda la configuración. En el Mac, con la base local, corre `npm run db:propuesta`, que reescribe todo.
6. Comprueba con `SELECT COUNT(*) FROM mantenedor_config.filtro WHERE eliminado = false;`: debe dar 141 (155 si ya aplicaste también la sección 9).

### Descripciones de las restricciones (T15.6)

En una base con datos, las descripciones nuevas no se cargan solas (el seed no pisa lo existente). Pega y ejecuta `db/seed/sql/ajuste-descripciones-restricciones.sql` (se genera con `npm run db:ajuste-descripciones-sql`), una sentencia por vez en Spanner Studio. Reemplaza solo la definición (la descripción) de las 16 restricciones y sube sus versiones; no cambia `activo` ni `valor`, ni escribe auditoría. Se puede correr más de una vez. Después republica la salida al proceso (paso 5). Una base nueva ya trae las descripciones.

## 8. Fase 15 (T15.8 y T15.9): el WHERE guardado en una tabla

Solo aplica a una base que ya existía antes de `V008` (y `V009` para la columna `estado`). Una base nueva creada desde `01-ddl.sql` ya trae la tabla.

1. En Spanner Studio, pega y ejecuta:

```sql
CREATE TABLE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL (
  generado_en   TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  sql_where     STRING(MAX) NOT NULL,
  avisos        ARRAY<STRING(MAX)>,
  generado_por  STRING(256),
) PRIMARY KEY (generado_en);
```

2. Pega y ejecuta: `INSERT INTO mantenedor_config.schema_migrations (version, aplicada_en) VALUES ('V008__filtro_sql', CURRENT_TIMESTAMP());`
3. T15.9: agrega la columna `estado` (`true` solo en la fila vigente). Pega y ejecuta:

```sql
ALTER TABLE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL ADD COLUMN estado BOOL NOT NULL DEFAULT (FALSE);
```

4. Pega y ejecuta: `INSERT INTO mantenedor_config.schema_migrations (version, aplicada_en) VALUES ('V009__filtro_sql_estado', CURRENT_TIMESTAMP());`
5. Despliega la versión nueva (punto 6). La tabla queda vacía hasta el primer guardado que publique; mientras tanto, «Ver SQL» arma el texto al vuelo. Tras migrar, las filas que ya existían quedan con `estado = false`: guarda cualquier cambio en la app (o corre `npm run db:propuesta` en el Mac) para que una fila quede vigente (`estado = true`).

Cómo leerla (la fila vigente):

```sql
SELECT sql_where FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL WHERE estado
```

Ejemplo en BigQuery, con el texto leído desde Spanner (por ejemplo con una consulta federada `EXTERNAL_QUERY`) y guardado en la variable `filtro`. El texto trae solo el `WHERE ...`: **el `FROM` lo pone quien consume**, con los alias `ESTRATEGIA`, `CMF`, `COMERCIAL`, etc. que ya usa su consulta.

```sql
DECLARE filtro STRING;
SET filtro = (
  SELECT sql_where
  FROM EXTERNAL_QUERY('proyecto.region.conexion_spanner',
    'SELECT sql_where FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL WHERE estado')
);
EXECUTE IMMEDIATE FORMAT('''
  SELECT ESTRATEGIA.RUT
  FROM dataset.ESTRATEGIA AS ESTRATEGIA
  LEFT JOIN dataset.CMF AS CMF ON CMF.RUT = ESTRATEGIA.RUT
  LEFT JOIN dataset.COMERCIAL AS COMERCIAL ON COMERCIAL.RUT = ESTRATEGIA.RUT
  %s
''', filtro);
```

Las excepciones de RUT con fecha de término llevan esa fecha dentro del texto (`CURRENT_DATE('America/Santiago') <= DATE '...'`), así que el filtro sigue siendo correcto aunque pasen días sin guardar.

## 9. Fase 16: BBP v1.2 en una base con datos

Solo aplica a una base que ya tiene datos de antes de la fase 16. Una base nueva creada con `02-datos.sql` ya trae todo: no hace falta nada de esta sección. No hay migraciones nuevas (solo cambian datos).

**Avisa al equipo antes de correrlo**: sube las versiones de las 16 restricciones y de 12 novedades, así que un borrador abierto sobre ellas fallará al guardar con conflicto de versión. Las 3 novedades que salen (`n_SEGMENTO`, `n_PAU_REN_LIQ_UF`, `n_RTA_FINAL_TIPO`) dejan de existir: un borrador abierto sobre ellas fallará al guardar.

1. En Spanner Studio, pega y ejecuta `db/seed/sql/ajuste-bbp-v1-2.sql` (se genera con `npm run db:ajuste-bbp-v1-2-sql`), **una sentencia por vez**. Hace esto:
   - Cambia el nombre y la definición de las 16 restricciones (nombres del BBP y, en 4 de ellas, la posibilidad de elegir columnas). **No cambia `activo` ni `valor`**: lo que editaron los analistas se conserva.
   - Cambia la definición (regla de Banco, detalle) y el orden de 12 novedades.
   - Inserta 17 novedades nuevas (4 de COMERCIAL y RENTA, y las 13 del Diccionario Adicional, apagadas) y marca como eliminadas `PAU_REN_LIQ_UF`, `SEGMENTO` y `RTA_FINAL_TIPO`.
   - Sube la versión de `config_estado`. No escribe auditoría. Se puede correr más de una vez.
2. Despliega la versión de la fase 16 con el punto 6 de esta guía.
3. Republica la salida al proceso (paso 5 de la sección 7). La publicación sí cambia: el nombre de cada regla se publica en `MANTENEDOR_REGLAS_FILTRO` y las 4 novedades de Banco no cambian su condición, pero salen las 3 novedades eliminadas y entran las 4 nuevas de la metadata.
4. Comprueba con `SELECT COUNT(*) FROM mantenedor_config.filtro WHERE eliminado = false;`: debe dar 155 (16 + 139).

### Volver atrás a la versión de la fase 15

Si después de la fase 16 alguien guardó una selección de columnas (`columnas`) en `r_norm`, `r_cast_int`, `r_venc_int` o `r_rene`, **antes** de volver a desplegar la versión de la fase 15 hay que quitar `columnas` de su `valor`: en la fase 15 la data de estas reglas es estricta (`{on, value}`) y rechazaría el ítem. Ejecuta, una sentencia por vez:

```sql
UPDATE mantenedor_config.filtro SET valor = JSON '{"value":true}', version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id IN ('r_norm', 'r_cast_int', 'r_venc_int', 'r_rene') AND etapa = 'RESTRICCION';
```

Esto vuelve a considerar todas las columnas de esas 4 reglas (su `activo` no cambia). Después republica la salida al proceso.
