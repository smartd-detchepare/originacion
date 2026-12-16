-- Ajuste BBP v1.2 (11-12-2026): nombres de restricciones, columnas elegibles y novedades. Lleva una base con datos a la carga actual.
-- Origen: db/seed/definiciones.ts. Generado con `npm run db:ajuste-bbp-v1-2-sql`; no editar a mano.
-- Hace: cambia nombre y definición de 16 restricciones (y la columna de Nivel de Renta), cambia definición y orden de 12 novedades,
-- inserta 17 novedades nuevas, da de baja 3 y sube la versión de config_estado.
-- No toca `valor` ni `activo` de lo que ya existe (lo que editaron los analistas se conserva).
-- Se puede correr más de una vez: el resultado es el mismo (cada corrida sube las versiones de las filas que actualiza).
-- En Spanner Studio cada sentencia debe correr por separado (en su propia transacción). No escribe filas en `auditoria`.
-- Después de correrlo, republicar la propuesta (db/scripts/publicar-propuesta.ts).

-- Restricciones: nombre del BBP y columnas elegibles
UPDATE mantenedor_config.filtro SET nombre = 'Nivel de Renta', definicion = JSON '{"aplica":"Prospectos","motivo":"Renta menor a mercado objetivo","label":"Renta mínima","fmt":"clp","min":0,"max":5000000,"step":50000,"dir":"right","inv":"<","excluye":{"operador":"<"},"desc":"Excluye a los prospectos (personas sin cuenta en BICE) cuya renta es menor que el mínimo definido. Si no hay dato de renta, no se excluye."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_renta_min' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Castigo Directo 60M', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12,24,36,48,60],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas castigadas a su nombre en el sistema financiero (CMF), es decir, deudas que un banco dio por incobrables, en el período revisado y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_dir_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Vencido Directo 36M', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12,24,36],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas vencidas a su nombre en el sistema financiero (CMF), con 90 días o más de atraso, en el período revisado y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_dir_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Moroso Directo 1M', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas morosas a su nombre en el sistema financiero (CMF), con atrasos de menos de 90 días, en el último mes y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_mora_dir_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Castigo Indirecto 12M', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien es aval o codeudor de deudas castigadas en el sistema financiero (CMF), en el período revisado y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_ind_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Vencido Indirecto 1M', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien es aval o codeudor de deudas vencidas en el sistema financiero (CMF), en el último mes y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_ind_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Normalización, últimos 6 meses', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":"=","valor":1},"desc":"Excluye a quien estuvo en cobranza o normalización de deudas en BICE en los últimos 6 meses."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_norm' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Castigos internos, últimos 60 meses', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene deudas castigadas en BICE en los últimos 5 años."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_int' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Vencido interno, últimos 36 meses', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene deudas vencidas en BICE en los últimos 3 años."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_int' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Moroso interno 1 mes', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene pagos atrasados en BICE en el último mes."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_mora_int' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Renegociado, últimos 6 meses', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":"=","valor":1},"desc":"Excluye a quien renegoció una deuda con BICE en los últimos 6 meses."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_rene' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Mora CMF Semanal', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda morosa (30 a 90 días de atraso) en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_mora_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Vencida CMF Semanal', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda vencida a su nombre en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Castigo CMF Semanal', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda castigada a su nombre en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Vencido Indirecto CMF Semanal', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece como aval o codeudor de una deuda vencida en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_ind_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET nombre = 'Castigo Indirecto CMF Semanal', definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece como aval o codeudor de una deuda castigada en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_ind_sem' AND etapa = 'RESTRICCION';

-- Nivel de Renta: el campo de renta es RENTA.RTA_FINAL_MONTO (BICE, 16-12)
UPDATE mantenedor_config.filtro SET codigos = ['RTA_FINAL_MONTO'], version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_renta_min' AND etapa = 'RESTRICCION';

-- Novedades que cambian
UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo Oferta","regla":"Recalcular si (BCO_DEU_CON_CUO - BCO_DEU_CON_CUO_1) > M$500 y BCO_FECHA_PROCESO > BCO_FECHA_PROCESO_1 + 1 mes","missing":false,"inactiva":false}', orden = 0, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_BCO_DEU_CON_CUO' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo Límite","regla":"Recalcular si (BCO_DEU_CON_TAR_P - BCO_DEU_CON_TAR_1) > M$500 y BCO_FECHA_PROCESO > BCO_FECHA_PROCESO_1 + 1 mes","missing":false,"inactiva":false}', orden = 1, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_BCO_DEU_CON_TAR_P' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo Límite","regla":"Recalcular si (BCO_DEU_CON_TAR_D - BCO_DEU_CON_TAR_D_1) > M$500 y BCO_FECHA_PROCESO > BCO_FECHA_PROCESO_1 + 1 mes","missing":false,"inactiva":false}', orden = 2, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_BCO_DEU_CON_TAR_D' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo Límite","regla":"Recalcular si (BCO_DEU_CON_LIN - BCO_DEU_CON_LIN_1) > M$500 y BCO_FECHA_PROCESO > BCO_FECHA_PROCESO_1 + 1 mes","missing":false,"inactiva":false}', orden = 3, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_BCO_DEU_CON_LIN' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Cálculo de la oferta","missing":false,"inactiva":false}', orden = 114, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_TIPO_RENTA' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo Oferta","missing":false,"inactiva":false}', orden = 115, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_CUPO_NACIONAL' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo Oferta","missing":false,"inactiva":false}', orden = 116, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_CUPO_INTERNAC' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Cupo de la línea de crédito","missing":false,"inactiva":false}', orden = 119, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_CUPO_LINEA_CREDITO' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Renta pas del cliente","missing":false,"inactiva":false}', orden = 120, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_RENTA_PAS' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo oferta por Onboarding","missing":false,"inactiva":false}', orden = 122, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_RTA_DIGITAL_1_6_MONTO' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Cálculo de Oferta","missing":false,"inactiva":false}', orden = 123, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_RTA_FINAL_MONTO' AND etapa = 'NOVEDAD';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"detalle":"Recálculo oferta por simulación","missing":true,"inactiva":false}', orden = 124, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'n_RTA_SIMUL_RENTA' AND etapa = 'NOVEDAD';

-- Novedades nuevas
INSERT OR IGNORE INTO mantenedor_config.filtro (id, etapa, grupo, nombre, codigos, tipo, definicion, orden, activo, valor, version, actualizado_por, actualizado_nombre, actualizado_en, eliminado) VALUES
('n_FUNCIONARIO_GRUPO', 'NOVEDAD', 'COMERCIAL', 'FUNCIONARIO_GRUPO', ['FUNCIONARIO_GRUPO'], 'literal', JSON '{"detalle":"","missing":false,"inactiva":false}', 117, true, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_SEGMENTO_QP', 'NOVEDAD', 'COMERCIAL', 'SEGMENTO_QP', ['SEGMENTO_QP'], 'literal', JSON '{"detalle":"Recálculo Endeudamiento Consumo","missing":false,"inactiva":false}', 118, true, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_PATRIMONIO', 'NOVEDAD', 'COMERCIAL', 'PATRIMONIO', ['PATRIMONIO'], 'literal', JSON '{"detalle":"","missing":false,"inactiva":false}', 121, true, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_RTA_EVAL_1_6_MONTO', 'NOVEDAD', 'RENTA', 'RTA_EVAL_1_6_MONTO', ['RTA_EVAL_1_6_MONTO'], 'literal', JSON '{"detalle":"Renta Digital, monto (última fecha), 1 a 6 meses de antigüedad","missing":false,"inactiva":false}', 125, true, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_SCORE_COMP', 'NOVEDAD', 'ADICIONAL', 'SCORE_COMP', ['SCORE_COMP'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 126, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_CARTERA_SUB_INC', 'NOVEDAD', 'ADICIONAL', 'CARTERA_SUB_INC', ['CARTERA_SUB_INC'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 127, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_PLAFT', 'NOVEDAD', 'ADICIONAL', 'FLG_PLAFT', ['FLG_PLAFT'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 128, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_MARCA_PLAT_COM', 'NOVEDAD', 'ADICIONAL', 'FLG_MARCA_PLAT_COM', ['FLG_MARCA_PLAT_COM'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 129, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_SERNAC_NO_MOLESTAR', 'NOVEDAD', 'ADICIONAL', 'FLG_SERNAC_NO_MOLESTAR', ['FLG_SERNAC_NO_MOLESTAR'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 130, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_MAC_APROB_CRED_HIP', 'NOVEDAD', 'ADICIONAL', 'FLG_MAC_APROB_CRED_HIP', ['FLG_MAC_APROB_CRED_HIP'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 131, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_MAC_APROB_ALZAM', 'NOVEDAD', 'ADICIONAL', 'FLG_MAC_APROB_ALZAM', ['FLG_MAC_APROB_ALZAM'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 132, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_RIB_APROBADO', 'NOVEDAD', 'ADICIONAL', 'FLG_RIB_APROBADO', ['FLG_RIB_APROBADO'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 133, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_CLASIFICACION_SCORE', 'NOVEDAD', 'ADICIONAL', 'CLASIFICACION_SCORE', ['CLASIFICACION_SCORE'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 134, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_SCORE_INICIACION', 'NOVEDAD', 'ADICIONAL', 'SCORE_INICIACION', ['SCORE_INICIACION'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 135, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_SCORE_PI', 'NOVEDAD', 'ADICIONAL', 'SCORE_PI', ['SCORE_PI'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 136, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_RELAC_EJEC_BCO', 'NOVEDAD', 'ADICIONAL', 'FLG_RELAC_EJEC_BCO', ['FLG_RELAC_EJEC_BCO'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 137, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false),
('n_FLG_JUICIO', 'NOVEDAD', 'ADICIONAL', 'FLG_JUICIO', ['FLG_JUICIO'], 'literal', JSON '{"detalle":"Por definir","regla":"Por definir","missing":true,"inactiva":false}', 138, false, JSON '{}', 1, 'carga-inicial', 'Carga inicial', PENDING_COMMIT_TIMESTAMP(), false);

-- Novedades que salen
UPDATE mantenedor_config.filtro SET eliminado = true, version = version + 1, actualizado_por = 'ajuste-bbp-v1-2', actualizado_nombre = 'Ajuste BBP v1.2', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id IN ('n_PAU_REN_LIQ_UF', 'n_SEGMENTO', 'n_RTA_FINAL_TIPO') AND etapa = 'NOVEDAD' AND eliminado = false;

-- config_estado
UPDATE mantenedor_config.config_estado SET version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'global';
