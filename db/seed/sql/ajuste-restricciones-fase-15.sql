-- Ajuste de la fase 15 (doc 18): restricciones finales. Lleva una base con datos a la lista final de 16.
-- Origen: db/seed/definiciones.ts. Generado con `npm run db:ajuste-fase-15-sql`; no editar a mano.
-- Hace: actualiza 14 restricciones que se mantienen, inserta 2 nuevas, marca 16 como eliminadas y sube la versión de config_estado.
-- ADVERTENCIA: PISA el valor y la definición de las 14 reglas que se mantienen (nombre, grupo, códigos,
-- tipo, definición, orden, activo y valor vuelven a los de la lista final), incluido lo que editaron los analistas.
-- Se puede correr más de una vez: el resultado es el mismo (cada corrida sube las versiones).
-- En Spanner Studio cada sentencia debe correr por separado (en su propia transacción). No escribe filas en `auditoria`.
-- Después de correrlo, republicar la propuesta (db/scripts/publicar-propuesta.ts).

-- Restricciones que se mantienen
UPDATE mantenedor_config.filtro SET nombre = 'Nivel de Renta', grupo = 'renta', codigos = ['RTA_FINAL_MONTO'],
  tipo = 'slider', definicion = JSON '{"aplica":"Prospectos","motivo":"Renta menor a mercado objetivo","label":"Renta mínima","fmt":"clp","min":0,"max":5000000,"step":50000,"dir":"right","inv":"<","excluye":{"operador":"<"},"desc":"Excluye a los prospectos (personas sin cuenta en BICE) cuya renta es menor que el mínimo definido. Si no hay dato de renta, no se excluye."}', orden = 0,
  activo = true, valor = JSON '{"value":2100000}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_renta_min';

UPDATE mantenedor_config.filtro SET nombre = 'Castigo Directo 60M', grupo = 'cmf', codigos = ['CMF_SDO_CAS_DIR_1', 'CAST_CMF_2_6', 'CAST_CMF_7_12', 'CAST_CMF_13_24', 'CAST_CMF_25_36', 'CAST_CMF_37_48', 'CAST_CMF_49_60'],
  tipo = 'window', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12,24,36,48,60],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas castigadas a su nombre en el sistema financiero (CMF), es decir, deudas que un banco dio por incobrables, en el período revisado y sobre el monto tolerado."}', orden = 1,
  activo = true, valor = JSON '{"meses":60,"monto":0,"columnas":["CMF_SDO_CAS_DIR_1","CAST_CMF_2_6","CAST_CMF_7_12","CAST_CMF_13_24","CAST_CMF_25_36","CAST_CMF_37_48","CAST_CMF_49_60"]}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_cast_dir_cmf';

UPDATE mantenedor_config.filtro SET nombre = 'Vencido Directo 36M', grupo = 'cmf', codigos = ['CMF_VENCIDO_TOTAL_1', 'VENC_CMF_2_6', 'VENC_CMF_7_12'],
  tipo = 'window', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12,24,36],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas vencidas a su nombre en el sistema financiero (CMF), con 90 días o más de atraso, en el período revisado y sobre el monto tolerado."}', orden = 2,
  activo = true, valor = JSON '{"meses":12,"monto":0,"columnas":["CMF_VENCIDO_TOTAL_1","VENC_CMF_2_6","VENC_CMF_7_12"]}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_venc_dir_cmf';

UPDATE mantenedor_config.filtro SET nombre = 'Moroso Directo 1M', grupo = 'cmf', codigos = ['CMF_MORA_TOTAL_1'],
  tipo = 'window', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas morosas a su nombre en el sistema financiero (CMF), con atrasos de menos de 90 días, en el último mes y sobre el monto tolerado."}', orden = 3,
  activo = true, valor = JSON '{"meses":1,"monto":0,"columnas":["CMF_MORA_TOTAL_1"]}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_mora_dir_cmf';

UPDATE mantenedor_config.filtro SET nombre = 'Castigo Indirecto 12M', grupo = 'cmf', codigos = ['CMF_SDO_CAS_IND_1', 'CAST_INDIR_CMF_2_6', 'CAST_INDIR_CMF_7_12'],
  tipo = 'window', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien es aval o codeudor de deudas castigadas en el sistema financiero (CMF), en el período revisado y sobre el monto tolerado."}', orden = 4,
  activo = true, valor = JSON '{"meses":12,"monto":0,"columnas":["CMF_SDO_CAS_IND_1","CAST_INDIR_CMF_2_6","CAST_INDIR_CMF_7_12"]}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_cast_ind_cmf';

UPDATE mantenedor_config.filtro SET nombre = 'Vencido Indirecto 1M', grupo = 'cmf', codigos = ['CMF_DEU_IND_VEN_1'],
  tipo = 'window', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien es aval o codeudor de deudas vencidas en el sistema financiero (CMF), en el último mes y sobre el monto tolerado."}', orden = 5,
  activo = true, valor = JSON '{"meses":1,"monto":0,"columnas":["CMF_DEU_IND_VEN_1"]}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_venc_ind_cmf';

UPDATE mantenedor_config.filtro SET nombre = 'Normalización, últimos 6 meses', grupo = 'interno', codigos = ['NORM_INT_1_3', 'NORM_INT_4_6'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":"=","valor":1},"desc":"Excluye a quien estuvo en cobranza o normalización de deudas en BICE en los últimos 6 meses."}', orden = 6,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_norm';

UPDATE mantenedor_config.filtro SET nombre = 'Castigos internos, últimos 60 meses', grupo = 'interno', codigos = ['CAST_INT_1', 'CAST_INT_2_6', 'CAST_INT_7_12', 'CAST_INT_13_24', 'CAST_INT_25_36', 'CAST_INT_37_48', 'CAST_INT_49_60'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene deudas castigadas en BICE en los últimos 5 años."}', orden = 7,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_cast_int';

UPDATE mantenedor_config.filtro SET nombre = 'Vencido interno, últimos 36 meses', grupo = 'interno', codigos = ['VENC_INT_1', 'VENC_INT_2_6', 'VENC_INT_7_12', 'VENC_INT_13_24', 'VENC_INT_25_36'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene deudas vencidas en BICE en los últimos 3 años."}', orden = 8,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_venc_int';

UPDATE mantenedor_config.filtro SET nombre = 'Moroso interno 1 mes', grupo = 'interno', codigos = ['MOR_INT_1'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene pagos atrasados en BICE en el último mes."}', orden = 9,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_mora_int';

UPDATE mantenedor_config.filtro SET nombre = 'Renegociado, últimos 6 meses', grupo = 'interno', codigos = ['RENE_INT_1_3', 'RENE_INT_4_6'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":"=","valor":1},"desc":"Excluye a quien renegoció una deuda con BICE en los últimos 6 meses."}', orden = 10,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_rene';

UPDATE mantenedor_config.filtro SET nombre = 'Mora CMF Semanal', grupo = 'semanal', codigos = ['CMF_DEU_MRS_30_90'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda morosa (30 a 90 días de atraso) en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', orden = 11,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_mora_sem';

UPDATE mantenedor_config.filtro SET nombre = 'Vencida CMF Semanal', grupo = 'semanal', codigos = ['CMF_DEU_DIR_VEN_180_3ANOS', 'CMF_DEU_DIR_VEN'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda vencida a su nombre en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', orden = 12,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_venc_sem';

UPDATE mantenedor_config.filtro SET nombre = 'Castigo CMF Semanal', grupo = 'semanal', codigos = ['CMF_SDO_CAS_DIR'],
  tipo = 'flag', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda castigada a su nombre en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', orden = 13,
  activo = true, valor = JSON '{"value":true}', version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP(), eliminado = false
WHERE id = 'r_cast_sem';

-- Restricciones nuevas
INSERT OR IGNORE INTO mantenedor_config.filtro (id, etapa, grupo, nombre, codigos, tipo, definicion, orden, activo, valor, version, actualizado_por, actualizado_nombre, actualizado_en, eliminado) VALUES
('r_venc_ind_sem', 'RESTRICCION', 'semanal', 'Vencido Indirecto CMF Semanal', ['CMF_DEU_IND_VEN'], 'flag', JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece como aval o codeudor de una deuda vencida en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', 14, true, JSON '{"value":true}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('r_cast_ind_sem', 'RESTRICCION', 'semanal', 'Castigo Indirecto CMF Semanal', ['CMF_SDO_CAS_IND'], 'flag', JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece como aval o codeudor de una deuda castigada en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', 15, true, JSON '{"value":true}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false);

-- Restricciones eliminadas
UPDATE mantenedor_config.filtro SET eliminado = true, version = version + 1, actualizado_por = 'ajuste-fase-15', actualizado_nombre = 'Ajuste fase 15', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id IN ('r_renta_vig', 'r_sobregiro', 'r_prot_int', 'r_tc_onb', 'r_reserva', 'r_pep', 'r_compliance', 'r_bloq_com', 'r_cesante', 'r_beneficio', 'r_casa_com', 'r_fallecido', 'r_extranjero', 'r_edad', 'r_uso_linea', 'r_antig_cmf') AND eliminado = false;

-- config_estado
UPDATE mantenedor_config.config_estado SET version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'global';
