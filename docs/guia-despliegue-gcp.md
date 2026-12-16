# Guía de despliegue en GCP (Cloud Run + Spanner)

Paso a paso para publicar el mantenedor de filtros en GCP con la configuración más simple: **login simulado**, sin Entra ID, sin Teams y sin webhooks. Sirve para un ambiente de prueba o QA. Para producción con Entra ID ver `docs/despliegue-manual.md` (sección 4).

## Resumen

| Qué | Dónde en GCP | Una vez o en cada versión |
| --- | --- | --- |
| Activar APIs | APIs y servicios | una vez |
| Base de datos | Spanner (instancia + base) | una vez (después, solo migraciones nuevas) |
| Cuenta de servicio de la app | IAM → Cuentas de servicio | una vez |
| Secreto `DEV_JWT_SECRET` | Secret Manager | una vez |
| Servicio web | Cloud Run | en cada versión |
| Acceso de usuarios | IAP (Identity-Aware Proxy) | una vez |

La app es **un solo servicio de Cloud Run**: la misma imagen entrega la web (Angular ya compilado en `api/dist/public`) y la API (`/api/v1/...`). No hace falta bucket, balanceador ni servidor web aparte.

Valores de ejemplo usados en esta guía (cámbialos por los reales):

| Marcador | Ejemplo |
| --- | --- |
| `<PROYECTO>` | `bice-originacion-qa` |
| `<REGION>` | `southamerica-west1` (Santiago) |
| `<INSTANCIA>` | `originacion` |
| `<BASE>` | `originacion-config` |
| Cuenta de servicio | `originacion-mantenedor@<PROYECTO>.iam.gserviceaccount.com` |

## 1. Activar las APIs (una vez)

Consola → **APIs y servicios → Habilitar APIs**, o en Cloud Shell:

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com spanner.googleapis.com secretmanager.googleapis.com iap.googleapis.com --project <PROYECTO>
```

| API | Para qué |
| --- | --- |
| Cloud Run | ejecutar la app |
| Cloud Build | construir la imagen desde el zip (`--source`) |
| Artifact Registry | guardar la imagen construida |
| Spanner | la base de datos |
| Secret Manager | guardar `DEV_JWT_SECRET` |
| IAP | controlar quién puede abrir la app |

## 2. Spanner (una vez)

1. **Spanner → Crear instancia.** Nombre `<INSTANCIA>`, configuración regional `southamerica-west1` (la misma región de Cloud Run, para menor latencia), capacidad mínima: **100 unidades de procesamiento** alcanzan para este mantenedor.
2. **Crear base de datos** dentro de la instancia: nombre `<BASE>`, dialecto **GoogleSQL**, sin esquema.
3. Abrir la base → **Spanner Studio** y ejecutar, en orden, los SQL de `entregables/spanner/`:
   1. `01-ddl.sql` (tablas, índices, vistas y los schemas `mantenedor_config`, `mantenedor` y `mantenedor_propuesta`; las tablas propias del mantenedor viven en `mantenedor_config`).
   2. `02-datos.sql` (restricciones, novedades, parámetros, metadata y usuarios iniciales). Si viene en partes, una por vez y en orden.
   3. `03-datos-demo.sql` solo si se quieren datos de demostración.
4. Comprobar: `SELECT COUNT(*) FROM mantenedor_config.filtro;` debe dar **155** (16 restricciones y 139 novedades del BBP v1.2).

> **Ojo:** los SQL de `entregables/spanner/` se generan con `npm run db:exportar-sql` y deben estar al día con las migraciones (hoy V001 a V009). Si son de antes del 14-12-2026, hay que regenerarlos antes de crear la base.
>
> **Base que ya existe:** no se vuelve a cargar `01` ni `02`. Solo se aplican las migraciones nuevas y los ajustes (`docs/despliegue-manual.md`, secciones 7, 8 y 9).

## 3. Cuenta de servicio de la app (una vez)

La app corre con su propia cuenta de servicio. **Solo necesita dos permisos.**

```bash
gcloud iam service-accounts create originacion-mantenedor --display-name="Mantenedor de filtros Originación" --project <PROYECTO>
```

| Rol | Sobre qué | Para qué |
| --- | --- | --- |
| `roles/spanner.databaseUser` | la base `<BASE>` | leer y escribir datos (incluye los schemas `mantenedor_config` y `mantenedor_propuesta` y la tabla del WHERE) |
| `roles/secretmanager.secretAccessor` | el secreto `dev-jwt-secret` | leer `DEV_JWT_SECRET` al arrancar |

```bash
gcloud spanner databases add-iam-policy-binding <BASE> --instance=<INSTANCIA> --member="serviceAccount:originacion-mantenedor@<PROYECTO>.iam.gserviceaccount.com" --role="roles/spanner.databaseUser" --project <PROYECTO>
```

**No necesita:**
- permisos de DDL ni de administración de Spanner (`spanner.databaseAdmin`): las tablas las crea una persona en Spanner Studio;
- permisos sobre Teams, Entra ID, Storage ni BigQuery.

> Si BICE usa **control de acceso fino de Spanner** (*fine-grained access control*), además hay que darle a la cuenta un rol de base de datos con `SELECT`, `INSERT`, `UPDATE` y `DELETE` sobre las tablas de los schemas `mantenedor_config`, `mantenedor` y `mantenedor_propuesta`. Confirmarlo con plataforma.

## 4. Secreto `DEV_JWT_SECRET` (una vez)

Es la clave con que la API firma la sesión del login simulado. Mínimo 16 caracteres, al azar, y **no** se escribe en archivos del repositorio.

En Cloud Shell:

```bash
openssl rand -base64 32 | tr -d '\n' | gcloud secrets create dev-jwt-secret --data-file=- --replication-policy=automatic --project <PROYECTO>
```

```bash
gcloud secrets add-iam-policy-binding dev-jwt-secret --member="serviceAccount:originacion-mantenedor@<PROYECTO>.iam.gserviceaccount.com" --role="roles/secretmanager.secretAccessor" --project <PROYECTO>
```

## 5. Variables de entorno

Configuración mínima y limpia (login simulado, sin Entra ID, sin Teams, sin webhooks). Se pasan en el despliegue con `--set-env-vars` (paso 7):

| Variable | Valor | Por qué |
| --- | --- | --- |
| `NODE_ENV` | `development` | el login simulado no se permite con `production` |
| `AUTH_MODE` | `local` | login simulado (sin Entra ID) |
| `GCP_PROJECT` | `<PROYECTO>` | proyecto donde está Spanner |
| `SPANNER_INSTANCE` | `<INSTANCIA>` | instancia de Spanner |
| `SPANNER_DATABASE` | `<BASE>` | base de Spanner |

Más el secreto, que **no** va en `--set-env-vars` sino en `--set-secrets`:

| Variable | Valor |
| --- | --- |
| `DEV_JWT_SECRET` | secreto `dev-jwt-secret` (versión `latest`) de Secret Manager |

**No definir** (Cloud Run o la app ya los resuelven):

| Variable | Por qué |
| --- | --- |
| `PORT` | lo pone Cloud Run |
| `SPANNER_EMULATOR_HOST` | haría que la API busque el emulador local |
| `AZURE_*` | solo con `AUTH_MODE=entra` |
| `TEAMS_WEBHOOK_URL`, `WEB_URL_BASE` | sin webhook, los avisos quedan en un archivo interno del contenedor y no salen |
| `PUBLICACION_SCHEMA` | por defecto `mantenedor_propuesta`, que ya crea `01-ddl.sql` |
| `FEATURE_EXCEPCIONES`, `TZ_NEGOCIO`, `POLL_MS` | los valores por defecto sirven (`false`, `America/Santiago`, `2000`) |
| `FAKE_NOW`, `SEED_DEMO` | solo para pruebas locales |

Si falta una variable obligatoria o tiene un valor inválido, la API **no arranca** y el log de Cloud Run dice cuál es (sin mostrar valores).

## 6. Permisos de quien despliega (una vez)

La persona que ejecuta el despliegue necesita en el proyecto:

| Rol | Para qué |
| --- | --- |
| `roles/run.sourceDeveloper` (o `roles/run.admin`) | desplegar en Cloud Run desde el código (`--source`) |
| `roles/iam.serviceAccountUser` sobre la cuenta `originacion-mantenedor` | que el servicio corra con esa cuenta |
| `roles/serviceusage.serviceUsageConsumer` | usar las APIs del proyecto |
| `roles/iap.admin` | activar IAP y dar acceso a usuarios (paso 8) |

La primera vez, `--source` crea un repositorio `cloud-run-source-deploy` en Artifact Registry y usa la cuenta de Cloud Build del proyecto. Si el proyecto tiene políticas restrictivas, plataforma puede tener que dar a esa cuenta el rol `roles/run.builder`. La construcción necesita salida a `registry.npmjs.org` (o al proxy npm del banco) para `npm ci`.

## 7. Desplegar (en cada versión)

1. En el Mac, generar el zip: `npm run empaquetar` → `entregables/cloud-run/originacion-mantenedor-AAAAMMDD.zip`.
2. Abrir **Cloud Shell** en la consola de GCP y subir el zip (menú ⋮ → **Subir**).
3. Descomprimir y entrar a la carpeta:

   ```bash
   unzip originacion-mantenedor-AAAAMMDD.zip && cd originacion-mantenedor
   ```

4. Desplegar (reemplaza `<PROYECTO>`, `<INSTANCIA>` y `<BASE>` por los valores reales):

   ```bash
   gcloud run deploy originacion-mantenedor --source . --region <REGION> --project <PROYECTO> --service-account originacion-mantenedor@<PROYECTO>.iam.gserviceaccount.com --set-env-vars NODE_ENV=development,AUTH_MODE=local,GCP_PROJECT=<PROYECTO>,SPANNER_INSTANCE=<INSTANCIA>,SPANNER_DATABASE=<BASE> --set-secrets DEV_JWT_SECRET=dev-jwt-secret:latest --no-allow-unauthenticated --iap --min-instances 0 --max-instances 2 --memory 512Mi
   ```

   Qué hace: Cloud Build construye la imagen con el `Dockerfile` del zip (Node 26, instala solo las dependencias de ejecución), la guarda en Artifact Registry y crea una revisión nueva del servicio. Tarda unos minutos.

Cada despliegue crea una **revisión** nueva; la anterior queda disponible para volver atrás desde Cloud Run → servicio → **Revisiones**.

## 8. Acceso de usuarios (IAP)

Con login simulado, cualquiera que tenga la URL y un correo registrado podría entrar. Por eso el servicio va **sin acceso público** (`--no-allow-unauthenticated`) y con **IAP** (`--iap`): Google pide iniciar sesión con la cuenta corporativa antes de mostrar la app.

Dar acceso a las personas o grupos que usarán el mantenedor:

```bash
gcloud iap web add-iam-policy-binding --resource-type=cloud-run --service=originacion-mantenedor --region=<REGION> --member="group:<grupo>@<dominio>" --role="roles/iap.httpsResourceAccessor" --project <PROYECTO>
```

> Si IAP no está disponible en el proyecto, para una prueba rápida se puede abrir la app con un túnel autenticado desde Cloud Shell o un equipo con `gcloud`: `gcloud run services proxy originacion-mantenedor --region <REGION> --port 8080` y abrir `http://localhost:8080`.
>
> **Nunca** dejar el servicio público (`--allow-unauthenticated`) con `AUTH_MODE=local`.

## 9. Comprobar

1. `https://<url-del-servicio>/api/v1/health` → `{"status":"ok","spanner":"ok"}`.
   - Si `spanner` falla: revisar el rol `spanner.databaseUser` de la cuenta de servicio y los nombres de proyecto, instancia y base en las variables del servicio (Cloud Run → servicio → **Editar e implementar nueva revisión** → **Variables y secretos**).
2. `https://<url-del-servicio>/config.json` → muestra `"authMode":"local"`.
3. Abrir la URL e ingresar con un correo de la tabla `usuario`. `02-datos.sql` trae los 5 usuarios iniciales:
   - `detchepare@bice.cl` (Admin), `cesar.garrido_ext@bice.cl` (Admin) e `ignacio.salazar@bice.cl` (Admin).
   - `andres.peralta@bice.cl` (Editor).
   - `david.etchepare_ext@bice.cl` (Lector).

   Se entra con uno Admin y, desde la pantalla **Usuarios**, se agregan o desactivan los demás. Los usuarios `@demo.local` solo vienen en `03-datos-demo.sql` (opcional). La lista inicial se define en `contracts/src/dominio/usuarios-iniciales.ts`; si se cambia, hay que regenerar los SQL (`npm run db:exportar-sql`).
4. Guardar cualquier cambio en la app: así queda una fila vigente en `mantenedor_propuesta.MANTENEDOR_FILTRO_SQL` (`SELECT sql_where FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL WHERE estado`).

Logs: Cloud Run → servicio → **Registros**.

## 10. Checklist

- [ ] APIs activadas (paso 1)
- [ ] Instancia y base Spanner creadas; `01` y `02` ejecutados; `filtro` = 155 (paso 2)
- [ ] Cuenta de servicio con `spanner.databaseUser` sobre la base (paso 3)
- [ ] Secreto `dev-jwt-secret` creado y legible por la cuenta (paso 4)
- [ ] Variables con proyecto, instancia y base reales (pasos 5 y 7)
- [ ] Quien despliega tiene sus roles (paso 6)
- [ ] `gcloud run deploy` terminó sin error (paso 7)
- [ ] IAP activo y usuarios con acceso (paso 8)
- [ ] `/api/v1/health` responde `ok` y se puede entrar (paso 9)
