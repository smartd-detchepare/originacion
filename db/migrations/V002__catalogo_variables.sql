-- Catálogo de variables (T7.1): ficha editable por el rol Admin, independiente de los filtros.
-- Borrado lógico: `eliminado_en` no nulo = eliminada. `version` sube en cada escritura (control optimista).
CREATE TABLE mantenedor_config.variable (
  id                  STRING(36)  NOT NULL,   -- UUID v4 (las del seed llevan el id de la novedad: 'n_BCO_DEU_CON_CUO')
  codigo              STRING(80)  NOT NULL,   -- campo del tablón: 'BCO_DEU_CON_CUO'
  nombre              STRING(200) NOT NULL,
  diccionario         STRING(20)  NOT NULL,   -- BANCO | CMF | ESTRATEGIA | COMERCIAL | RENTA
  tipo                STRING(10)  NOT NULL,   -- literal | rango
  descripcion         STRING(500) NOT NULL,   -- puede ser ''
  activa              BOOL        NOT NULL,
  version             INT64       NOT NULL,
  eliminado_en        TIMESTAMP,              -- NULL = vigente (sin commit timestamp: la columna generada de abajo depende de ella)
  creado_en           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_por     STRING(256) NOT NULL,   -- correo o 'carga-inicial'
  -- Código "vigente": solo existe mientras la ficha no está eliminada. Sostiene el índice único de abajo.
  codigo_vigente      STRING(80) AS (IF(eliminado_en IS NULL, codigo, NULL)) STORED,
  CONSTRAINT variable_diccionario_valido CHECK (diccionario IN ('BANCO', 'CMF', 'ESTRATEGIA', 'COMERCIAL', 'RENTA')),
  CONSTRAINT variable_tipo_valido CHECK (tipo IN ('literal', 'rango')),
) PRIMARY KEY (id);

-- Un código no puede repetirse entre las fichas no eliminadas (las eliminadas quedan fuera del índice).
CREATE UNIQUE NULL_FILTERED INDEX mantenedor_config.variable_codigo_unico ON mantenedor_config.variable (codigo_vigente);
CREATE INDEX mantenedor_config.variable_por_diccionario ON mantenedor_config.variable (diccionario, codigo);
