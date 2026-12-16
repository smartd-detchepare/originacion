# Restricciones finales (fase 15)

El usuario entregó el 07-12-2026 la lista **final** de restricciones. Reemplaza la parte de restricciones del [doc 16](16-bbp-v1-1.md). Las novedades no cambian; las preguntas de novedades del doc 16 siguen abiertas.

Notación: la condición dice cuándo un RUT **queda excluido**. `$VALUE` es el valor que edita el analista. «Solo switch» significa que la regla no tiene valor: solo se enciende o se apaga.

## Decisiones del usuario (07-12)

1. Las 16 restricciones que no están en la lista se **eliminan**: quedan con `eliminado = true`, fuera de la app y de la publicación, y su historia sigue en la auditoría.
2. El tablón de cada columna sale de la **metadata**, no de la lista. Por eso `CMF_MORA_TOTAL_1` y `CMF_DEU_IND_VEN_1` quedan en CMF. Además, `CMF_DEU_DIR_VEN80_3ANOS` era un error de tipeo de `CMF_DEU_DIR_VEN_180_3ANOS`.
3. «Vencida CMF semanal» une sus dos columnas con **OR**, como las demás.
4. Las reglas semanales se publican con una plantilla nueva, **`CMF_SEMANAL`**, para la condición de fecha.

## Lista final (16 restricciones)

| Id | Nombre en la app | Tipo | Excluye si | Valor inicial |
| --- | --- | --- | --- | --- |
| `r_renta_min` | Renta mínima prospecto | barra (`slider`) | `RTA_FINAL_MONTO < $VALUE` | 2.100.000 |
| `r_cast_dir_cmf` | Castigo directo CMF | ventana con monto | cualquiera de `CMF_SDO_CAS_DIR_1`, `CAST_CMF_2_6`, `_7_12`, `_13_24`, `_25_36`, `_37_48`, `_49_60` `> $VALUE` | 0 |
| `r_venc_dir_cmf` | Vencido directo CMF | ventana con monto | cualquiera de `CMF_VENCIDO_TOTAL_1`, `VENC_CMF_2_6`, `VENC_CMF_7_12` `> $VALUE` | 0 |
| `r_mora_dir_cmf` | Moroso directo CMF | ventana con monto | `CMF_MORA_TOTAL_1 > $VALUE` | 0 |
| `r_cast_ind_cmf` | Castigo indirecto CMF | ventana con monto | cualquiera de `CMF_SDO_CAS_IND_1`, `CAST_INDIR_CMF_2_6`, `CAST_INDIR_CMF_7_12` `> $VALUE` | 0 |
| `r_venc_ind_cmf` | Vencido indirecto CMF | ventana con monto | `CMF_DEU_IND_VEN_1 > $VALUE` | 0 |
| `r_norm` | Normalización | solo switch | `NORM_INT_1_3 = 1` o `NORM_INT_4_6 = 1` | — |
| `r_cast_int` | Castigos internos | solo switch | cualquiera de `CAST_INT_1`, `_2_6`, `_7_12`, `_13_24`, `_25_36`, `_37_48`, `_49_60` `> 0` | — |
| `r_venc_int` | Vencidos internos | solo switch | cualquiera de `VENC_INT_1`, `_2_6`, `_7_12`, `_13_24`, `_25_36` `> 0` | — |
| `r_mora_int` | Moroso interno | solo switch | `MOR_INT_1 > 0` | — |
| `r_rene` | Renegociado | solo switch | `RENE_INT_1_3 = 1` o `RENE_INT_4_6 = 1` | — |
| `r_mora_sem` | Mora CMF semanal (30–90 días) | solo switch, `CMF_SEMANAL` | `CMF_DEU_MRS_30_90 > 0` y fecha reciente | — |
| `r_venc_sem` | Vencida CMF semanal | solo switch, `CMF_SEMANAL` | (`CMF_DEU_DIR_VEN_180_3ANOS > 0` o `CMF_DEU_DIR_VEN > 0`) y fecha reciente | — |
| `r_cast_sem` | Castigo CMF semanal | solo switch, `CMF_SEMANAL` | `CMF_SDO_CAS_DIR > 0` y fecha reciente | — |
| `r_venc_ind_sem` | Vencido indirecto CMF semanal (**nueva**) | solo switch, `CMF_SEMANAL` | `CMF_DEU_IND_VEN > 0` y fecha reciente | — |
| `r_cast_ind_sem` | Castigo indirecto CMF semanal (**nueva**) | solo switch, `CMF_SEMANAL` | `CMF_SDO_CAS_IND > 0` y fecha reciente | — |

«Fecha reciente» = `CMF.CMF_FECHA_PROCESO > DATEADD(MONTH, 1, CMF.CMF_FECHA_PROCESO_1)`, es decir, el corte semanal es más nuevo que el mensual.

**Se eliminan (16):** `r_renta_vig`, `r_sobregiro`, `r_prot_int`, `r_tc_onb`, `r_reserva`, `r_pep`, `r_compliance`, `r_bloq_com`, `r_cesante`, `r_beneficio`, `r_casa_com`, `r_fallecido`, `r_extranjero`, `r_edad`, `r_uso_linea` y `r_antig_cmf`. Los grupos «Políticas» y «Perfil» quedan vacíos y no se muestran.

Supuestos (no venían en la lista; se anotan para confirmar):
- Se mantienen el nombre, el grupo, «Aplica a» y el motivo de cada regla que ya existía. Las dos nuevas copian los de las otras semanales: «Ambos» y «Mal comportamiento de pago».
- Las reglas sin `$VALUE` («Castigos internos» y «Vencido interno», aunque la lista no las marca como «solo boolean») se tratan como **solo switch**.
- **Columna en NULL = no excluye**, que es lo que hace SQL al comparar contra NULL. En la publicación: `nulo_cumple = true`.
- «Renta mínima prospecto» queda como una condición simple sobre `RENTA.RTA_FINAL_MONTO` (campo confirmado por BICE el 16-12; antes `COMERCIAL.RENTA_FINAL`): deja de usar la plantilla `RENTA_PROSPECTO` (con UF y vigencia), porque `r_renta_vig` se elimina.
- Todas las reglas parten **encendidas**.

## Cambios de diseño

1. **Comparador explícito por regla.** La `definicion` de cada restricción lleva el operador de exclusión (`>`, `<` o `=`) y, en las de solo switch, el valor fijo (`0` o `1`). La publicación lo invierte a la condición de permanencia: `>` pasa a `<=`, `<` a `>=` y `=` a `<>`, siempre con `nulo_cumple = true`. Así se dejan de usar reglas implícitas por tipo (`<> 1` en las ventanas sin monto, «la primera columna es la marca» en los `flag`).
2. **Solo switch = tipo `flag` con varias columnas.** Todas las columnas de `codigos` entran a la condición (unidas con OR en la exclusión, es decir, con Y en la permanencia). La tarjeta muestra solo el switch, sin barra ni engranaje de columnas.
3. **Ventanas con monto** (las 5 CMF mensuales): siguen con barra de monto y con el modal de columnas. Por defecto quedan **todas** sus columnas activas.
4. **Plantilla `CMF_SEMANAL`.**
   - En `MANTENEDOR_REGLAS_FILTRO`, `tipo_regla = 'CMF_SEMANAL'`, con sus condiciones de columna como hoy.
   - En `where.ts`, la regla queda así (T17.7 forma de exclusión del BBP; T17.10 unida con las demás con OR dentro de un solo `NOT ( ... )`): `COALESCE((col1 > 0 OR col2 > 0) AND SAFE_CAST(CMF.CMF_FECHA_PROCESO AS DATE) > DATE_ADD(SAFE_CAST(CMF.CMF_FECHA_PROCESO_1 AS DATE), INTERVAL 1 MONTH), FALSE)`. Si la fecha no es reciente o es NULL, la regla no excluye. Las dos columnas son `STRING` en la metadata: `SAFE_CAST` las lee como fecha (`AAAA-MM-DD`); si el formato es otro, quedan en NULL y la regla no excluye. **Confirmar el formato con ingeniería de datos.**
   - Migración `V007` que agrega `CMF_SEMANAL` al CHECK `regla_tipo_valido` de `mantenedor_propuesta`.
   - Cambia el contrato con ingeniería de datos: se documenta en el doc 13.
5. **Bases con datos.** Las migraciones son solo DDL y el seed de definiciones usa `INSERT OR IGNORE`, que no pisa lo existente. Para eso hay un SQL de ajuste generado (`db/seed/sql/ajuste-restricciones-fase-15.sql`):
   - `UPDATE` de las 14 reglas que se mantienen: tipo, códigos, definición y valor inicial, con `version = version + 1`.
   - `INSERT OR IGNORE` de las 2 nuevas.
   - `eliminado = true` para las 16 que salen.
   - Sube la versión de `config_estado`.

   Se puede correr en Spanner Studio. En local se aplica con un script y luego se republica la salida con `db/scripts/publicar-propuesta.ts`.

## Tareas

| Tarea | Qué | Modelo | Gate |
| --- | --- | --- | --- |
| T15.1 | Contracts, publicación y seed: comparador explícito, `flag` con varias columnas, `CMF_SEMANAL` (propuesta, `V007` y `where.ts`), renta simple, la lista final en `definiciones.ts` y `definiciones.sql`, SQL de ajuste y sus pruebas (contracts, db, api e integración) | Sonnet | sí |
| T15.2 | Web: tarjetas de solo switch, popover «i» con la condición, grupos vacíos ocultos, conteos de KPI, límites de barras; pruebas web y e2e | Sonnet | |
| T15.3 | Docs 04, 05, 13 (contrato), 01 y este; `estado.md` | Haiku | |
| T15.4 | `generarWhere` pasa a `contracts/src/publicacion/where.ts`; `GET /publicacion/where` (solo Admin) y, en «Reglas aplicadas», el interruptor «Ver SQL» con un textarea y botón «Copiar»; pruebas (contracts, api, integración, web y e2e) | Sonnet | |
| T15.6 | Descripciones no técnicas de las 16 restricciones en `desc` (seed, `definiciones.sql` y publicación); el detalle de fechas de las semanales pasa al popover «i» como «Condición adicional»; SQL `ajuste-descripciones-restricciones.sql` para bases con datos; pruebas | Sonnet | |
| T15.8 | El WHERE de «Ver SQL» se guarda en `mantenedor_propuesta.MANTENEDOR_FILTRO_SQL` (migración `V008`) en cada guardado que publica, en la misma transacción y solo si el texto cambió, para que otro sistema lo lea con una consulta. Las excepciones con fecha llevan su vencimiento dentro del SQL (`generarWhere` con `excepcionesConFecha`). «Ver SQL» muestra lo guardado, con su fecha y hora de generación; con la tabla vacía lo arma al vuelo. `db:propuesta` también deja la fila. Detalle en el [doc 13](13-publicacion-al-proceso.md) | Sonnet | |
| T15.9 | `MANTENEDOR_FILTRO_SQL` gana la columna `estado` (migración `V009`): `true` solo en la última fila y `false` en las anteriores, para leer con `WHERE estado`. En cada guardado que publica (y en `db:propuesta`), si el texto cambió se apagan las anteriores y se inserta la nueva con `estado = TRUE`; si no cambió y la última estaba en `false`, se marca vigente sin insertar. Detalle en el [doc 13](13-publicacion-al-proceso.md) | Sonnet | |

Nota: las descripciones de T15.6 son un borrador para validar con BICE antes de darlas por definitivas.

Cierre: revisión de Opus, ajuste aplicado a la base local `originacion-config` (pedido del usuario) con la salida republicada, merge local y tag `fase-15`.

## Criterios de aceptación

- Restricciones muestra 16 reglas en 4 grupos: Renta (1), CMF (5), CMF semanal (5) e Internos (5).
- Las de solo switch no tienen barra ni engranaje. Las 5 CMF mensuales y la renta tienen su barra, con 0 y $2.100.000 al partir.
- La propuesta publica 16 reglas:
  - las condiciones salen del comparador explícito, por ejemplo `CAST_INT_1 <= 0` y `NORM_INT_1_3 <> 1`, con `nulo_cumple = true`;
  - las 5 semanales salen con `CMF_SEMANAL`;
  - la renta sale como `RENTA.RTA_FINAL_MONTO >= valor`;
  - ninguna regla eliminada aparece.
- El SQL de ajuste, corrido dos veces sobre una base con la carga anterior, deja el mismo resultado que una base nueva.
