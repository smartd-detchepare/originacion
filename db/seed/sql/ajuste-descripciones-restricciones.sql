-- Ajuste de descripciones (T15.6): actualiza la descripción de las restricciones en una base con datos.
-- Origen: db/seed/definiciones.ts. Generado con `npm run db:ajuste-descripciones-sql`; no editar a mano.
-- Hace: reemplaza `definicion` de 16 restricciones y sube la versión de cada una y la de config_estado.
-- No toca `activo` ni `valor` (lo que editaron los analistas se conserva).
-- En Spanner Studio se corre una sentencia por transacción (cada una por separado). No escribe filas en `auditoria`.
-- Se puede correr más de una vez: el resultado es el mismo (cada corrida sube las versiones).
-- Después de correrlo, republicar la propuesta (db/scripts/publicar-propuesta.ts).

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Prospectos","motivo":"Renta menor a mercado objetivo","label":"Renta mínima","fmt":"clp","min":0,"max":5000000,"step":50000,"dir":"right","inv":"<","excluye":{"operador":"<"},"desc":"Excluye a los prospectos (personas sin cuenta en BICE) cuya renta es menor que el mínimo definido. Si no hay dato de renta, no se excluye."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_renta_min' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12,24,36,48,60],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas castigadas a su nombre en el sistema financiero (CMF), es decir, deudas que un banco dio por incobrables, en el período revisado y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_dir_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12,24,36],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas vencidas a su nombre en el sistema financiero (CMF), con 90 días o más de atraso, en el período revisado y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_dir_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien tiene deudas morosas a su nombre en el sistema financiero (CMF), con atrasos de menos de 90 días, en el último mes y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_mora_dir_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien es aval o codeudor de deudas castigadas en el sistema financiero (CMF), en el período revisado y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_ind_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","buckets":[1,6,12],"hasMonto":true,"excluye":{"operador":">"},"desc":"Excluye a quien es aval o codeudor de deudas vencidas en el sistema financiero (CMF), en el último mes y sobre el monto tolerado."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_ind_cmf' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":"=","valor":1},"desc":"Excluye a quien estuvo en cobranza o normalización de deudas en BICE en los últimos 6 meses."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_norm' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene deudas castigadas en BICE en los últimos 5 años."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_int' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene deudas vencidas en BICE en los últimos 3 años."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_int' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"desc":"Excluye a quien tiene pagos atrasados en BICE en el último mes."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_mora_int' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","elegirColumnas":true,"excluye":{"operador":"=","valor":1},"desc":"Excluye a quien renegoció una deuda con BICE en los últimos 6 meses."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_rene' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda morosa (30 a 90 días de atraso) en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_mora_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda vencida a su nombre en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece con deuda castigada a su nombre en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece como aval o codeudor de una deuda vencida en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_venc_ind_sem' AND etapa = 'RESTRICCION';

UPDATE mantenedor_config.filtro SET definicion = JSON '{"aplica":"Ambos","motivo":"Mal comportamiento de pago","excluye":{"operador":">","valor":0},"plantilla":"CMF_SEMANAL","desc":"Excluye a quien aparece como aval o codeudor de una deuda castigada en el informe semanal de la CMF. Solo se aplica cuando ese informe es más reciente que el mensual."}', version = version + 1, actualizado_por = 'ajuste-descripciones', actualizado_nombre = 'Ajuste de descripciones', actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'r_cast_ind_sem' AND etapa = 'RESTRICCION';

-- config_estado
UPDATE mantenedor_config.config_estado SET version = version + 1, actualizado_en = PENDING_COMMIT_TIMESTAMP()
WHERE id = 'global';
