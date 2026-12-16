# 04 · Modelo de datos (Spanner, base `originacion-config`)

Dialecto GoogleSQL. La misma DDL corre en el emulador y en GCP. Los filtros y parámetros tienen un `id` estable igual al del prototipo (`r_renta_min`, `n_BCO_DEU_CON_CUO`, `p_bloqueo`, `proceso`), así el seed y el frontend se cruzan sin tablas de mapeo.

## V001__esquema_inicial.sql

Las tablas propias del mantenedor viven en el schema con nombre `mantenedor_config` (desde el 16-12-2026; antes estaban en el schema por defecto). El nombre lleva guion bajo porque Spanner rechaza los guiones («Schema name not valid»). Las bases se cargan de cero: V001 empieza con `CREATE SCHEMA mantenedor_config;`, V002, V005 y V006 usan nombres calificados y no hay migración que mueva datos. En el schema por defecto no queda ninguna tabla. Las consultas, mutaciones y permisos nombran siempre `mantenedor_config.<tabla>`.

```sql
CREATE SCHEMA mantenedor_config;

-- Restricciones (etapa RESTRICCION) y novedades (etapa NOVEDAD)
CREATE TABLE mantenedor_config.filtro (
  id                  STRING(80)  NOT NULL,   -- 'r_renta_min', 'n_BCO_DEU_CON_CUO'
  etapa               STRING(20)  NOT NULL,   -- RESTRICCION | NOVEDAD
  grupo               STRING(40)  NOT NULL,   -- renta, cmf, semanal, interno, politicas, perfil | BANCO, CMF, ESTRATEGIA, COMERCIAL, RENTA
  nombre              STRING(200) NOT NULL,
  codigos             ARRAY<STRING(120)> NOT NULL,  -- campos del tablón que usa la regla
  tipo                STRING(20)  NOT NULL,   -- window | slider | flag | range | rango | literal
  definicion          JSON        NOT NULL,   -- límites y textos del control (min, max, step, buckets, hasMonto, fmt, unit, label, aplica, motivo, desc, detalle, pending, missing, inactiva)
  orden               INT64       NOT NULL,
  activo              BOOL        NOT NULL,
  valor               JSON        NOT NULL,   -- valor sin 'on': {meses, monto} | {value} | {monto, meses} | {}
  version             INT64       NOT NULL,
  actualizado_por     STRING(256) NOT NULL,   -- correo (preferred_username) o 'carga-inicial'
  actualizado_nombre  STRING(200) NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  eliminado           BOOL        NOT NULL DEFAULT (false),
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.filtro_por_etapa ON mantenedor_config.filtro (etapa, grupo, orden);

-- Parámetros del proceso (ORI-DF-Params de negocio) y estado del proceso (risk-start)
CREATE TABLE mantenedor_config.parametro_proceso (
  id                  STRING(40)  NOT NULL,   -- p_full | p_ventana | p_bloqueo | proceso
  nombre              STRING(200) NOT NULL,
  codigos             ARRAY<STRING(120)> NOT NULL,
  tipo                STRING(20)  NOT NULL,   -- date | range | lockwin | proceso
  definicion          JSON        NOT NULL,
  orden               INT64       NOT NULL,
  valor               JSON        NOT NULL,   -- {value} | {activo, hasta}
  version             INT64       NOT NULL,
  actualizado_por     STRING(256) NOT NULL,
  actualizado_nombre  STRING(200) NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

-- Excepciones por RUT: una fila por RUT, con su propia versión
CREATE TABLE mantenedor_config.excepcion_rut (
  rut                 STRING(10)  NOT NULL,   -- '12345678-K' normalizado
  tipo                STRING(10)  NOT NULL,   -- SIEMPRE | NUNCA
  motivo              STRING(200) NOT NULL,
  vigente_hasta       DATE,
  version             INT64       NOT NULL,
  creado_por          STRING(256) NOT NULL,
  creado_nombre       STRING(200) NOT NULL,
  creado_en           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_por     STRING(256) NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (rut);

-- Un guardado = un lote (una tarjeta de Teams por lote)
CREATE TABLE mantenedor_config.lote_cambio (
  id                  STRING(36)  NOT NULL,   -- UUID v4
  config_version      INT64       NOT NULL,   -- versión global de la configuración tras este lote
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  rol                 STRING(20)  NOT NULL,
  comentario          STRING(500),
  cantidad            INT64       NOT NULL,
  notificado_en       TIMESTAMP,              -- se llena cuando Teams acepta la tarjeta
  commit_ts           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE TABLE mantenedor_config.auditoria (
  id                  STRING(36)  NOT NULL,
  lote_id             STRING(36)  NOT NULL,
  entidad             STRING(40)  NOT NULL,   -- filtro | parametro_proceso | excepcion_rut | variable
  entidad_id          STRING(80)  NOT NULL,
  seccion             STRING(20)  NOT NULL,   -- restricciones | novedades | parametros | proceso | excepciones | variables
  accion              STRING(20)  NOT NULL,   -- crear | editar | activar | desactivar | eliminar | detener | reactivar
  antes               JSON,
  despues             JSON,
  version             INT64       NOT NULL,   -- versión de la fila tras el cambio
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  rol                 STRING(20)  NOT NULL,
  comentario          STRING(500),
  sobrescribio        STRING(200),            -- 'Ana Rojas v7' cuando se resolvió un conflicto conservando la versión propia
  commit_ts           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.auditoria_por_fecha   ON mantenedor_config.auditoria (commit_ts DESC);
CREATE INDEX mantenedor_config.auditoria_por_usuario ON mantenedor_config.auditoria (usuario, commit_ts DESC);
CREATE INDEX mantenedor_config.auditoria_por_entidad ON mantenedor_config.auditoria (entidad, entidad_id, commit_ts DESC);
CREATE INDEX mantenedor_config.auditoria_por_lote    ON mantenedor_config.auditoria (lote_id);

-- Versión global de la configuración (fila única id = 'global')
CREATE TABLE mantenedor_config.config_estado (
  id                  STRING(10)  NOT NULL,
  version             INT64       NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

-- Ejecuciones del proceso diario. En producción las escribe el proceso del equipo Data (contrato de datos); en local las genera el seed
CREATE TABLE mantenedor_config.ejecucion_proceso (
  id                  STRING(36)  NOT NULL,
  fecha               DATE        NOT NULL,
  tipo                STRING(30)  NOT NULL,   -- DIARIA_CLIENTES | MENSUAL_TODOS
  full_client         BOOL        NOT NULL,
  resultado           STRING(20)  NOT NULL,   -- ok | error | detenida
  config_version      INT64,
  detalle             STRING(500),
  inicio              TIMESTAMP,
  fin                 TIMESTAMP,
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.ejecucion_por_fecha ON mantenedor_config.ejecucion_proceso (fecha DESC);

-- Inicios de sesión (alimentan el registro de actividad)
CREATE TABLE mantenedor_config.sesion_log (
  id                  STRING(36)  NOT NULL,
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  inicio              TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.sesion_por_fecha ON mantenedor_config.sesion_log (inicio DESC);

-- Presencia: quién está conectado (se considera conectado si visto_en < 75 s)
CREATE TABLE mantenedor_config.presencia (
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  visto_en            TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (usuario);

-- Control de migraciones
CREATE TABLE mantenedor_config.schema_migrations (
  version             STRING(100) NOT NULL,   -- 'V001__esquema_inicial'
  aplicada_en         TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (version);
```

## V002__catalogo_variables.sql (T7.1, eliminada en V006)

Creó la tabla `variable` del catálogo con CRUD (fichas editables, un seed de 125 novedades). La fase 14 la borró con V006; el detalle de aquella versión ya no aplica.

- Auditoría antigua: quedan filas con `entidad = 'variable'` y `seccion = 'variables'`. El Registro de actividad las sigue mostrando; su nombre sale del código guardado en `antes`/`despues`.

## V006__borrar_variable.sql (fase 14)

Borra la tabla `variable` y sus índices (`variable_codigo_unico`, `variable_por_diccionario`). El catálogo de variables ahora lee la metadata del schema `PUBLICACION_SCHEMA` (doc 17). Sin datos que migrar.

## V005__usuarios.sql (T9.1)

Usuarios del login simulado (temporal, solo `AUTH_MODE=local` y `NODE_ENV` distinto de `production`). En modo `entra` la tabla no se lee.

```sql
CREATE TABLE mantenedor_config.usuario (
  id STRING(36) NOT NULL, correo STRING(256) NOT NULL, nombre STRING(200) NOT NULL, rol STRING(20) NOT NULL,
  activo BOOL NOT NULL, version INT64 NOT NULL,
  creado_en TIMESTAMP NOT NULL, actualizado_en TIMESTAMP NOT NULL, actualizado_por STRING(256) NOT NULL,
  CONSTRAINT usuario_rol_valido CHECK (rol IN ('Admin', 'Editor', 'Lector')),
  CONSTRAINT usuario_correo_minuscula CHECK (correo = LOWER(correo)),
) PRIMARY KEY (id);
CREATE UNIQUE INDEX mantenedor_config.usuario_correo_unico ON mantenedor_config.usuario (correo);
```

- Sin borrado: se desactiva (`activo = false`). `version` sube en cada escritura.
- **Seed** (`sembrarUsuarios`, siempre): los `USUARIOS_INICIALES` (5, reales) y los 4 `USUARIOS_DEMO` (`@demo.local`), activos, insertando solo los correos que faltan; `--reset` no los borra. No escribe auditoría. El export manda los `@demo.local` a `03-datos-demo.sql`; `02-datos.sql` lleva solo los iniciales.
- Auditoría: `entidad = 'usuario'`, `seccion = 'usuarios'` (nuevo valor de `auditoria.seccion`, documentado aquí sin editar V001), acciones `crear | editar | activar | desactivar`.

## V003__schema_mantenedor_bice.sql

Schema con nombre `mantenedor`, copia del que BICE tiene en su Spanner de development (capturas y JSON en `SmartD/schema_originacion_development/`). Es el contrato con ingeniería de datos y conserva sus nombres y mayúsculas.

| Tabla | Clave | Contenido |
| --- | --- | --- |
| `mantenedor.METADATA_TABLONES_ORIGINACION` | `NOMBRE_TABLA, NOMBRE_COLUMNA` | 388 columnas de los tablones BANCO, CLIENTE, CMF, COMERCIAL, ESTRATEGIA y RENTA, con posición, tipo de BigQuery, si es anulable y descripción |
| `mantenedor.MANTENEDOR_REGLAS_FILTRO` | `regla_id, version` | Una condición `campo_evaluado operador valor_corte` por versión de regla, con estado y auditoría |
| `mantenedor.MANTENEDOR_CONTROL_PAUSA` | `fecha_proceso` | Pausa del envío por día y tipo de envío (NORMAL o MASIVO) |

- Supuestos (las capturas no los muestran): `fecha_desactivacion` es TIMESTAMP y `usuario_desactivador` STRING; los `''` del JSON se cargan como NULL. Las columnas que no son clave se dejaron anulables.
- Carga: `db/seed/bice.ts` lee `db/seed/bice/*.json` (copias sin cambios de la exportación) y `npm run db:seed` inserta las filas que faltan por clave primaria; con `--reset` vacía las tres tablas antes.
- SQL seed de la metadata: `db/seed/sql/metadata-tablones.sql` (`npm run db:metadata-sql`) trae los 388 INSERT OR UPDATE de `METADATA_TABLONES_ORIGINACION` para los dos schemas (`mantenedor` y `mantenedor_propuesta`). Se puede correr de nuevo sin duplicar filas. Ver doc 17.
- SQL seed de las definiciones: `db/seed/sql/definiciones.sql` (`npm run db:definiciones-sql`) se genera desde `db/seed/definiciones.ts` (la fuente) con 141 filas de `filtro` (16 restricciones de la lista final y 125 novedades), 4 filas de `parametro_proceso` y la fila `config_estado`, en `INSERT OR IGNORE`: solo inserta lo que falta y no pisa lo editado. `sembrarDefiniciones` ejecuta ese mismo SQL; una prueba verifica que el archivo no se desfase.
- La API y la web todavía no usan este schema.

## V004__schema_mantenedor_propuesta.sql

Schema `mantenedor_propuesta`: lo que el mantenedor necesita publicar para que ingeniería de datos arme el filtro. Es la propuesta sobre el schema de BICE (doc «Contrato de datos», pestaña «Revisión del schema de BICE»).

| Tabla | Clave | Contenido |
| --- | --- | --- |
| `METADATA_TABLONES_ORIGINACION` | `NOMBRE_TABLA, NOMBRE_COLUMNA` | Igual a la de BICE |
| `MANTENEDOR_REGLAS_FILTRO` | `regla_id, version` | Cabecera: nombre, `tipo_regla` (CONDICIONES \| RENTA_PROSPECTO \| CMF_SEMANAL desde V007), `aplica_a`, `motivo_exclusion`, `efecto_oferta`, estado y auditoría |
| `MANTENEDOR_REGLAS_CONDICION` | `regla_id, version, condicion_id` (intercalada en la regla) | `nombre_tabla`, `nombre_columna`, `operador` (lista cerrada), `valor_corte`, `valor_corte_hasta`, `nulo_cumple` |
| `MANTENEDOR_NOVEDADES_FILTRO` | `nombre_tabla, nombre_columna` | LITERAL o RANGO con `monto_minimo` y `meses_minimos` |
| `MANTENEDOR_EXCEPCION_RUT` | `rut` (INT64, sin DV) | SIEMPRE \| NUNCA, motivo y vencimiento |
| `MANTENEDOR_PARAMETROS_PROCESO` | `parametro` | Monto de exclusión de prospectos, días de vigencia de la renta ingresada, horario en que no se acepta iniciar el proceso |
| `MANTENEDOR_CONTROL_PAUSA` | `fecha_desde` | Estado del envío desde esa fecha (pausa y NORMAL o MASIVO); vigente = mayor `fecha_desde` ≤ hoy |
| Vista `V_REGLAS_VIGENTES` | | Última versión de cada regla, solo si está activa, con sus condiciones y el tipo de la metadata |

- Lectura única: cada condición es lo que el RUT debe cumplir para seguir; condiciones y reglas se unen con AND.
- Publicación: la app escribe el schema en cada guardado (`POST /configuracion/cambios` y `POST /excepciones/cambios`), dentro de la misma transacción que la configuración y la auditoría. No hace falta un paso aparte en producción. El schema se llama `PUBLICACION_SCHEMA` (por defecto `mantenedor_propuesta`). La traducción vive en `contracts/src/publicacion/` (`construirPropuesta`); el seed y `db:propuesta` usan la misma función. `npm run db:propuesta` solo hace falta en local, para reescribir todo desde cero (borra el historial).
- Versiones: la versión publicada de una regla no es la del filtro. Versión nueva = máxima publicada de esa regla + 1, y solo cuando cambia su negocio o el de sus condiciones (incluido `estado_activo`). Guardar sin cambio de negocio no crea versión. Desactivar = versión nueva con `estado_activo = false`. Las versiones anteriores quedan como historial.
- Control: la traducción da hasta 3 filas (hoy, día siguiente al fin de la pausa, día siguiente al fin del full). Solo se comparan las filas con `fecha_desde >= hoy`: se insertan o actualizan las que faltan y se borran las futuras que sobran. La fila de hoy se omite si es igual al estado vigente. Las pasadas quedan como historial.
- Novedades, parámetros y excepciones se sincronizan por clave para quedar iguales a la traducción. Con `FEATURE_EXCEPCIONES=false` no se publican excepciones y se borran las publicadas.
- Traducción por tipo (fase 15, detalle en la sección «Cambios de la fase 15» del [doc 13](13-publicacion-al-proceso.md)): cada condición invierte el operador de `definicion.excluye` (`>`→`<=`, `<`→`>=`, `=`→`<>`) con `nulo_cumple = true`. `window` con monto → una condición por columna activa con `<= monto`; `flag` (solo switch) → una condición por columna con el valor de `excluye.valor`; `slider` (renta) → `RENTA.RTA_FINAL_MONTO >= valor`. Las reglas `CMF_SEMANAL` agregan la condición de fecha. La tabla guarda la permanencia; el WHERE lo escribe en forma de exclusión (doc 13, T17.7). El control se arma desde `proceso` (detenido hasta) y `p_full` (full hasta).
- `MONTO_EXCLUSION_PROSPECTO` se sigue publicando, pero ya nadie lo lee. `DIAS_VIGENCIA_RENTA_INGRESADA` dejó de publicarse (fase 15).
- Ninguna de las 16 restricciones de la lista final queda sin condiciones (fase 15). Dos novedades de RENTA no están en la metadata.

## V007__cmf_semanal.sql (fase 15)

Agrega `CMF_SEMANAL` al CHECK `regla_tipo_valido` de `MANTENEDOR_REGLAS_FILTRO`. En Spanner un CHECK no se modifica: la migración lo borra y lo crea de nuevo, con los tres valores (`CONDICIONES`, `RENTA_PROSPECTO`, `CMF_SEMANAL`). Solo tiene DDL.

**SQL de ajuste de la fase 15:** `db/seed/sql/ajuste-restricciones-fase-15.sql`, generado con `npm run db:ajuste-fase-15-sql` (no se edita a mano). Lleva una base con datos de la carga anterior a la lista final:
- `UPDATE` de las 14 restricciones que se mantienen (nombre, grupo, códigos, tipo, definición, orden, activo y valor), con `version = version + 1`. **Pisa** lo que hubieran editado los analistas en esas 14.
- `INSERT OR IGNORE` de las 2 nuevas (Vencido indirecto CMF semanal y Castigo indirecto CMF semanal).
- `eliminado = true` para las 16 que salen. Su historia queda en la auditoría.
- Sube `config_estado.version`.

Se puede correr más de una vez con el mismo resultado final. Después hay que guardar un cambio en la app (o republicar) para regenerar la salida al proceso. Pasos completos en [despliegue-manual.md](../despliegue-manual.md), sección 7.
- `npm run -s db:where` (`db/scripts/where-tablones.ts`, que arma el SQL con `generarWhere` de `where.ts`) arma el WHERE de BigQuery con lo publicado: excepciones, reglas, plantilla de renta y, con `--novedades`, el cambio respecto de la carga anterior (alias `ANT_<TABLA>`). No lo usa la aplicación.

## V008__filtro_sql.sql (fase 15, T15.8)

Crea `mantenedor_propuesta.MANTENEDOR_FILTRO_SQL`: una fila por guardado que cambia el WHERE de los tablones (`generado_en` con commit timestamp como clave, `sql_where`, `avisos ARRAY<STRING(MAX)>`, `generado_por`). Es el texto de «Ver SQL», para que otro sistema lo lea con una consulta. Solo tiene DDL. Detalle en el [doc 13](13-publicacion-al-proceso.md).

## V009__filtro_sql_estado.sql (fase 15, T15.9)

Agrega `estado BOOL NOT NULL DEFAULT (FALSE)` a `MANTENEDOR_FILTRO_SQL`: `true` solo en la última fila (la vigente), `false` en las anteriores. El otro sistema lee con `WHERE estado`. Solo tiene DDL: las filas existentes quedan en `false` y el siguiente guardado que publique (o `npm run db:propuesta`) deja una vigente.

## Valor por tipo (columna `valor` + `activo`)

La API arma `data = { on: activo, ...valor }` para el frontend (mismo formato que el `draft` del prototipo).

| Tipo | `definicion` (ejemplo) | `data` que ve el frontend |
| --- | --- | --- |
| `window` | `{buckets:[1,6,12,24,36,48,60], hasMonto:true, excluye:{operador:'>'}}` | `{on, meses, monto}` |
| `slider` | `{label, fmt:'clp', min, max, step, dir, inv:'<', unit?, excluye:{operador}}` | `{on, value}` |
| `flag` (restricción, solo switch) | `{aplica, motivo, excluye:{operador, valor}, elegirColumnas?}`; sus columnas van en `codigos` (todas entran, salvo que `elegirColumnas` permita elegir) | `{on, value: boolean, columnas?}` |
| `rango` (novedad) | `{}` | `{on, monto, meses}` |
| `literal` (novedad) | `{}` | `{on}` |
| `date` (parámetro) | `{}` | `{value: 'AAAA-MM-DD' \| null}` |
| `range` (parámetro, horas) | `{fmt:'hour', min:0, max:23, step:1}` | `{value:[h1, h2]}` |
| `lockwin` | `{}` | `{value:[horaInicio, horaFin]}` (cruza medianoche si fin ≤ inicio) |
| `proceso` | `{}` | `{activo, hasta: 'AAAA-MM-DD' \| null}` |

### Campos agregados en la fase 12

Detalle en `docs/plan/14-ajustes-de-filtros.md`. Todos son opcionales; los datos antiguos siguen leyéndose igual.

- `window` suma `columnas` (lista de códigos activos, sin repetidos y con al menos uno). Sin `columnas` rigen las que cubre la ventana (`columnasActivas`, en `contracts/src/reglas/columnas.ts`). `montoMin` y `montoMax` son los límites del «Monto tolerado».
- Fase 16: `flag` suma `columnas` (subconjunto de `codigos`, sin repetidos y con al menos uno) solo en las reglas con `definicion.elegirColumnas: true` (`r_norm`, `r_cast_int`, `r_venc_int`, `r_rene`). Sin `columnas` rigen todas. Las novedades suman `definicion.regla` (texto del BBP, solo informativo). Ver [doc 19](19-bbp-v1-2.md).
- `slider` suma `min` y `max` (los extremos de la barra). Sin ellos rigen los de la definición.
- `proceso` detenido exige `hasta` (máximo 7 días desde hoy, `DIAS_MAX_DETENCION`). Una detención indefinida guardada antes se sigue leyendo como indefinida.
- Marcar en el modal de columnas (engranaje de la tarjeta) exactamente las columnas que ya cubría la ventana sube la versión del ítem, pero no la versión publicada: la publicación compara solo el negocio.

## Carga inicial (seed)

- `db/seed/definiciones.ts` porta las constantes `NOVEDADES`, `PARAMETROS` y `PROCESO` del prototipo (líneas ~719–856 de `mantenedor/index.html`) **tal cual**. Las restricciones son la lista final de la fase 15 (doc 18), que reemplaza a las del prototipo: 16 restricciones, 139 novedades (BBP v1.2), 3 parámetros y el estado del proceso, con sus valores por defecto. `orden` = posición en el arreglo.
- Conteos que la prueba del seed debe verificar: restricciones por tipo `window 5, slider 1, flag 10`; por grupo `renta 1, cmf 5, semanal 5, interno 5` (los grupos Políticas y Perfil quedan vacíos); ninguna con `pending`. Las 16 eliminadas de la fase 15 no están en el seed. Novedades `literal 134, rango 5`; por diccionario `BANCO 8, CMF 13, ESTRATEGIA 93, COMERCIAL 8, RENTA 4, ADICIONAL 13` (doc 19).
- `db/seed/demo.ts` genera, con semilla fija, 180 días de actividad como `monDemoData()` del prototipo (inicios de sesión, cambios, conflictos, detenciones y una ejecución por día hábil con 90 % correctas). Solo corre si `SEED_DEMO=true` (por defecto en local).
- Usuarios de prueba (login local): Pedro Soto (Editor), Ana Rojas (Editor), Luis Pérez (Admin), Carla Muñoz (Lector), con correos `@demo.local`.
- El seed es idempotente: inserta lo que falta y no pisa lo editado, salvo `--reset`.

## Reglas de transacción

1. `POST /configuracion/cambios` abre **una** transacción de lectura/escritura (`database.runTransactionAsync`): lee las versiones de todos los ítems del lote; si alguna no coincide responde 409 con la versión del servidor y no escribe nada.
2. Si todas coinciden: actualiza cada fila (`version = version + 1`, `actualizado_en = PENDING_COMMIT_TIMESTAMP()`), inserta `lote_cambio`, una fila de `auditoria` por ítem, y suma 1 a `config_estado.version`. Todo en la misma transacción.
3. El bloqueo horario se valida **dentro** de la transacción leyendo `p_bloqueo` (si está bloqueado: 423).
4. Teams se notifica **después** del commit y nunca bloquea el guardado.
5. El emulador permite una sola transacción de escritura a la vez por base y aborta las demás: `runTransactionAsync` reintenta solo; las pruebas no deben asumir paralelismo real.
