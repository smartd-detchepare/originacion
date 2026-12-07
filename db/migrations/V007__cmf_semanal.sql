-- Fase 15 (doc 18): las reglas CMF semanales se publican con la plantilla `CMF_SEMANAL`, que agrega la condición de
-- fecha (el corte semanal de CMF debe ser más nuevo que el mensual). El CHECK de `tipo_regla` debe aceptarla.
-- En Spanner un CHECK no se modifica: se borra y se crea de nuevo. `RENTA_PROSPECTO` se mantiene por compatibilidad.
ALTER TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO DROP CONSTRAINT regla_tipo_valido;
ALTER TABLE mantenedor_propuesta.MANTENEDOR_REGLAS_FILTRO ADD CONSTRAINT regla_tipo_valido CHECK (tipo_regla IN ('CONDICIONES', 'RENTA_PROSPECTO', 'CMF_SEMANAL'));
