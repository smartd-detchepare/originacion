-- Schema `mantenedor_propuesta`: lo que el mantenedor necesita publicar para que ingeniería de datos arme el filtro.
-- Es la propuesta hecha sobre el schema `mantenedor` de BICE (V003): mismos nombres y estilo, con los cambios
-- descritos en el doc «Contrato de datos», pestaña «Revisión del schema de BICE».
-- El mantenedor escribe estas tablas al guardar; el proceso diario solo las lee.
CREATE SCHEMA mantenedor_propuesta;

-- 1. Catálogo de columnas de los tablones. Igual al de BICE: lo carga ingeniería de datos.
CREATE TABLE mantenedor_propuesta.METADATA_TABLONES_ORIGINACION (
  NOMBRE_TABLA          STRING(MAX) NOT NULL,
  NOMBRE_COLUMNA        STRING(MAX) NOT NULL,
  POSICION              INT64,
  TIPO_DATO_BQ          STRING(MAX),
  ES_ANULABLE           BOOL,
  DESCRIPCION_COLUMNA   STRING(MAX),
  FECHA_CARGA           TIMESTAMP,
) PRIMARY KEY (NOMBRE_TABLA, NOMBRE_COLUMNA);

-- 2. Reglas de exclusión (restricciones): una fila por versión de regla.
-- Vigente = la mayor versión de cada regla; se aplica solo si estado_activo = true.
CREATE TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO (
  regla_id              STRING(80)  NOT NULL,
  version               INT64       NOT NULL,
  nombre                STRING(200) NOT NULL,
  descripcion           STRING(MAX),
  tipo_regla            STRING(20)  NOT NULL,   -- CONDICIONES | RENTA_PROSPECTO (regla con plantilla propia)
  aplica_a              STRING(10)  NOT NULL,   -- CLIENTE | PROSPECTO | AMBOS
  motivo_exclusion      STRING(200) NOT NULL,   -- comentario de exclusión que se informa
  efecto_oferta         STRING(20)  NOT NULL,   -- DAR_DE_BAJA | MANTENER (oferta vigente del RUT excluido)
  estado_activo         BOOL        NOT NULL,
  fecha_aplicacion      TIMESTAMP   NOT NULL,
  usuario_aplicador     STRING(256) NOT NULL,
  fecha_desactivacion   TIMESTAMP,
  usuario_desactivador  STRING(256),
  CONSTRAINT regla_tipo_valido CHECK (tipo_regla IN ('CONDICIONES', 'RENTA_PROSPECTO')),
  CONSTRAINT regla_aplica_valido CHECK (aplica_a IN ('CLIENTE', 'PROSPECTO', 'AMBOS')),
  CONSTRAINT regla_efecto_valido CHECK (efecto_oferta IN ('DAR_DE_BAJA', 'MANTENER')),
) PRIMARY KEY (regla_id, version);

-- 3. Condiciones de cada versión de regla. Cada una dice lo que el RUT debe cumplir para SEGUIR en el proceso.
-- Las condiciones de una regla se unen con Y, y las reglas vigentes también.
CREATE TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_CONDICION (
  regla_id              STRING(80)  NOT NULL,
  version               INT64       NOT NULL,
  condicion_id          INT64       NOT NULL,
  nombre_tabla          STRING(MAX) NOT NULL,   -- existe en METADATA_TABLONES_ORIGINACION
  nombre_columna        STRING(MAX) NOT NULL,
  operador              STRING(12)  NOT NULL,
  valor_corte           STRING(MAX),            -- IN: valores separados por coma; IS_NULL / IS_NOT_NULL: NULL
  valor_corte_hasta     STRING(MAX),            -- solo BETWEEN
  nulo_cumple           BOOL        NOT NULL,   -- true: si la columna viene NULL el RUT cumple (sin registro = sin deuda)
  CONSTRAINT condicion_operador_valido CHECK (
    operador IN ('=', '<>', '>', '>=', '<', '<=', 'BETWEEN', 'IN', 'IS_NULL', 'IS_NOT_NULL')),
) PRIMARY KEY (regla_id, version, condicion_id),
  INTERLEAVE IN PARENT mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO ON DELETE CASCADE;

-- 4. Novedades: qué columnas, al cambiar respecto de la carga anterior, hacen que el RUT se vuelva a evaluar.
CREATE TABLE mantenedor_propuesta.MANTENEDOR_NOVEDADES_FILTRO (
  nombre_tabla          STRING(MAX) NOT NULL,
  nombre_columna        STRING(MAX) NOT NULL,
  tipo_novedad          STRING(10)  NOT NULL,   -- LITERAL: cualquier cambio | RANGO: cambio de al menos monto_minimo
  monto_minimo          NUMERIC,                -- solo RANGO
  meses_minimos         INT64,                  -- solo RANGO
  descripcion           STRING(MAX),
  estado_activo         BOOL        NOT NULL,
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_actualizador  STRING(256) NOT NULL,
  CONSTRAINT novedad_tipo_valido CHECK (tipo_novedad IN ('LITERAL', 'RANGO')),
) PRIMARY KEY (nombre_tabla, nombre_columna);

-- 5. Excepciones por RUT: mandan sobre las reglas. SIEMPRE = se envía aunque no pase; NUNCA = no se envía.
CREATE TABLE mantenedor_propuesta.MANTENEDOR_EXCEPCION_RUT (
  rut                   INT64       NOT NULL,   -- sin dígito verificador, como en los tablones
  dv                    STRING(1)   NOT NULL,
  decision              STRING(10)  NOT NULL,   -- SIEMPRE | NUNCA
  motivo                STRING(200) NOT NULL,
  vigente_hasta         DATE,                   -- NULL = sin vencimiento
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_actualizador  STRING(256) NOT NULL,
  CONSTRAINT excepcion_decision_valida CHECK (decision IN ('SIEMPRE', 'NUNCA')),
) PRIMARY KEY (rut);

-- 6. Parámetros que el proceso usa (monto de exclusión de prospectos, vigencia de la renta ingresada, ...).
CREATE TABLE mantenedor_propuesta.MANTENEDOR_PARAMETROS_PROCESO (
  parametro             STRING(80)  NOT NULL,
  valor                 STRING(MAX) NOT NULL,
  tipo_dato             STRING(10)  NOT NULL,   -- NUMERIC | INT64 | STRING | DATE
  descripcion           STRING(MAX),
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_actualizador  STRING(256) NOT NULL,
) PRIMARY KEY (parametro);

-- 7. Control del envío. Cambio respecto de BICE: la clave es la fecha DESDE la que rige el estado, no un día suelto.
-- Estado vigente = la fila con la mayor fecha_desde <= hoy. Una pausa de varios días es una sola fila.
CREATE TABLE mantenedor_propuesta.MANTENEDOR_CONTROL_PAUSA (
  fecha_desde           DATE        NOT NULL,
  solicitar_pausa       BOOL        NOT NULL,
  tipo_envio            STRING(10)  NOT NULL,   -- NORMAL: solo RUT con novedades | MASIVO: toda la base
  motivo_operacion      STRING(MAX),
  fecha_actualizacion   TIMESTAMP   NOT NULL,
  usuario_operador      STRING(256) NOT NULL,
  CONSTRAINT pausa_tipo_valido CHECK (tipo_envio IN ('NORMAL', 'MASIVO')),
) PRIMARY KEY (fecha_desde);

-- Lo que lee el proceso: la versión vigente de cada regla activa, con sus condiciones y el tipo de cada columna.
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
