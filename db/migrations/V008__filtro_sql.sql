-- T15.8 (fase 15): el WHERE de los tablones queda guardado en una tabla en cada guardado que publica, para que otro
-- sistema lo lea con una consulta (por ejemplo BigQuery con EXECUTE IMMEDIATE) y no tenga que armarlo.
-- Es el mismo texto que muestra «Ver SQL» (Reglas aplicadas, solo Admin). Se escribe en la misma transacción que el
-- resto de lo publicado y solo cuando el texto cambió: una fila por cambio, así queda el historial.
-- Las excepciones de RUT con fecha de término llevan esa fecha dentro del SQL, por eso el texto sigue siendo correcto
-- aunque pasen días sin guardar.
--
-- Consulta típica (el último texto):
--   SELECT sql_where FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL ORDER BY generado_en DESC LIMIT 1
CREATE TABLE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL (
  generado_en   TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),  -- instante del guardado (hora del commit)
  sql_where     STRING(MAX) NOT NULL,                                          -- comentarios de encabezado + WHERE + cuerpo
  avisos        ARRAY<STRING(MAX)>,                                            -- reglas sin condiciones, pausa, etc. (igual que V001)
  generado_por  STRING(256),                                                   -- correo de quien guardó
) PRIMARY KEY (generado_en);
