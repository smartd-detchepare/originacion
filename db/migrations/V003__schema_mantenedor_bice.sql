-- Schema `mantenedor` tal como existe en el Spanner de BICE (ambiente development).
-- Fuente: capturas y exportación JSON en `schema_originacion_development/` (entregadas por BICE, 26-11-2026).
-- Se copian nombres y mayúsculas tal cual. Lo que las capturas no muestran se marca como «supuesto».
-- Es el contrato con ingeniería de datos: la metadata de los tablones entra y las reglas y la pausa salen.
CREATE SCHEMA mantenedor;

-- Catálogo de columnas de los tablones de BigQuery (BANCO, CLIENTE, CMF, COMERCIAL, ESTRATEGIA, RENTA).
-- Lo carga ingeniería de datos; el mantenedor solo lo lee.
CREATE TABLE mantenedor.METADATA_TABLONES_ORIGINACION (
  NOMBRE_TABLA          STRING(MAX) NOT NULL,
  NOMBRE_COLUMNA        STRING(MAX) NOT NULL,
  POSICION              INT64,
  TIPO_DATO_BQ          STRING(MAX),          -- NUMERIC | INT64 | STRING | DATETIME
  ES_ANULABLE           BOOL,
  DESCRIPCION_COLUMNA   STRING(MAX),
  FECHA_CARGA           TIMESTAMP,
) PRIMARY KEY (NOMBRE_TABLA, NOMBRE_COLUMNA);

-- Reglas de exclusión que ingeniería de datos lee para armar la consulta del envío a Experian.
-- Una fila = una condición «campo operador valor» por versión de la regla.
CREATE TABLE mantenedor.MANTENEDOR_REGLAS_FILTRO (
  regla_id              STRING(MAX) NOT NULL,
  version               INT64       NOT NULL,
  campo_evaluado        STRING(MAX),          -- 'TABLA.COLUMNA' (ej. 'CMF.CMF_SDO_CAS_DIR')
  operador              STRING(MAX),          -- '=', '>', 'IS NOT', ...
  valor_corte           STRING(MAX),          -- siempre texto; el tipo va en tipo_dato
  tipo_dato             STRING(MAX),          -- NUMERIC | STRING
  descripcion           STRING(MAX),
  estado_activo         BOOL,
  fecha_aplicacion      TIMESTAMP,
  usuario_aplicador     STRING(MAX),
  fecha_desactivacion   TIMESTAMP,            -- supuesto: TIMESTAMP (oculto en la captura); el JSON trae '' si no aplica
  usuario_desactivador  STRING(MAX),          -- supuesto: STRING (oculto en la captura)
) PRIMARY KEY (regla_id, version);

-- Pausa del envío por día de proceso. Sin fila para el día = el proceso corre normal (supuesto, por confirmar).
CREATE TABLE mantenedor.MANTENEDOR_CONTROL_PAUSA (
  fecha_proceso         DATE        NOT NULL,
  solicitar_pausa       BOOL,
  tipo_envio            STRING(MAX),          -- NORMAL | MASIVO
  motivo_operacion      STRING(MAX),
  fecha_actualizacion   TIMESTAMP,
  usuario_operador      STRING(MAX),
) PRIMARY KEY (fecha_proceso);
