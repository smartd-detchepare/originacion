-- Fase 14 (doc 17): el catálogo de variables deja de ser un CRUD y pasa a listar en solo lectura la metadata de los
-- tablones (METADATA_TABLONES_ORIGINACION). La tabla `variable` (V002) ya no tiene uso, así que se elimina con sus índices.
-- Los eventos antiguos de auditoría con entidad 'variable' se conservan: el Registro de actividad toma su nombre del código guardado.
DROP INDEX mantenedor_config.variable_codigo_unico;
DROP INDEX mantenedor_config.variable_por_diccionario;
DROP TABLE mantenedor_config.variable;
