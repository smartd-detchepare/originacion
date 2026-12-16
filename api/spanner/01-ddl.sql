-- 01 - Esquema (DDL): tablas, índices y vista
-- Proyecto: originacion-mantenedor (Banco BICE).
-- Dialecto: GoogleSQL. Se pega en Spanner Studio (consola de GCP) sobre la base indicada en docs/despliegue-manual.md.
-- Generado: 2026-12-16T19:23:59.318Z
-- Pegar en Spanner Studio sobre una base GoogleSQL VACÍA y ejecutar.
-- Migraciones incluidas: V001__esquema_inicial, V002__catalogo_variables, V003__schema_mantenedor_bice, V004__schema_mantenedor_propuesta, V005__usuarios, V006__borrar_variable, V007__cmf_semanal, V008__filtro_sql, V009__filtro_sql_estado

CREATE SCHEMA mantenedor_config;

CREATE TABLE mantenedor_config.filtro (
  id                  STRING(80)  NOT NULL,   
  etapa               STRING(20)  NOT NULL,   
  grupo               STRING(40)  NOT NULL,   
  nombre              STRING(200) NOT NULL,
  codigos             ARRAY<STRING(120)> NOT NULL,  
  tipo                STRING(20)  NOT NULL,   
  definicion          JSON        NOT NULL,   
  orden               INT64       NOT NULL,
  activo              BOOL        NOT NULL,
  valor               JSON        NOT NULL,   
  version             INT64       NOT NULL,
  actualizado_por     STRING(256) NOT NULL,   
  actualizado_nombre  STRING(200) NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  eliminado           BOOL        NOT NULL DEFAULT (false),
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.filtro_por_etapa ON mantenedor_config.filtro (etapa, grupo, orden);

CREATE TABLE mantenedor_config.parametro_proceso (
  id                  STRING(40)  NOT NULL,   
  nombre              STRING(200) NOT NULL,
  codigos             ARRAY<STRING(120)> NOT NULL,
  tipo                STRING(20)  NOT NULL,   
  definicion          JSON        NOT NULL,
  orden               INT64       NOT NULL,
  valor               JSON        NOT NULL,   
  version             INT64       NOT NULL,
  actualizado_por     STRING(256) NOT NULL,
  actualizado_nombre  STRING(200) NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE TABLE mantenedor_config.excepcion_rut (
  rut                 STRING(10)  NOT NULL,   
  tipo                STRING(10)  NOT NULL,   
  motivo              STRING(200) NOT NULL,
  vigente_hasta       DATE,
  version             INT64       NOT NULL,
  creado_por          STRING(256) NOT NULL,
  creado_nombre       STRING(200) NOT NULL,
  creado_en           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_por     STRING(256) NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (rut);

CREATE TABLE mantenedor_config.lote_cambio (
  id                  STRING(36)  NOT NULL,   
  config_version      INT64       NOT NULL,   
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  rol                 STRING(20)  NOT NULL,
  comentario          STRING(500),
  cantidad            INT64       NOT NULL,
  notificado_en       TIMESTAMP,              
  commit_ts           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE TABLE mantenedor_config.auditoria (
  id                  STRING(36)  NOT NULL,
  lote_id             STRING(36)  NOT NULL,
  entidad             STRING(40)  NOT NULL,   
  entidad_id          STRING(80)  NOT NULL,
  seccion             STRING(20)  NOT NULL,   
  accion              STRING(20)  NOT NULL,   
  antes               JSON,
  despues             JSON,
  version             INT64       NOT NULL,   
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  rol                 STRING(20)  NOT NULL,
  comentario          STRING(500),
  sobrescribio        STRING(200),            
  commit_ts           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.auditoria_por_fecha   ON mantenedor_config.auditoria (commit_ts DESC);

CREATE INDEX mantenedor_config.auditoria_por_usuario ON mantenedor_config.auditoria (usuario, commit_ts DESC);

CREATE INDEX mantenedor_config.auditoria_por_entidad ON mantenedor_config.auditoria (entidad, entidad_id, commit_ts DESC);

CREATE INDEX mantenedor_config.auditoria_por_lote    ON mantenedor_config.auditoria (lote_id);

CREATE TABLE mantenedor_config.config_estado (
  id                  STRING(10)  NOT NULL,
  version             INT64       NOT NULL,
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE TABLE mantenedor_config.ejecucion_proceso (
  id                  STRING(36)  NOT NULL,
  fecha               DATE        NOT NULL,
  tipo                STRING(30)  NOT NULL,   
  full_client         BOOL        NOT NULL,
  resultado           STRING(20)  NOT NULL,   
  config_version      INT64,
  detalle             STRING(500),
  inicio              TIMESTAMP,
  fin                 TIMESTAMP,
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.ejecucion_por_fecha ON mantenedor_config.ejecucion_proceso (fecha DESC);

CREATE TABLE mantenedor_config.sesion_log (
  id                  STRING(36)  NOT NULL,
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  inicio              TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (id);

CREATE INDEX mantenedor_config.sesion_por_fecha ON mantenedor_config.sesion_log (inicio DESC);

CREATE TABLE mantenedor_config.presencia (
  usuario             STRING(256) NOT NULL,
  usuario_nombre      STRING(200) NOT NULL,
  visto_en            TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (usuario);

CREATE TABLE mantenedor_config.schema_migrations (
  version             STRING(100) NOT NULL,   
  aplicada_en         TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (version);

CREATE TABLE mantenedor_config.variable (
  id                  STRING(36)  NOT NULL,   
  codigo              STRING(80)  NOT NULL,   
  nombre              STRING(200) NOT NULL,
  diccionario         STRING(20)  NOT NULL,   
  tipo                STRING(10)  NOT NULL,   
  descripcion         STRING(500) NOT NULL,   
  activa              BOOL        NOT NULL,
  version             INT64       NOT NULL,
  eliminado_en        TIMESTAMP,              
  creado_en           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_por     STRING(256) NOT NULL,   
  
  codigo_vigente      STRING(80) AS (IF(eliminado_en IS NULL, codigo, NULL)) STORED,
  CONSTRAINT variable_diccionario_valido CHECK (diccionario IN ('BANCO', 'CMF', 'ESTRATEGIA', 'COMERCIAL', 'RENTA')),
  CONSTRAINT variable_tipo_valido CHECK (tipo IN ('literal', 'rango')),
) PRIMARY KEY (id);

CREATE UNIQUE NULL_FILTERED INDEX mantenedor_config.variable_codigo_unico ON mantenedor_config.variable (codigo_vigente);

CREATE INDEX mantenedor_config.variable_por_diccionario ON mantenedor_config.variable (diccionario, codigo);

CREATE SCHEMA mantenedor;

CREATE TABLE mantenedor.METADATA_TABLONES_ORIGINACION (
  NOMBRE_TABLA          STRING(MAX) NOT NULL,
  NOMBRE_COLUMNA        STRING(MAX) NOT NULL,
  POSICION              INT64,
  TIPO_DATO_BQ          STRING(MAX),          
  ES_ANULABLE           BOOL,
  DESCRIPCION_COLUMNA   STRING(MAX),
  FECHA_CARGA           TIMESTAMP,
) PRIMARY KEY (NOMBRE_TABLA, NOMBRE_COLUMNA);

CREATE TABLE mantenedor.MANTENEDOR_REGLAS_FILTRO (
  regla_id              STRING(MAX) NOT NULL,
  version               INT64       NOT NULL,
  campo_evaluado        STRING(MAX),          
  operador              STRING(MAX),          
  valor_corte           STRING(MAX),          
  tipo_dato             STRING(MAX),          
  descripcion           STRING(MAX),
  estado_activo         BOOL,
  fecha_aplicacion      TIMESTAMP,
  usuario_aplicador     STRING(MAX),
  fecha_desactivacion   TIMESTAMP,            
  usuario_desactivador  STRING(MAX),          
) PRIMARY KEY (regla_id, version);

CREATE TABLE mantenedor.MANTENEDOR_CONTROL_PAUSA (
  fecha_proceso         DATE        NOT NULL,
  solicitar_pausa       BOOL,
  tipo_envio            STRING(MAX),          
  motivo_operacion      STRING(MAX),
  fecha_actualizacion   TIMESTAMP,
  usuario_operador      STRING(MAX),
) PRIMARY KEY (fecha_proceso);

CREATE SCHEMA mantenedor_propuesta;

CREATE TABLE mantenedor_propuesta.METADATA_TABLONES_ORIGINACION (
  NOMBRE_TABLA          STRING(MAX) NOT NULL,
  NOMBRE_COLUMNA        STRING(MAX) NOT NULL,
  POSICION              INT64,
  TIPO_DATO_BQ          STRING(MAX),
  ES_ANULABLE           BOOL,
  DESCRIPCION_COLUMNA   STRING(MAX),
  FECHA_CARGA           TIMESTAMP,
) PRIMARY KEY (NOMBRE_TABLA, NOMBRE_COLUMNA);

CREATE TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO (
  regla_id              STRING(80)  NOT NULL,
  version               INT64       NOT NULL,
  nombre                STRING(200) NOT NULL,
  descripcion           STRING(MAX),
  tipo_regla            STRING(20)  NOT NULL,   
  aplica_a              STRING(10)  NOT NULL,   
  motivo_exclusion      STRING(200) NOT NULL,   
  efecto_oferta         STRING(20)  NOT NULL,   
  estado_activo         BOOL        NOT NULL,
  fecha_aplicacion      TIMESTAMP   NOT NULL,
  usuario_aplicador     STRING(256) NOT NULL,
  fecha_desactivacion   TIMESTAMP,
  usuario_desactivador  STRING(256),
  CONSTRAINT regla_tipo_valido CHECK (tipo_regla IN ('CONDICIONES', 'RENTA_PROSPECTO')),
  CONSTRAINT regla_aplica_valido CHECK (aplica_a IN ('CLIENTE', 'PROSPECTO', 'AMBOS')),
  CONSTRAINT regla_efecto_valido CHECK (efecto_oferta IN ('DAR_DE_BAJA', 'MANTENER')),
) PRIMARY KEY (regla_id, version);

CREATE TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_CONDICION (
  regla_id              STRING(80)  NOT NULL,
  version               INT64       NOT NULL,
  condicion_id          INT64       NOT NULL,
  nombre_tabla          STRING(MAX) NOT NULL,   
  nombre_columna        STRING(MAX) NOT NULL,
  operador              STRING(12)  NOT NULL,
  valor_corte           STRING(MAX),            
  valor_corte_hasta     STRING(MAX),            
  nulo_cumple           BOOL        NOT NULL,   
  CONSTRAINT condicion_operador_valido CHECK (
    operador IN ('=', '<>', '>', '>=', '<', '<=', 'BETWEEN', 'IN', 'IS_NULL', 'IS_NOT_NULL')),
) PRIMARY KEY (regla_id, version, condicion_id),
  INTERLEAVE IN PARENT mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO ON DELETE CASCADE;

CREATE TABLE mantenedor_propuesta.MANTENEDOR_NOVEDADES_FILTRO (
  nombre_tabla          STRING(MAX) NOT NULL,
  nombre_columna        STRING(MAX) NOT NULL,
  tipo_novedad          STRING(10)  NOT NULL,   
  monto_minimo          NUMERIC,                
  meses_minimos         INT64,                  
  descripcion           STRING(MAX),
  estado_activo         BOOL        NOT NULL,
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_actualizador  STRING(256) NOT NULL,
  CONSTRAINT novedad_tipo_valido CHECK (tipo_novedad IN ('LITERAL', 'RANGO')),
) PRIMARY KEY (nombre_tabla, nombre_columna);

CREATE TABLE mantenedor_propuesta.MANTENEDOR_EXCEPCION_RUT (
  rut                   INT64       NOT NULL,   
  dv                    STRING(1)   NOT NULL,
  decision              STRING(10)  NOT NULL,   
  motivo                STRING(200) NOT NULL,
  vigente_hasta         DATE,                   
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_actualizador  STRING(256) NOT NULL,
  CONSTRAINT excepcion_decision_valida CHECK (decision IN ('SIEMPRE', 'NUNCA')),
) PRIMARY KEY (rut);

CREATE TABLE mantenedor_propuesta.MANTENEDOR_PARAMETROS_PROCESO (
  parametro             STRING(80)  NOT NULL,
  valor                 STRING(MAX) NOT NULL,
  tipo_dato             STRING(10)  NOT NULL,   
  descripcion           STRING(MAX),
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_actualizador  STRING(256) NOT NULL,
) PRIMARY KEY (parametro);

CREATE TABLE mantenedor_propuesta.MANTENEDOR_CONTROL_PAUSA (
  fecha_desde           DATE        NOT NULL,
  solicitar_pausa       BOOL        NOT NULL,
  tipo_envio            STRING(10)  NOT NULL,   
  motivo_operacion      STRING(MAX),
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_operador      STRING(256) NOT NULL,
  CONSTRAINT pausa_tipo_valido CHECK (tipo_envio IN ('NORMAL', 'MASIVO')),
) PRIMARY KEY (fecha_desde);

CREATE VIEW mantenedor_propuesta.V_REGLAS_VIGENTES SQL SECURITY INVOKER AS
SELECT
  r.regla_id, r.version, r.nombre, r.tipo_regla, r.aplica_a, r.motivo_exclusion, r.efecto_oferta,
  c.condicion_id, c.nombre_tabla, c.nombre_columna, m.TIPO_DATO_BQ AS tipo_dato,
  c.operador, c.valor_corte, c.valor_corte_hasta, c.nulo_cumple
FROM mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO AS r
LEFT JOIN mantenedor_propuesta.MANTENEDOR_REGLAS_CONDICION AS c
  ON c.regla_id = r.regla_id AND c.version = r.version
LEFT JOIN mantenedor_propuesta.METADATA_TABLONES_ORIGINACION AS m
  ON m.NOMBRE_TABLA = c.nombre_tabla AND m.NOMBRE_COLUMNA = c.nombre_columna
WHERE r.estado_activo
  AND r.version = (
    SELECT MAX(v.version) FROM mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO AS v WHERE v.regla_id = r.regla_id
  );

CREATE TABLE mantenedor_config.usuario (
  id                  STRING(36)  NOT NULL,   
  correo              STRING(256) NOT NULL,   
  nombre              STRING(200) NOT NULL,
  rol                 STRING(20)  NOT NULL,   
  activo              BOOL        NOT NULL,
  version             INT64       NOT NULL,
  creado_en           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_por     STRING(256) NOT NULL,   
  CONSTRAINT usuario_rol_valido CHECK (rol IN ('Admin', 'Editor', 'Lector')),
  CONSTRAINT usuario_correo_minuscula CHECK (correo = LOWER(correo)),
) PRIMARY KEY (id);

CREATE UNIQUE INDEX mantenedor_config.usuario_correo_unico ON mantenedor_config.usuario (correo);

DROP INDEX mantenedor_config.variable_codigo_unico;

DROP INDEX mantenedor_config.variable_por_diccionario;

DROP TABLE mantenedor_config.variable;

ALTER TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO DROP CONSTRAINT regla_tipo_valido;

ALTER TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO ADD CONSTRAINT regla_tipo_valido CHECK (tipo_regla IN ('CONDICIONES', 'RENTA_PROSPECTO', 'CMF_SEMANAL'));

CREATE TABLE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL (
  generado_en   TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),  
  sql_where     STRING(MAX) NOT NULL,                                          
  avisos        ARRAY<STRING(MAX)>,                                            
  generado_por  STRING(256),                                                   
) PRIMARY KEY (generado_en);

ALTER TABLE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL ADD COLUMN estado BOOL NOT NULL DEFAULT (FALSE);
