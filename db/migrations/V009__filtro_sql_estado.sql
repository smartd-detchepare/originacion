-- T15.9 (fase 15): MANTENEDOR_FILTRO_SQL gana la columna `estado`: true solo en la última fila (la vigente) y false en
-- todas las anteriores. Así el otro sistema lee el filtro sin ordenar:
--   SELECT sql_where FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL WHERE estado
-- La migración es solo DDL: las filas que ya existían quedan en false. La API (en cada guardado que publica) y
-- `npm run db:propuesta` dejan exactamente una fila en true: la de `generado_en` más reciente.
ALTER TABLE mantenedor_propuesta.MANTENEDOR_FILTRO_SQL ADD COLUMN estado BOOL NOT NULL DEFAULT (FALSE);
