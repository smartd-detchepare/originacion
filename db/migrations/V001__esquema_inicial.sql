-- Restricciones (etapa RESTRICCION) y novedades (etapa NOVEDAD)
CREATE TABLE filtro (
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

CREATE INDEX filtro_por_etapa ON filtro (etapa, grupo, orden);

-- Parámetros del proceso (ORI-DF-Params de negocio) y estado del proceso (risk-start)
CREATE TABLE parametro_proceso (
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
CREATE TABLE excepcion_rut (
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
CREATE TABLE lote_cambio (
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

CREATE TABLE auditoria (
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

CREATE INDEX auditoria_por_fecha   ON auditoria (commit_ts DESC);
CREATE INDEX auditoria_por_usuario ON auditoria (usuario, commit_ts DESC);
CREATE INDEX auditoria_por_entidad ON auditoria (entidad, entidad_id, commit_ts DESC);
CREATE INDEX auditoria_por_lote    ON auditoria (lote_id);

-- Versión global de la configuración (fila única id = 'global')
CREATE TABLE config_estado (
  id                  STRING(10)  NOT NULL,
  version             INT64       NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

-- Ejecuciones del proceso diario. En producción las escribe el proceso del equipo Data (contrato de datos); en local las genera el seed
CREATE TABLE ejecucion_proceso (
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

CREATE INDEX ejecucion_por_fecha ON ejecucion_proceso (fecha DESC);

-- Inicios de sesión (alimentan el registro de actividad)
CREATE TABLE sesion_log (
  id                  STRING(36)  NOT NULL,
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  inicio              TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE INDEX sesion_por_fecha ON sesion_log (inicio DESC);

-- Presencia: quién está conectado (se considera conectado si visto_en < 75 s)
CREATE TABLE presencia (
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  visto_en            TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (usuario);

-- Control de migraciones
CREATE TABLE schema_migrations (
  version             STRING(100) NOT NULL,   -- 'V001__esquema_inicial'
  aplicada_en         TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (version);
