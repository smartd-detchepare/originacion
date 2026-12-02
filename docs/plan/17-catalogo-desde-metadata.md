# Catálogo de variables desde la metadata (fase 14)

Pedido del 01-12-2026: el Catálogo de variables deja de ser un CRUD. Queda en solo lectura y sus datos vienen de la tabla de metadata de los tablones en Spanner (`METADATA_TABLONES_ORIGINACION`), que es el origen de los datos. También se pide un archivo SQL que sirva de seed de esa tabla.

Decisiones del usuario:

- El catálogo lista **toda la metadata**: hoy son 388 columnas de 6 tablones (ESTRATEGIA 145, CMF 108, COMERCIAL 59, BANCO 44, RENTA 25 y CLIENTE 7).
- La tabla `variable` **se elimina**.
- El SQL seed trae los INSERT para **los dos schemas**: `mantenedor` (el de BICE) y `mantenedor_propuesta`.

El plan del BBP v1.1 ([doc 16](16-bbp-v1-1.md)) pasa a la fase 15.

## Diseño

1. **SQL seed de la metadata.**
   - Un script nuevo, `db/scripts/exportar-metadata-sql.ts` (`npm run db:metadata-sql`), escribe `db/seed/sql/metadata-tablones.sql` desde `db/seed/bice/mantenedor.METADATA_TABLONES_ORIGINACION.json`. Ese JSON es la misma fuente que hoy usa el seed.
   - El archivo usa GoogleSQL de Spanner, con `INSERT OR UPDATE INTO` para poder correrlo de nuevo. Lleva los 388 registros en cada schema, en sentencias de máximo 200 filas, y respeta los tipos de cada columna (INT64, BOOL, TIMESTAMP, nulos).
   - El archivo va en git. Una prueba verifica que el script genera exactamente el archivo guardado, así no se desfasa del JSON.
2. **Base de datos.**
   - La migración `V006` borra la tabla `variable` y sus índices.
   - El seed deja de cargar variables: se borran `db/seed/variables.ts` y su prueba, y se quita esa parte de `sembrar.ts` y `seed.ts`.
   - La metadata ya se carga en los dos schemas (`mantenedor` desde el JSON y `mantenedor_propuesta` al publicar la propuesta); eso no cambia.
3. **API.**
   - `GET /variables` lee `METADATA_TABLONES_ORIGINACION` del schema `PUBLICACION_SCHEMA`, el mismo que usa la publicación. Devuelve tablón, columna, posición, tipo de dato, anulable, descripción y fecha de carga, ordenado por tablón y posición.
   - Se mantiene el rol: solo Admin, como hoy.
   - Se quitan `POST`, `PATCH` y `DELETE`, la escritura del repositorio, el 409 `ConflictoVariableException` y sus esquemas en contracts (`CrearVariable`, `EditarVariable`, `EliminarVariable…`).
   - El Registro de actividad deja de unir con `variable`. Los eventos antiguos del catálogo siguen visibles: su nombre sale del código guardado en la auditoría (`antes`/`despues`) o del id.
4. **Pantalla.**
   - La pestaña «Variables» es una tabla de solo lectura con las columnas Código, Tablón, Tipo de dato, Anulable, Descripción y Fecha de carga.
   - Tiene buscador (código o descripción), filtro por tablón (los 6, con conteo) y el total («388 columnas»).
   - Sin «Nueva variable», «Editar», «Eliminar» ni switch «Activa». Se borran el formulario, `validacion.ts` y la escritura del store.
   - La pestaña «Límites de barras» no cambia.

## Tareas

| Tarea | Qué | Modelo | Gate |
| --- | --- | --- | --- |
| T14.1 | Script y archivo SQL seed de la metadata (2 schemas), con prueba de sincronía | Haiku | |
| T14.2 | Base y API: `V006` borra `variable`, seed sin variables, `GET /variables` desde la metadata, quitar escrituras y 409, actividad sin `variable` | Sonnet | sí |
| T14.3 | Pantalla de solo lectura de la pestaña «Variables» | Sonnet | sí |
| T14.4 | Docs (01, 04, 05, 06, 07, 12), e2e y `estado.md` | Haiku | |

Cierre de fase: revisión de Opus de `git diff main...fase-14-catalogo-metadata`, merge local y tag `fase-14`.

## Criterios de aceptación

- `db/seed/sql/metadata-tablones.sql` tiene 388 filas por schema y corre en el emulador sin errores. Volver a correrlo no duplica filas.
- La base no tiene la tabla `variable`. `npm run db:reset` funciona.
- `GET /variables` devuelve las 388 columnas para Admin y 403 para Editor y Lector. `POST`, `PATCH` y `DELETE` ya no existen (404 o 405).
- La pestaña «Variables» muestra la metadata sin acciones de escritura, con buscador y filtro por tablón.
- El Registro de actividad sigue mostrando los eventos antiguos del catálogo.

## Marca de uso (T14.7)

Cada columna muestra dos marcas, «Restricción» y «Novedad», con la misma regla que usa la publicación (`contracts/src/publicacion/propuesta.ts`):

- **Restricción:** existe un `filtro` con `etapa = 'RESTRICCION'` y `eliminado = false` cuyo `codigos` contiene el nombre de la columna. Solo se compara el nombre (la publicación ubica el tablón por nombre). Cuenta aunque la restricción esté apagada.
- **Novedad:** existe un `filtro` con `etapa = 'NOVEDAD'`, `eliminado = false`, `grupo` igual al tablón y `codigos` con la columna.

Sirve para ver columnas nuevas que ninguna regla usa, o una novedad que apunta a un tablón viejo. La API las calcula en la misma consulta (`enRestriccion`, `enNovedad`).

Filtro por uso (T14.8): `GET /variables?uso=con|sin|restriccion|novedad` filtra en el `WHERE` con las mismas condiciones que calculan las marcas (`con`: en restricción o en novedad; `sin`: en ninguna; `restriccion` y `novedad`: esa marca, tenga o no la otra). El conteo por tablón sigue siendo de toda la metadata. En la pantalla es el select «Uso», junto a «Tablón».

Descripciones en el modal de columnas (T14.9): `GET /variables/descripciones` (todos los roles; el `@Roles` del método reemplaza al de la clase) devuelve columna → descripción de las columnas que usa alguna restricción no eliminada, sin nulas ni vacías y con el primer tablón alfabético si la columna se repite. El modal «Columnas que revisa» las pide una vez (primera apertura), las guarda en memoria y muestra cada columna en negrita con su descripción debajo; si la petición falla, muestra solo el nombre.
