# 05 · Contratos y API

Prefijo `/api/v1`. Todos los esquemas viven en `contracts/src/esquemas` y se usan en los dos lados: la API valida con `ZodValidationPipe` y Angular tipa sus llamadas con `z.infer`.

## Endpoints

| Método y ruta | Rol | Qué hace | Respuestas |
| --- | --- | --- | --- |
| `GET /health` | público | Estado de la app y de Spanner | 200 |
| `GET /config.json` (fuera de `/api/v1`) | público | Config de runtime para Angular: `authMode`, `clientId`, `tenantId`, `scope`, `features`, `pollMs` | 200 |
| `POST /dev/token` | público solo con `AUTH_MODE=local` y fuera de producción | Emite un JWT de prueba para un usuario de la lista de demo | 200, 404 si el modo no es local |
| `GET /me` | todos | Usuario del token: correo, nombre, iniciales, rol | 200 |
| `POST /sesion` | todos | Registra el inicio de sesión en `sesion_log` | 204 |
| `GET /configuracion` | todos | Todos los ítems (restricciones, novedades, parámetros, proceso) con definición, `data`, `version`, `por`, `porNombre`, `en`; más `configVersion` y la hora del servidor | 200 |
| `GET /configuracion/cambios?desde={configVersion}` | todos | Solo los ítems que cambiaron después de esa versión (sondeo cada `pollMs`) | 200 con lista vacía si no hay cambios |
| `POST /configuracion/cambios` | Editor, Admin | Guarda un lote todo o nada y publica en el schema del proceso (misma transacción) | 200, 409, 423, 400, 403, 500 |
| `GET /publicacion/sin-traduccion` | todos | Ids de las restricciones que se publican sin condiciones (la pantalla muestra el aviso «No se publica al proceso») | 200 |
| `GET /excepciones?q&tipo&pagina&tamano` | todos | Lista de RUT con estado vigente/vencida | 200, 404 (flag apagado) |
| `POST /excepciones/cambios` | Editor, Admin | `agregar`, `editar`, `quitar` en una transacción, versión por RUT | 200, 409, 423, 400, 403, 404 (flag apagado) |
| `GET /actividad?desde&hasta&tipo&usuario&seccion&q&pagina&tamano` | todos | Eventos unificados (cambio, conflicto, proceso, ejecución, sesión), más reciente primero | 200 |
| `GET /actividad/resumen?desde&hasta` | todos | KPI con variación contra el período anterior de igual largo y series para los 3 gráficos (`ejecucionesPorDia` sigue en el contrato, pero la pantalla ya no la usa) (ver «GET /actividad/resumen») | 200 |
| `PUT /presencia` / `DELETE /presencia` / `GET /presencia` | todos | Latido, salida y lista de conectados (< 75 s) | 204 / 204 / 200 |
| `GET /variables?diccionario&q` | Admin | Catálogo de variables: fichas no eliminadas (activas e inactivas), por código (ver «`/variables`») | 200, 400, 403 |
| `POST /variables` | Admin | Crea una ficha | 201, 400, 403 |
| `PATCH /variables/:id` | Admin | Edita campos o activa/desactiva con la versión esperada | 200, 400, 403, 404, 409 |
| `DELETE /variables/:id?version=N` | Admin | Borrado lógico con la versión esperada | 200, 400, 403, 404, 409 |
| `GET /usuarios` | Admin | Usuarios del login simulado (ver «`/usuarios`»). Solo `AUTH_MODE=local` fuera de producción: si no, 404 | 200, 403, 404 |
| `POST /usuarios` | Admin | Crea un usuario | 201, 400, 403, 404, 409 |
| `PATCH /usuarios/:id` | Admin | Cambia nombre, rol o activo con la versión esperada | 200, 400, 403, 404, 409 |

## `POST /configuracion/cambios`

```ts
// contracts/src/esquemas/cambios.ts
export const CambioItemSchema = z.object({
  id: z.string().min(1).max(80),          // 'r_renta_min' | 'proceso' | ...
  version: z.number().int().positive(),    // la versión que el usuario leyó (base)
  data: DataItemSchema,                    // unión discriminada por tipo; la API además valida contra la definición
  sobrescribe: z.string().max(200).optional(), // 'Ana Rojas v7' si resolvió un conflicto conservando lo suyo
});
export const GuardarCambiosSchema = z.object({
  comentario: z.string().trim().max(500).optional(),
  cambios: z.array(CambioItemSchema).min(1).max(200),
});
```

Respuestas:

- **200** `{ items: ItemConfig[], configVersion, loteId }`
- **409** `{ code: 'CONFLICTO', conflictos: [{ id, servidor: { data, version, por, porNombre, en } }] }`. No se guardó nada.
- **423** `{ code: 'EDICION_BLOQUEADA', desde: 23, hasta: 4, hastaIso }`
- **400** `{ code: 'VALIDACION', errores: [{ ruta, mensaje }] }` (por ejemplo, valor fuera de `min`/`max`, mes fuera de `buckets`)
  - Fase 12: columnas ajenas a `codigos`, repetidas o vacías; límites inválidos (`min < max`, múltiplos del paso, `min ≥ 0`); valor fuera de los límites; detención sin fecha o a más de 7 días.
- **403** `{ code: 'SIN_PERMISO' }`. Fase 12: quien no es Admin que cambia los límites de una barra recibe 403 y no se guarda nada. Orden de las comprobaciones: bloqueo (423) → ítems existentes y sin repetir (400) → versiones (409) → límites solo Admin (403) → valores y definición (400) → escritura.
- Fase 13: los límites se validan solo si vienen en la data. La pestaña «Límites de barras» del catálogo usa este mismo endpoint con un solo ítem. Ver `docs/plan/15-limites-en-catalogo-y-columnas.md`.
- **500** si falla la publicación en el schema del proceso. No se guardó nada: ni la configuración ni la auditoría.

El guardado también publica (ver `docs/plan/04-modelo-de-datos.md`, V004). `POST /excepciones/cambios` publica igual.

### `GET /publicacion/sin-traduccion`

```ts
// contracts/src/esquemas/publicacion.ts
export const SinTraduccionRespuestaSchema = z.object({ ids: z.array(z.string()) });
```

Respuesta 200 `{ ids: string[] }`: las restricciones que se publican sin condiciones, con la nota en `descripcion`. Lo lee cualquier rol.

Regla de negocio que valida la API además del esquema: cada `data` debe respetar su `definicion` (rangos, pasos, buckets, horas 0–23, `desde ≤ hasta` en rangos de restricción, fecha válida). El ítem `proceso` acepta `{activo:true, hasta:null}` o `{activo:false, hasta: fecha ≥ hoy | null}`.

## `/variables` (catálogo, T7.1)

Solo rol **Admin** en los cuatro verbos: Editor y Lector reciben **403** `{ code: 'SIN_PERMISO' }` (y sin sesión, 401). El catálogo es una ficha **independiente de los filtros** (los filtros siguen leyendo sus definiciones del seed/código). **Sin bloqueo horario** (nunca responde 423) y **sin tarjeta de Teams** (el lote queda con `notificado_en` nulo y nadie lo notifica). Esquemas en `contracts/src/esquemas/variables.ts`. No sube la versión global de la configuración; el `lote_cambio` usa la versión global vigente.

Ficha: `{ id, codigo, nombre, diccionario: BANCO|CMF|ESTRATEGIA|COMERCIAL|RENTA, tipo: literal|rango, descripcion, activa, version, creadoEn, actualizadoEn, actualizadoPor }`. `codigo` admite letras, números y `_` (máx. 80); `nombre` hasta 200; `descripcion` hasta 500 (puede ser vacía).

- **`GET /variables?diccionario&q`** → **200** `{ items: Variable[], total }`. Siempre trae las fichas no eliminadas, **activas e inactivas** (la pantalla las separa con el switch), ordenadas por `codigo`, sin paginar (~125 fichas). `q` busca en código, nombre y descripción sin distinguir mayúsculas. `diccionario` desconocido → 400.
- **`POST /variables`** cuerpo `{ codigo, nombre, diccionario, tipo, descripcion = '', activa = true }` → **201** `{ variable, loteId }` (versión 1). **400** `{ code: 'VALIDACION', errores: [{ ruta: 'codigo', mensaje: 'Ya existe una variable con ese código' }] }` si otra ficha **no eliminada** usa el código (sin distinguir mayúsculas); las eliminadas liberan su código.
- **`PATCH /variables/:id`** cuerpo `{ version, ...campos }` con solo los campos que cambian (`codigo`, `nombre`, `diccionario`, `tipo`, `descripcion`, `activa`; al menos uno) → **200** `{ variable, loteId }` con `version + 1`. Acción de auditoría: `activar`/`desactivar` si lo único que cambia es `activa`; `editar` en cualquier otro caso.
- **`DELETE /variables/:id?version=N`** → **200** `{ id, loteId }`. Borrado lógico (`eliminado_en`); la ficha desaparece del listado y la fila queda con `version + 1`.
- **409** `{ code: 'CONFLICTO', message, servidor }` si `version` no es la del servidor (PATCH y DELETE): `servidor` es la ficha actual, o `null` si otro Admin ya la eliminó. No se escribe nada (ni ficha, ni lote, ni auditoría). Si dos Admin escriben a la vez con la misma versión, gana uno y el otro recibe 409.
- **400** `VALIDACION`: campos inválidos, `PATCH` sin versión o sin ningún campo, `PATCH` que no cambia ningún valor («No hay cambios que guardar»), `DELETE` sin `?version`, código duplicado. **404** `{ code: 'NO_ENCONTRADO' }`: el id nunca existió.
- Orden de las comprobaciones en PATCH: validación del cuerpo (400) → existencia (404) → versión (409) → sin cambios (400) → código repetido (400) → escritura.

Toda escritura (ficha + `lote_cambio` con `cantidad = 1` + una fila de `auditoria`) ocurre en una sola transacción; si algo falla, no queda nada. Auditoría: `entidad = 'variable'`, `entidad_id` = id de la ficha, `seccion = 'variables'`, `accion` ∈ `crear | editar | activar | desactivar | eliminar`, `antes`/`despues` = `{ codigo, nombre, diccionario, tipo, descripcion, activa }` (`antes` nulo al crear, `despues` nulo al eliminar), `version` = la de la ficha tras el cambio. Aparece en `GET /actividad` con `seccion = variables`.

## `/usuarios` (login simulado, T9.1)

Solo rol **Admin** (Editor y Lector, 403) y solo con `AUTH_MODE=local` y `NODE_ENV` distinto de `production`: en otro caso **404** aun sin token. Esquemas en `contracts/src/esquemas/usuarios.ts`. Sin bloqueo horario ni Teams.

- **`GET /usuarios`** → 200 `{ items, total }` (activos e inactivos, por nombre).
- **`POST /usuarios`** `{ correo, nombre, rol, activo = true }` → 201 `{ usuario, loteId }`; el correo se guarda en minúsculas. Correo repetido → **409** `{ code: 'CORREO_DUPLICADO' }`.
- **`PATCH /usuarios/:id`** `{ version, nombre?, rol?, activo? }` → 200 `{ usuario, loteId }`. Versión distinta → **409** `{ code: 'CONFLICTO', servidor }`; sin cambios → 400; inexistente → 404.
- Regla: ninguna escritura deja el sistema sin un Admin activo → **409** `{ code: 'ULTIMO_ADMIN', message }`.
- Auditoría en la misma transacción: `entidad = 'usuario'`, `seccion = 'usuarios'`.
- **`POST /dev/token`** busca el correo (normalizado) en la tabla; inexistente o inactivo → 400 «Este correo no está registrado». En modo local, cada request revalida el usuario en la tabla: inexistente o inactivo → 401; nombre y rol vigentes salen de la tabla (un cambio de rol aplica de inmediato).

## `GET /actividad`

Query validada con `ActividadFiltrosSchema`: `desde`/`hasta` son días `AAAA-MM-DD` de `America/Santiago`, ambos incluidos (`desde` no puede ser posterior a `hasta`); `tipo`, `usuario` (correo o nombre; `Sistema` para ejecuciones), `seccion`, `q` (texto en detalle, nombre del ítem, comentario y usuario, sin distinguir mayúsculas), `pagina` (desde 1) y `tamano` (1 a 200, por defecto 25). Respuesta `{ items, total, pagina, tamano }`, más reciente primero (desempate por `id`).

| `tipo` | Fuente | Campos propios |
| --- | --- | --- |
| `cambio` | `auditoria` | `seccion`, `nombre` del ítem, `accion`, `antes`/`despues`, `version`, `loteId`, `comentario`; `detalle` = «Nombre: Activada / Desactivada / Valor modificado» (en variables también «Creada» y «Eliminada»; el nombre es el de la ficha del catálogo) |
| `conflicto` | `auditoria` con `sobrescribio` | igual que `cambio`; `detalle` = «Nombre: conservó su versión sobre la de …» |
| `proceso` | `auditoria` con sección `proceso` | `detalle` = «Proceso detenido (risk-start)» o «Proceso reactivado» |
| `ejecucion` | `ejecucion_proceso` | `usuario` y `usuarioNombre` = «Sistema»; `accion` = resultado (`ok`, `error`, `detenida`); `nombre` = «Novedades clientes» o «Novedades todos»; `version` = versión de la configuración; `detalle` = el de la ejecución; `en` = `inicio` |
| `sesion` | `sesion_log` | `detalle` = «Ingreso con cuenta corporativa (Entra ID)» |

Ejecuciones y sesiones llevan `seccion` nula (el filtro `seccion` no las incluye). **RUT:** los cambios de excepciones salen con `entidadId` nulo, `nombre` «Excepción por RUT» y `detalle` genérico («Excepción por RUT agregada / modificada / quitada»); el RUT queda solo en `auditoria.entidad_id` y `q` no lo busca.

## `GET /actividad/resumen`

Todos los roles. Query validada con `ResumenQuerySchema`: `desde` y `hasta` obligatorios (`AAAA-MM-DD`, días de `America/Santiago`, ambos incluidos), `desde ≤ hasta` y un máximo de 366 días; si no, 400 `VALIDACION`. El período anterior tiene los mismos `dias` y termina el día antes de `desde`. Cada evento cae en el día que tiene en Santiago (un cambio a las 23:30 de Chile no pasa al día siguiente aunque en UTC ya lo sea; no importa el cambio de hora). Un período sin datos responde 200 con ceros y todas las series con sus días; nunca error. El resumen no incluye RUT.

```jsonc
{
  "desde": "2026-09-01", "hasta": "2026-09-07", "dias": 7,
  "anteriorDesde": "2026-08-25", "anteriorHasta": "2026-08-31",
  "kpis": {
    "cambios":                 { "valor": 8, "anterior": 4, "variacionPct": 100 },  // cambio + conflicto
    "ejecucionesCorrectas":    { "valor": 4, "anterior": 4, "variacionPct": 0 },    // resultado ok
    "ejecucionesConError":     { "valor": 2, "anterior": 1, "variacionPct": 100 },  // resultado error
    "ejecucionesNoEjecutadas": { "valor": 1, "anterior": 0, "variacionPct": null }, // resultado detenida
    "analistas":               { "valor": 2, "anterior": 2, "variacionPct": 0 },    // usuarios distintos con cambios
    "conflictos":              { "valor": 1, "anterior": 1, "variacionPct": 0 }
  },
  "series": {
    "cambiosPorDia":     [{ "fecha": "2026-09-01", "cantidad": 1 } /* uno por día, en cero si no hubo */],
    "ejecucionesPorDia": [{ "fecha": "2026-09-01", "resultado": "ok" | "error" | "detenida" | null, "detalle": "…" | null }], /* sigue en el contrato; la pantalla ya no la usa (3 gráficos) */
    "porUsuario":        [{ "usuario": "ana@…", "usuarioNombre": "Ana Rojas", "cantidad": 5 }],
    "porSeccion":        [{ "seccion": "restricciones", "cantidad": 3 }]
  }
}
```

- `variacionPct` = (valor − anterior) / anterior × 100 con un decimal; `0` si ambos son 0; `null` si el anterior es 0 y el valor no (sin base de comparación; nunca NaN ni Infinity). El prototipo muestra la variación en cantidad (▲ 4): la pantalla la calcula como `valor − anterior`.
- Solo `cambio` y `conflicto` cuentan como cambios (no `proceso`, `ejecucion` ni `sesion`), igual que el prototipo. Diferencia: el KPI `cambios` y `porSeccion` incluyen los cambios de excepciones por RUT (el prototipo los excluye de Monitoreo). Las ejecuciones se cuentan todas, aunque haya más de una al día; en `ejecucionesPorDia` con varias el mismo día manda la última (decisión propia).
- `ejecucionesPorDia`: una entrada por día; si hubo más de una ejecución ese día manda la última; `resultado` y `detalle` son `null` sin ejecución (el gráfico que mostraba «Sin ejecución» se quitó el 18-11-2026; la serie se conserva por si se reincorpora). El total de ejecuciones es la suma de las tres.
- `porUsuario`: solo usuarios con cambios en el período, de más a menos (desempate por nombre). A diferencia del prototipo, no lista a los analistas con 0 cambios (la API no tiene un catálogo de analistas).
- `porSeccion`: siempre `restricciones`, `novedades` y `parametros` (en cero si no hubo), más `excepciones` y `variables` solo si tuvieron cambios, para que la suma siempre sea igual al KPI `cambios`.

## `POST /excepciones/cambios`

Una fila por RUT, con su propia versión; no sube la versión global de la configuración. Agregar RUT distintos no genera conflicto.

```ts
// contracts/src/esquemas/excepciones.ts
export const GuardarExcepcionesSchema = z.object({
  comentario: z.string().trim().max(500).optional(),
  agregar: z.array({ rut, tipo: 'SIEMPRE' | 'NUNCA', motivo, vigenteHasta: fecha | null }).max(200),
  editar: z.array({ rut, tipo, motivo, vigenteHasta, version, sobrescribe?: string }).max(200), // version = la que el usuario leyó
  quitar: z.array({ rut, version, sobrescribe?: string }).max(200),
}); // al menos un cambio en total; `rut` valida el módulo 11 (RutValidoSchema)
```

Respuestas (ninguna de error lleva RUT, ni en el mensaje ni en el detalle):

- **200** `{ items: Excepcion[], quitados: string[], loteId }`: agregadas y editadas con su versión nueva, y los RUT quitados.
- **409** `{ code: 'CONFLICTO', conflictos: [{ operacion: 'agregar' | 'editar' | 'quitar', indice, servidor }] }`. `indice` es la posición dentro de esa lista del cuerpo; `servidor` es la fila actual **sin el RUT**, o `null` si ya no existe. Hay conflicto al agregar un RUT que ya existe y al editar o quitar con otra versión o un RUT inexistente. No se guardó nada.
- **400** `{ code: 'VALIDACION', errores: [{ ruta, mensaje }] }`: RUT con dígito verificador incorrecto, RUT repetido dentro del lote (`ruta` `agregar.1.rut`) o `vigenteHasta` anterior a hoy (al editar se puede conservar la fecha que ya tenía).
- **403** `{ code: 'SIN_PERMISO' }`: Lector.
- **404** `{ code: 'NO_ENCONTRADO' }`: `FEATURE_EXCEPCIONES` apagado (valor por defecto); aplica a `GET /excepciones` y al POST. Como el guard de roles corre antes, con el flag apagado el Lector recibe 403 en el POST.
- **423** `EDICION_BLOQUEADA`, igual que en configuración.

La auditoría guarda una fila por RUT (`crear`, `editar`, `eliminar`) con el RUT solo en `entidad_id`; `antes` y `despues` llevan tipo, motivo y vigencia.

## Formato de error común

```json
{ "code": "CONFLICTO", "message": "Otro analista guardó antes", "requestId": "…", "...": "detalle" }
```

Un filtro global de excepciones traduce errores de Zod (400), de dominio (409, 423) y de Spanner. Nunca incluye stack traces ni RUT en la respuesta o en los logs.

## Esquemas compartidos (`contracts/src`)

| Archivo | Contenido |
| --- | --- |
| `dominio/item.ts` | `Seccion`, `TipoItem`, `ItemConfig`, `DefinicionPorTipo`, `DataPorTipo` (unión discriminada) |
| `esquemas/configuracion.ts` | respuesta de `GET /configuracion` y de sync |
| `esquemas/cambios.ts` | request y respuestas de guardado, conflicto y bloqueo |
| `esquemas/excepciones.ts` | `RutSchema` (forma), `RutValidoSchema` (forma + dígito verificador con `normRut`), lista, cambios y errores de excepciones |
| `esquemas/actividad.ts` | filtros, evento, resumen (KPI y series) |
| `esquemas/auth.ts` | `Usuario`, `Rol` (`Admin` \| `Editor` \| `Lector`), claims |
| `reglas/rut.ts` | `normRut`, `fmtRut` (copiados del prototipo, con pruebas) |
| `reglas/bloqueo.ts` | `lockState(valor, ahora, tz)`, `lockText` |
| `reglas/ejecucion.ts` | `execInfo(proceso, pFull, ahora)` (diaria, mensual viernes 18–24, FULL, fin de semana, detenida) |
| `reglas/textos.ts` | `valueText`, `chipText`, `stopTxt` (textos de antes → después para modales, auditoría y Teams) |
| `formato/*.ts` | `clp`, `fmtDate`, `fmtTs`, `rel`, `mesesTxt` en es-CL y `America/Santiago` |

Las funciones de `reglas/` son puras y se prueban con los mismos casos que se ven en el prototipo.
