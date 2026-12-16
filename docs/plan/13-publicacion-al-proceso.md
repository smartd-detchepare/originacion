# Publicación al proceso de filtros (fase 11)

Plan para que cada guardado del mantenedor quede publicado en las tablas que lee el proceso diario de ingeniería de datos. Hoy esas tablas (`mantenedor_propuesta`) solo se llenan con el seed o con `npm run db:propuesta`. La comparación entre el schema de BICE y la propuesta está en el doc «Contrato de datos», pestaña «Revisión del schema de BICE».

Preparado el 30-11-2026, a pedido del usuario. Revisado por Opus en dos rondas: 6 cambios en la ronda 1; en la ronda 2, la versión publicada se desacopló de la del filtro y se tomaron sus 2 sugerencias (fila de control repetida, lectura de excepciones solo cuando hace falta).

## Situación actual

| Pieza | Dónde está | Estado |
| --- | --- | --- |
| Traducción de la configuración a reglas, condiciones, novedades, excepciones, parámetros y control | `db/seed/propuesta.ts` (`construirPropuesta`, función pura) | Hecha y probada, pero vive en `db/`, que la API no puede importar |
| Escritura en el schema | `db/scripts/publicar-propuesta.ts` | Borra y reescribe todo, fuera de la app, contra el emulador y con el schema fijo |
| Guardado de la configuración | `api/src/configuracion/cambios.service.ts` (`POST /configuracion/cambios`) y `api/src/excepciones/excepciones.service.ts` | Una transacción con escritura y auditoría; no publica |
| Metadata de los tablones | `mantenedor_propuesta.METADATA_TABLONES_ORIGINACION` | La carga ingeniería de datos; en local, el seed desde `db/seed/bice/` |

## Objetivo

Un guardado confirmado = configuración, auditoría **y publicación** escritas en la misma transacción. Si la publicación falla, no se guarda nada (igual que hoy con 409 y 423). El proceso nocturno lee la publicación; el bloqueo horario (23:00–04:00) ya impide cambios mientras corre.

## Diseño

1. **Traducción compartida.** `construirPropuesta` y sus tipos pasan a `contracts/src/publicacion/` (pura, sin Spanner). Recibe los ítems con el tipo `ItemConfig` de contracts (sin tipos duplicados) y una opción `incluir` para apagar tablas (excepciones hoy; novedades o parámetros si BICE responde que ya los lee de otra fuente). `db/` pasa a depender de `@originacion/contracts` y sus scripts compilan contracts antes de correr.
2. **Leer todo antes de escribir.** Después de un DML con `PENDING_COMMIT_TIMESTAMP`, Spanner no deja leer esa tabla en la misma transacción. Por eso, dentro de la transacción y **antes** de `actualizarItems`, se lee una sola vez: la configuración completa (`filtro` y `parametro_proceso`; `excepcion_rut` solo en el guardado de excepciones, porque puede tener miles de filas; reemplaza el `leerItems(tx, ids)` actual), la metadata y lo publicado. El lote se aplica en memoria sobre esa lectura. Las fechas y autores publicados salen de `ahora` (reloj del servidor) y del usuario del guardado.
3. **Módulo `api/src/publicacion/`.**
   - `PublicacionRepository`: único lugar con SQL del schema publicado. Los valores van siempre como parámetros. El nombre del schema es un identificador (no puede ser parámetro): se interpola solo desde la configuración validada.
   - `PublicacionService.publicar(tx, lecturaPrevia, loteEnMemoria, usuario, ahora)`: corre `construirPropuesta` entera y la compara con lo publicado.
   - Se llama desde `cambios.service.ts` y `excepciones.service.ts`, dentro de la misma transacción. La función de la transacción no tiene efectos fuera (Spanner puede reintentarla).
4. **Cómo se compara y qué se escribe.** Se compara solo por columnas de negocio, nunca por `fecha_*` ni `usuario_*` (las fechas publicadas nunca coinciden con las de la configuración).
   - **Reglas y condiciones**: la versión publicada **no** es la del filtro. Versión nueva = máxima publicada de esa regla + 1, y solo cuando cambia el negocio de la regla o de sus condiciones (incluido `estado_activo`). Guardar sin cambio de negocio no crea versión. Las versiones anteriores quedan como historial; la vigente es la mayor (vista `V_REGLAS_VIGENTES`). Desactivar = versión nueva con `estado_activo = false`, `fecha_desactivacion` y `usuario_desactivador`. Las reglas que salen de varios ítems (`r_renta_min` usa también `r_renta_vig`) se comparan por su resultado, no por el ítem tocado.
   - **Novedades y parámetros** (incluidos los que salen de `r_renta_min` y `p_ventana`): insertar, actualizar o borrar por clave natural para que queden iguales a la traducción. El historial queda en la auditoría.
   - **Excepciones**: igual que novedades, solo si `FEATURE_EXCEPCIONES=true`. Con la opción apagada no se publican y se borran las que haya, para que el proceso no aplique excepciones que la interfaz no muestra.
   - **Control del envío**: la traducción da hasta 3 filas (hoy, día siguiente al fin de la pausa, día siguiente al fin del full). Se comparan solo las filas con `fecha_desde >= hoy`: se insertan o actualizan las de la traducción y se borran las futuras que sobran. La fila de hoy se omite si en negocio es igual al estado vigente (la de mayor `fecha_desde` anterior a hoy), para no crear una fila por cada día con guardados. Las pasadas quedan como historial.
   - Como siempre se compara contra la traducción completa, la publicación se corrige sola en el siguiente guardado aunque haya estado apagada o desalineada.
5. **Configuración.**
   - `PUBLICACION_SCHEMA` (por defecto `mantenedor_propuesta`): cuando BICE adopte la propuesta en su schema `mantenedor`, solo se cambia la variable. Se valida con `^[A-Za-z_][A-Za-z0-9_]{0,127}$` y una prueba rechaza `x;DROP`.
   - `PUBLICACION_HABILITADA` (por defecto `true`): permite apagarla en un ambiente que no tenga las tablas.
6. **Restricciones que no se pueden traducir** (desde la fase 15, ninguna de las 16 de la lista final): se publican como regla sin condiciones con la nota en `descripcion`, como hace el seed. La pantalla Restricciones muestra un aviso «No se publica al proceso» en esas filas.
7. **Carga y resincronización.**
   - Ambiente nuevo: `02-datos.sql` trae la publicación completa.
   - En producción no hay paso aparte: el siguiente guardado deja la publicación igual a la traducción (punto 4).
   - `npm run db:propuesta` queda **solo para local**: borra el historial y reescribe todo (ahí la versión publicada puede seguir siendo la del filtro, porque parte de cero). Lee `PUBLICACION_SCHEMA` y `FEATURE_EXCEPCIONES`, igual que `db:where`.
8. **Sin cambios:** catálogo de variables y usuarios (no se publican), Teams (sigue notificando después del commit).

## Cambios de la fase 15 (contrato con ingeniería de datos)

Detalle de la lista final en [doc 18](18-restricciones-finales.md). Estos cambios afectan lo que lee el proceso.

### Tipo de regla `CMF_SEMANAL`

- Va en `MANTENEDOR_REGLAS_FILTRO.tipo_regla`. La migración `V007` agrega el valor al CHECK `regla_tipo_valido`, junto a `CONDICIONES` y `RENTA_PROSPECTO`.
- Se usa en las 5 reglas de «CMF semanal»: Mora CMF semanal, Vencida CMF semanal, Castigo CMF semanal, Vencido indirecto CMF semanal y Castigo indirecto CMF semanal.
- Plantilla exacta que arma `contracts/src/publicacion/where.ts` (`generarWhere`; la usan `npm run db:where` y `GET /publicacion/where`). El Admin también ve este SQL en «Reglas aplicadas» → «Ver SQL» (solo reglas de restricciones, con la última configuración guardada). **El WHERE escribe cada regla en forma de exclusión, como el BBP** (T17.7): el cuerpo es la condición que excluye, con las condiciones unidas con OR y envuelta en `COALESCE(..., FALSE)` para que un NULL no excluya. **Las reglas se leen unidas con OR dentro de un solo `NOT ( ... )`** (T17.10): se excluye el RUT si cumple alguna regla, igual que la pantalla («Se excluye el RUT si cumple alguna», con «O»). Es lo mismo que unir con AND los `NOT COALESCE` de cada regla, pero sin leerse al revés. Las reglas `PROSPECTO` y `CLIENTE` anteponen `NOT (ES_CLIENTE) AND` o `ES_CLIENTE AND` a su exclusión. Las novedades se unen con `AND` al bloque `NOT`. **La TABLA `mantenedor_propuesta_condicion` no cambia:** sigue guardando la permanencia (`<=`, `>=`, `<>`, con `nulo_cumple = true`) y el WHERE solo invierte el operador al escribir el texto (`<=`→`>`, `>=`→`<`, `<>`→`=`; `BETWEEN`, `IN`, `IS_NULL` e `IS_NOT_NULL` salen como `NOT (...)`; con `nulo_cumple = false` la condición lleva `col IS NULL OR`). El resultado es el mismo.

```sql
WHERE
  -- Restricciones: se excluye el RUT si cumple alguna regla (unidas con OR); sin dato no excluye
  NOT (
    COALESCE(
      NOT (IFNULL(ESTRATEGIA.FECHA_MIN_CTA, '') <> '')  -- regla PROSPECTO
      AND RENTA.RTA_FINAL_MONTO < 2100000,
      FALSE
    )
    OR COALESCE(
      CMF.CMF_DEU_DIR_VEN_180_3ANOS > 0
      OR CMF.CMF_DEU_DIR_VEN > 0,
      FALSE
    )
  )
  AND (
    -- novedades, si aplican
  )
```

- Plantilla `CMF_SEMANAL`: la regla solo excluye si además el corte semanal es más nuevo que el mensual (el BBP dice «col > 0 AND CMF_FECHA_PROCESO > DATEADD(MONTH, 1, CMF_FECHA_PROCESO_1)»). Con una sola columna no lleva paréntesis internos:

```sql
COALESCE(
  (
    CMF.CMF_DEU_DIR_VEN_180_3ANOS > 0
    OR CMF.CMF_DEU_DIR_VEN > 0
  )
  AND SAFE_CAST(CMF.CMF_FECHA_PROCESO AS DATE) > DATE_ADD(SAFE_CAST(CMF.CMF_FECHA_PROCESO_1 AS DATE), INTERVAL 1 MONTH),
  FALSE
)
```

- Lectura: el RUT queda fuera si alguna columna cumple la condición **y** el corte semanal es más nuevo que el mensual. Si la fecha es NULL o no es reciente, la regla no excluye.
- **Formato de fecha por confirmar con ingeniería de datos.** `CMF_FECHA_PROCESO` y `CMF_FECHA_PROCESO_1` son `STRING` en la metadata (sin formato escrito). El SQL asume `AAAA-MM-DD`, el formato que lee `SAFE_CAST`. Si llega otro formato, quedan en NULL y la regla nunca excluye.

### Comparadores invertidos

- Cada restricción guarda en `definicion.excluye` el operador de **exclusión** (`>`, `<` o `=`). La publicación lo invierte a la condición de **permanencia**:

| Exclusión (`excluye.operador`) | Permanencia publicada |
| --- | --- |
| `>` | `<=` |
| `<` | `>=` |
| `=` | `<>` |

- Todas las condiciones salen con `nulo_cumple = true`: una columna en NULL no excluye (en el WHERE, la exclusión queda sin `IS NULL` y el `COALESCE(..., FALSE)` hace que no excluya).
- Solo switch (tipo `flag`): cada columna sale con el valor fijo de `excluye.valor` (`0` o `1`). Las columnas se unen con OR en la exclusión, es decir, con AND en la permanencia.
- Ventanas con monto (CMF mensuales): cada columna activa sale con `<= monto`.

### Renta mínima

- `r_renta_min` es una condición simple sobre `RENTA.RTA_FINAL_MONTO` (campo confirmado por BICE el 16-12, T17.8): `RENTA.RTA_FINAL_MONTO >= valor` en la tabla (con `nulo_cumple = true`); el WHERE la escribe `RENTA.RTA_FINAL_MONTO < valor`. Ya no usa la plantilla `RENTA_PROSPECTO`, porque `r_renta_vig` se eliminó.
- `MONTO_EXCLUSION_PROSPECTO` se sigue publicando con el valor de la renta, pero **ya nadie lo lee**. Se deja por compatibilidad.
- `DIAS_VIGENCIA_RENTA_INGRESADA` **dejó de publicarse**. El proceso no debe esperarlo.

## El WHERE guardado en una tabla (T15.8)

Para que otro sistema tome el filtro con una consulta (por ejemplo BigQuery con `EXECUTE IMMEDIATE`), el texto del WHERE queda guardado en `mantenedor_propuesta.MANTENEDOR_FILTRO_SQL` (migración `V008`; la columna `estado`, `V009`). Es una tabla más del schema de publicación: **la escribe el mantenedor, el proceso solo la lee**.

| Columna | Qué es |
| --- | --- |
| `generado_en` (clave) | Instante del guardado (hora del commit) |
| `sql_where` | El texto completo: comentarios de encabezado, `WHERE` y cuerpo. Es el mismo que muestra «Ver SQL» |
| `avisos` | `ARRAY<STRING>` con los avisos del texto (reglas sin condiciones, envío en pausa) |
| `generado_por` | Correo de quien guardó |
| `estado` | `BOOL`. `true` solo en la última fila (la vigente); `false` en las anteriores (T15.9) |

- Una fila por cambio. En cada guardado que publica, dentro de la misma transacción y después de escribir lo publicado, se vuelve a leer lo publicado (Spanner entrega lo escrito en la misma transacción), se arma el WHERE con `generarWhere` (`incluirNovedades: false`, `excepcionesConFecha: true`) y se agrega una fila **solo si el texto cambió** respecto de la última. La primera línea (la fecha de generación) no cuenta para comparar, así un guardado sin cambios de negocio no agrega fila aunque sea otro día. La tabla se lee antes de escribirla (no se puede releer después del `PENDING_COMMIT_TIMESTAMP`).
- **`estado` (T15.9):** tras cada guardado que publica queda exactamente una fila con `estado = true`: la de `generado_en` más reciente. Si el texto cambió, en la misma transacción primero se hace `UPDATE ... SET estado = FALSE WHERE estado` y luego el `INSERT` de la fila nueva con `estado = TRUE`. Si el texto no cambió pero la última fila estaba en `false` (base recién migrada a V009), solo se marca esa fila como vigente, sin insertar. `db:propuesta` hace lo mismo.
- Con la publicación apagada (`PUBLICACION_HABILITADA=false`) no se escribe nada. `npm run db:propuesta` deja la fila con `generado_por = 'db:propuesta'`.
- **Excepciones con fecha:** el texto no depende del día en que se guardó. Las sin vencimiento van como lista (`ESTRATEGIA.RUT NOT IN (...)` / `IN (...)`); las con vencimiento van agrupadas por fecha dentro del SQL: `NOT (ESTRATEGIA.RUT IN (...) AND CURRENT_DATE('America/Santiago') <= DATE '2026-12-20')` para NUNCA, y el equivalente con OR para SIEMPRE. La fecha es inclusiva. Las ya vencidas al guardar se omiten.
- `GET /publicacion/where` (solo Admin) devuelve la última fila (`fecha`, `generado_en`, `sql`, `avisos`). Si la tabla está vacía (base recién migrada) lo arma al vuelo y `generado_en` viene `null`.
- Consulta típica: `SELECT sql_where FROM mantenedor_propuesta.MANTENEDOR_FILTRO_SQL WHERE estado`. El `FROM` con los alias `ESTRATEGIA`, `CMF`, `COMERCIAL` lo pone quien consume (ver [despliegue-manual.md](../despliegue-manual.md), sección 8).
- Si armar el texto falla (por ejemplo, una condición con valor de corte inválido), el guardado completo falla y no deja nada: la tabla nunca queda desalineada de lo publicado.

## Tareas

| Tarea | Qué | Modelo | Gate |
| --- | --- | --- | --- |
| T11.1 | Traducción a `contracts/src/publicacion/` (con `ItemConfig` y la opción `incluir`) y sus pruebas; `db/` depende de contracts y lo compila antes; `db:propuesta`, seed y `db:where` leen `PUBLICACION_SCHEMA` y `FEATURE_EXCEPCIONES`; `db:where` usa `hoyISO` de contracts | Sonnet | |
| T11.2 | Módulo `publicacion` en la API: lectura previa completa, comparación por negocio y escritura en los dos guardados dentro de la misma transacción; variables `PUBLICACION_*`; pruebas de integración | Sonnet | sí |
| T11.3 | Aviso «No se publica al proceso» en las restricciones sin traducción | Haiku | |
| T11.4 | Documentación (04, 05, 07, guía de despliegue) y e2e de un guardado que publica | Haiku | |

Cierre de fase: revisión de Opus de `git diff main...fase-11-publicacion-al-proceso`, merge local y tag `fase-11`.

## Criterios de aceptación

- Guardar una restricción deja una versión nueva con sus condiciones, y `V_REGLAS_VIGENTES` la muestra. Guardar sin cambio de negocio no crea versión.
- Guardar una novedad, un parámetro o una excepción deja su tabla igual a la traducción.
- Detener el proceso hasta una fecha y luego reanudarlo deja el control correcto, sin filas futuras sobrantes.
- Con `FEATURE_EXCEPCIONES=false` no queda ninguna fila en `MANTENEDOR_EXCEPCION_RUT`.
- Un 409 (conflicto), 423 (bloqueo horario) o 400 (validación) no deja ninguna fila nueva en el schema publicado.
- Un error al publicar devuelve 500 y no guarda la configuración ni la auditoría.
- Dos guardados concurrentes (por ejemplo, `proceso` y `p_full`) dejan el control correcto.
- Tras varios guardados, `V_REGLAS_VIGENTES` coincide con lo que da `construirPropuesta` sobre la configuración final.
- `PUBLICACION_SCHEMA` inválido impide arrancar la API.
- `npm run -s db:where` sigue armando el WHERE. Lint, unitarias, integración, e2e y `npm run db:verificar-sql` pasan.

## Depende de BICE (no bloquea empezar)

Las 5 preguntas del doc «Contrato de datos». Cómo afecta cada una:

| Pregunta | Si la respuesta cambia la propuesta |
| --- | --- |
| 1. ¿La condición dice lo que el RUT debe cumplir para seguir, o lo que lo excluye? | Si es «lo que excluye», se invierten los operadores en la traducción. Además, el texto de «Reglas aplicadas» («se excluye si cumple todas») debe quedar igual a la lectura elegida: hoy contradice a la propuesta |
| 2. ¿Tabla hija de condiciones o alternativa mínima? | Con la alternativa mínima cambian `PublicacionRepository` y la forma de las filas; la lectura previa y la comparación se mantienen |
| 3. ¿De dónde viene el score de riesgo? | Agrega una regla nueva cuando esté en la metadata |
| 4. Pausa: ¿día sin fila? ¿qué es MASIVO? | Ajusta cómo se arma el control |
| 5. ¿Novedades, excepciones y parámetros ya salen de otra fuente? | Se apagan con la opción `incluir` de la traducción |

## Riesgos

- Si BICE cambia mucho la forma, T11.2 se rehace en parte. Por eso la escritura queda aislada en un repositorio y el schema es configurable.
- Cada guardado lee toda la configuración (unas 160 filas, 388 de metadata y lo publicado; las excepciones solo al guardar excepciones) y la lectura completa hace que dos guardados a la vez se aborten y reintenten. Con pocos analistas es aceptable.
- Un lote grande de excepciones (hasta 600) son 600 escrituras: conviene agregar `ejecutarLote` (batchUpdate) al envoltorio de transacción. Las mutaciones quedan muy bajo el límite de Spanner (unas 6 mil de 80 mil).
