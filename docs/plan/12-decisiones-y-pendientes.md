# 12 · Decisiones y pendientes

## Cambios respecto del documento de arquitectura

| Documento | Este plan | Motivo |
| --- | --- | --- |
| `nestjs-zod` (`createZodDto`, `ZodValidationPipe`) | Pipe y `createZodDto` propios sobre Zod 4 | `nestjs-zod` 5.6 no declara compatibilidad con NestJS 12. Los esquemas no cambian; si sale soporte, se reemplaza el pipe |
| `passport-jwt` + `jwks-rsa` | `jose` | Una librería para Entra ID y para el login local |
| Gráficos con Chart.js y `ng2-charts` | Componentes con HTML y CSS | Es lo que hace el prototipo; sin dependencia extra |
| `PATCH /api/v1/filtros/:id` | `POST /api/v1/configuracion/cambios` (lote todo o nada) | El prototipo guarda todos los cambios juntos y resuelve conflictos por lote |
| Migraciones con Liquibase o wrench | Runner propio con `updateSchema` | Corre igual en emulador y GCP sin Java ni binarios extra; se puede cambiar si DevSecOps lo exige |
| Auditoría con `usuario`, `usuario_nombre`, `rol` | Se agregan `lote_cambio`, `comentario`, `sobrescribio` y `config_estado` | Comentario del modal, registro de conflictos, una tarjeta de Teams por guardado y versión de configuración para cada ejecución |
| — | Tablas `ejecucion_proceso`, `sesion_log`, `presencia` | Las necesita el registro de actividad y la presencia del prototipo |
| GitHub con GitHub Actions | **Git solo local**, hook `pre-commit` y `npm run verify` | Decisión del usuario (10-11-2026). Si después se crea un remoto, se agrega la CI |
| Registro de actividad con gráfico «Resultado de las ejecuciones diarias» | Se quita el gráfico (prototipo y app); el KPI de ejecuciones y el listado se mantienen | Decisión del usuario (18-11-2026) |
| `ServeStaticModule` de `@nestjs/serve-static` para servir la web | `servirWeb` con `useStaticAssets` de Express y fallback SPA (`api/src/web-estatica.ts`) | No estaba entre las dependencias del repo y T8.2 no permite sumarlas (T8.2, 24-11-2026) |
| Restricciones: «Se excluye el RUT si cumple alguna de estas N condiciones» y reglas separadas con «O» (prototipo) | «Se excluye el RUT si cumple todas estas N condiciones», reglas separadas con «Y», y la descripción de la pantalla Restricciones dice «Si un RUT cumple todas» | Decisión del usuario (24-11-2026). Solo cambia el texto de la interfaz: esta aplicación no evalúa las reglas **Revertido el 16-12-2026 (T17.9, decisión del usuario):** vuelve a «alguna» con «O», igual que el BBP y el WHERE (basta una regla para excluir). |
| Node 24 LTS | Node 26 LTS | Está instalado (26.13.0) y es la LTS vigente; Angular 22 lo admite |
| Estilos: tokens SCSS y un `.scss` por componente | Tailwind CSS v4 en `web/` con los 53 tokens del prototipo como `@theme`, y clases compartidas (tarjeta, botón, tabla, tag) en `web/src/styles/` | Decisión del usuario (11-11-2026): no duplicar estilos entre componentes. Los colores y medidas no cambian; el prototipo sigue siendo la referencia visual. De la documentación REALI (`web/docs`, Angular 19 + Material) solo se adopta la idea de estilos globales; no se adopta Material, Sheriff, pnpm ni la estructura `domains/` |

Conviene llevar estos cambios al documento de arquitectura cuando se apruebe el plan.

## Pendientes que pueden bloquear tareas

| Pendiente | Afecta | Mientras tanto |
| --- | --- | --- |
| Control de acceso: el kickoff dice "IAM de GCP"; el documento usa Entra ID con App Roles | T2.3, T3.4 | Login local; el guard está detrás de una interfaz |
| Log de ejecuciones del kickoff: "registra los filtros usados en cada envío a Experian" | T5.1, contrato de datos | `ejecucion_proceso.config_version` + auditoría permiten reconstruir la configuración usada. Confirmar con el equipo Data si basta |
| ¿Se muestra la pantalla de Excepciones por RUT? (oculta en el prototipo) | T4.8 | Se construye detrás de `FEATURE_EXCEPCIONES=false` |
| ~~¿Hay catálogo de variables (rol Admin)? No está en el prototipo~~ **Resuelto** | T7.1 | **Confirmado el 11-11-2026 e implementado (T7.1, APROBADO)**: ficha editable, independiente de los filtros, solo Admin, entrada propia en el menú (ver doc 10, T7.1) |
| Schema `mantenedor` de BICE (26-11-2026): `MANTENEDOR_REGLAS_FILTRO` admite una condición por regla y mezcla condiciones de permanencia con de exclusión; faltan salidas de novedades, excepciones y parámetros | Contrato de datos, escritura de la configuración en Spanner | Replicado tal cual en local (V003 + `db/seed/bice/`). La app todavía no lo lee ni lo escribe. Propuesta implementada en local como schema `mantenedor_propuesta` (V004), con `npm run -s db:where` para ver el WHERE resultante. Preguntas en el doc «Contrato de datos», pestaña «Revisión del schema de BICE» |
| Contra qué se comparan las novedades (tablón del día anterior o datos de la última oferta) | Contrato de datos | No afecta al mantenedor |
| Resumen matutino en Teams | T6.x | Fuera del MVP; solo notificación por guardado |
| Exportar el registro de actividad a CSV y retención de la auditoría | T5.x | No se construye exportación |
| Canal de Teams y quién crea el webhook (Workflows) | T6.1 | Outbox local |
| Dominio del servicio y App Registration de Dev | T3.4 en modo `entra`, despliegue | Modo local |

## Pendientes para producción (de la bitácora de estado.md)

| Pendiente | Tarea de origen | Mientras tanto |
| --- | --- | --- |
| Filtrar cambios sin efecto (data igual a lo guardado): hoy un proceso activo a activo se audita como «reactivar» | T2.5 (sugerencia de Opus, 10-11-2026) | Se guarda y se audita igual |
| Usar `batchUpdate` en el repository y en la auditoría (bajar unos 400 DML a un viaje por tabla) y crear el índice `lote_cambio(config_version)` | T2.5 (sugerencias de Opus, 10 y 11-11-2026) | Sin cambios: el guardado funciona como hoy |
| Entra ID: `accessTokenAcceptedVersion=2` en el registro de la aplicación (el issuer `/v2.0` lo exige) | T2.3 | Solo modo local |
| Token local sin rol: responder 403 en vez de 401 | T2.3 | Responde 401 |
| Considerar `clockTolerance` de 30 s en Entra | T2.3 | Sin tolerancia de reloj configurada |
| Anti-bucle de MSAL: probar que `CLAVE_ULTIMO_REDIRECT` nunca se borra | T3.4 | Sin prueba específica |
| Canal de Teams y webhook: ver la fila «Canal de Teams…» de arriba | T6.1 (cierre fase 6) | Outbox local |
| Catálogo de analistas para «de N analistas» (hoy sale de `USUARIOS_DEMO`) | T5.3 | Usa `USUARIOS_DEMO` |
| Renovación de MSAL con `cacheLookupPolicy` (`AccessTokenAndRefreshToken` en `msal-auth.service.ts`). Probar contra Entra real | T8.4 | Al vencer el refresh token, espera unos 10 s el iframe bloqueado por la CSP |
| Excluir los `.js.map` de la imagen Docker y fijar caché de assets (`max-age=31536000, immutable` para assets con hash; hoy `max-age=0`) | T8.2, T8.4 | La imagen trae los `.js.map` y los assets no se cachean |
| Índice único de variable con `UPPER(codigo)` en `codigo_vigente` (hoy distingue mayúsculas) | T7.1 | Sin cambios: el índice acepta códigos iguales que solo cambian en mayúsculas |
| Guardar configuración y guardar excepciones son dos transacciones separadas: si falla la segunda, la interfaz debe mostrar qué quedó guardado | T4.8 (sugerencia de Opus, 11-11-2026) | Sin aviso de qué quedó guardado |
| Con «Sistema» y «Todos los tipos», el filtro de actividad baja todas las páginas en el cliente (`listarTodos` en `actividad.api.ts`). Solución: aceptar `seccion=sistema` en `GET /actividad` y quitar `listarTodos` | T5.3 (sugerencia de Opus en el cierre de fase 5, 11-11-2026) | Recorre todas las páginas por cada clic |
| Un RUT escrito con comas o con el dígito verificador en otra línea no se enmascara en la tarjeta de Teams. La tarjeta tampoco se probó en un Teams real (cómo se ven los `\*`) | T6.1 (cierre fase 6, 11-11-2026) | Se enmascara lo habitual; el resto queda sin enmascarar |
| La relectura tras el commit puede adelantarse a otro guardado. Falta el snapshot de solo lectura en `sincronizar` | T2.5 (cierre fase 2, 10-11-2026) | Sin snapshot de solo lectura |
| CSP con `unsafe-inline` en `style-src`. Solución futura: nonce con `ngCspNonce` | T8.4 | Se acepta `unsafe-inline` para estilos |
| `ejecucionesPorDia` de `GET /actividad/resumen` ya no la consume ningún gráfico (se quitó el 18-11-2026). Se conserva en el contrato por si se reincorpora, o se puede eliminar | T5.2, T5.3 | La API la sigue enviando |

## Decisiones menores del usuario

| Decisión | Tarea de origen | Mientras tanto |
| --- | --- | --- |
| Login simulado con tabla `usuario` (29-11-2026): en dev no habrá Entra por un tiempo. Ingreso solo con correo, sin contraseña, con botón y logo de Microsoft para simular Entra; correo no registrado se rechaza; gestión de usuarios en pantalla solo Admin. El logo de Microsoft se usa solo en ese botón (CLAUDE.md limita los logos de BICE, no este) | Fase 9 | Solo con `AUTH_MODE=local` y `NODE_ENV` ≠ `production`; un Cloud Run de dev se despliega con `NODE_ENV=development`. En producción sigue siendo Entra |
| El catálogo de variables es de solo lectura desde la metadata (pedido del usuario, 01-12-2026). Se eliminó la tabla `variable` (V006) y el SQL seed `db/seed/sql/metadata-tablones.sql` lleva los dos schemas (`mantenedor` y `mantenedor_propuesta`). Detalle en doc 17 | Fase 14 | Lista las 388 columnas de la metadata; sin crear, editar ni eliminar |
| ¿Aclarar las filas inactivas de Novedades? Hoy van atenuadas al 50 %, como el prototipo, con contraste de 2,1 a 3,7:1 | T8.4 | Excepción documentada en `09-calidad-pruebas-y-revision.md` |
| Las tablas propias del mantenedor viven en el schema `mantenedor_config` (16-12-2026, pedido del usuario). El usuario pidió `mantenedor-config`, pero Spanner rechaza los guiones («Schema name not valid»); eligió `mantenedor_config`. Las bases se cargan de cero, sin migrar datos: se reescribieron V001, V002, V005 y V006 con nombres calificados (V001 empieza con `CREATE SCHEMA mantenedor_config;`) en vez de agregar una V010. Los schemas `mantenedor` y `mantenedor_propuesta` no cambian. Detalle en doc 04 | T17.12 | Una base cargada con el DDL anterior se borra y se vuelve a crear; no hay camino de migración |
