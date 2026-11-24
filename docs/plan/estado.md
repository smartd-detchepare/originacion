# Estado del desarrollo

Lo actualiza el orquestador al cerrar cada tarea. Estados: `pendiente`, `en curso`, `hecho`, `bloqueado`. Revisión: `—` (no aplica), `APROBADO`, `CAMBIOS (n)`.

| ID | Tarea | Modelo | Gate | Estado | Revisión | Commit | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T0.1 | Node 26, git local y monorepo | Haiku | | hecho | — | 97b2025 | Node 26.13.0, npm 11.20.0; repo sin remoto; carpetas de workspaces con .gitkeep |
| T0.2 | TypeScript, ESLint y Prettier | Haiku | | hecho | — | d73186d | format = prettier --check; format:fix escribe; TS 6.0.3, ESLint 10 |
| T0.3 | Emulador y variables de entorno | Haiku | | hecho | — | 09ab91d | Emulador 1.5.59 verificado en :9010; script emulador agregado por el orquestador |
| T1.1 | Paquete contracts: dominio y esquemas | Sonnet | | hecho | — | 6125aa2 | 60 pruebas; quitado baseUrl del tsconfig base. KPI y series de ResumenRespuesta inventados: confirmar en T5.2 |
| T1.2 | Reglas puras portadas del prototipo | Sonnet | | hecho | — | e909838 | 138 pruebas; RutSchema no enlazado a normRut (dígitos verificadores de T1.1 inválidos), se agregó RutValidoSchema |
| T1.3 | DDL, setup del emulador y migraciones | Sonnet | | hecho | — | 48d430a | 10 tablas, idempotente; DDL del doc 04 sin cambios; @types/node en db |
| T1.4 | Seed de definiciones | Haiku | | hecho | — | 306fb69 | 30/125/3+proceso verificado en la base; 2da corrida no cambia versiones |
| T1.5 | Seed de demo | Haiku | | hecho | — | 7e6e065 | db:reset repetible; demo solo con SEED_DEMO=true; Carla (Lector) genera cambios como en el prototipo |
| T2.1 | Esqueleto NestJS 12 | Sonnet | | hecho | — | c208b76 | API en ESM (NodeNext); alias a contracts/src en Vitest; health aún fijo (T2.2); scope de /config.json es suposición |
| T2.2 | Spanner y transacciones | Sonnet | sí | hecho | APROBADO | 403c640 | 6 pruebas int. Para T2.5: quitar commit() de Tx y ampliar TiposParametros a arreglos |
| T2.3 | Autenticación y roles | Sonnet | sí | hecho | APROBADO | f3d3399 | jose 6.2.13; API no arranca en producción con AUTH_MODE=local |
| T2.4 | Leer configuración | Sonnet | | hecho | — | 6713275 | 20 pruebas int; reloj inyectable (FAKE_NOW pendiente en T2.5); seed extraído a db/scripts/sembrar.ts |
| T2.5 | Guardar lote de cambios | Sonnet | sí | hecho | APROBADO | 1ef4df5 | 38 pruebas int; FAKE_NOW solo en development |
| T2.6 | Sincronización | Haiku | | hecho | — | 96f147f | 6 pruebas int; desde= vacío cuenta como 0 |
| T2.7 | Presencia | Haiku | | hecho | — | 60ebdf7 | 6 pruebas int; proveedor Reloj duplicado en 2 módulos (unificar en cierre de fase) |
| T3.1 | Esqueleto Angular 22 | Haiku | | hecho | — | ed61d9b | CLI 22.2.6; core y demás 22.2.5 (22.2.6 no existe); concurrently 10.0.7 para dev |
| T3.2 | Estilos, tokens y marca | Haiku | | hecho | — | b232283 | 53 tokens idénticos al prototipo; logo en web/public (el doc 03 decía src/assets) |
| T3.3 | Shell de la aplicación | Sonnet | | hecho | — | d153a59 | Verificado en navegador (escritorio y móvil); /excepciones tras flag false |
| T3.4 | Autenticación en web | Sonnet | sí | hecho | APROBADO | 22d7dbf | Bug de arranque en blanco hallado en navegador y corregido; budget inicial 800kB (zod) |
| T3.5 | Store de configuración y sincronización | Sonnet | sí | hecho | APROBADO | 1c6768c | 162 pruebas web; sondeo verificado en navegador; guardar/resolver quedan para T4.5 |
| T3.6 | Componentes compartidos | Sonnet | | hecho | — | 8fd4c64 | Sin gráficos (pasan a T5.3); ToastHost aún sin montar en el shell; prefijo ui- en eslint |
| T4.1 | Restricciones y KPI | Sonnet | | hecho | — | a595eef | 209 pruebas web; 30 tarjetas y KPI 17/30, 122/125 verificados en navegador; "Ver reglas aplicadas" es modal como el prototipo; ModalService con opción contenido; arregladas ui-filtro, ui-slider-doble y ui-segmented |
| T4.2 | Novedades | Sonnet | | hecho | — | f9c3eb9 | 125 filas en 5 diccionarios verificadas en navegador; cabecera muestra N de M activas; monto y meses como campos numéricos |
| T4.3 | Parámetros | Sonnet | | hecho | — | f9c3eb9 | Servicio Reloj en shared (ahora, refresco 30 s, fijar para pruebas); tarjeta del proceso solo muestra estado (modal en T4.4) |
| T4.9 | Tailwind y estilos globales | Sonnet | | hecho | — | 9591611 | Tailwind 4.3.3 exacto; 53 tokens en tema.css (@theme); bundle 732.6→741.1 kB; sin cambios visibles (verificado en navegador tras reiniciar el servidor: hay que reiniciar npm run dev cuando cambian angular.json o postcss) |
| T4.4 | Detener y reactivar el proceso | Sonnet | sí | hecho | APROBADO | 5345cc8 | Opus: CAMBIOS en ronda 1 (parámetros sin atenuar) y APROBADO en ronda 2; guardado inmediato de proceso con 409; escaparHtml en shared; 51 pruebas int; pendiente sugerido: mover tooltip del switch a styles/ |
| T4.5 | Guardar, conflictos y descartar | Sonnet | sí | hecho | APROBADO | 8bd9379 | Primer hito usable. 3 casos probados con 2 sesiones; sobrescribio en auditoría; 343 pruebas web, 51 int. Sugerencias abiertas en bitácora |
| T4.6 | Bloqueo horario en la interfaz | Haiku | | hecho | — | 3bb612a | Verificado en navegador con la hora real (23:41, dentro de 23-04): banner, 31 switches y 20 campos deshabilitados; puedeEditar del store combina rol y bloqueo; Descartar sigue habilitado como el prototipo |
| T4.7 | Presencia en la interfaz | Haiku | | hecho | — | 3bb612a | Pedro y Luis se ven en la topbar; tooltip con nombre (la API no trae rol); cerrar sesión no envía DELETE (expira en 75 s) |
| T4.8 | Excepciones por RUT | Sonnet | sí | hecho | APROBADO | d3287db | Opus: CAMBIOS en ronda 1 (doc 05 sin actualizar) y APROBADO en ronda 2; flag apagado → API 404; 409 por operación e índice sin RUT; 73 pruebas int |
| T5.1 | API de listado de actividad | Sonnet | | hecho | — | 64e2c67 | RelojModule @Global hecho; RUT nunca expuesto en eventos; filtro 'Sistema' del prototipo no existe en SeccionActividad (decidir en T5.3) |
| T5.2 | API de resumen | Sonnet | sí | hecho | APROBADO (ronda 1) | 3a6f7e9 | KPI como objeto de 6; tope 366 días; porUsuario omite analistas con 0 cambios; T5.3 debe decidir de dónde sale «de N analistas» |
| T5.3 | Pantalla de registro de actividad | Sonnet | | hecho | — | 9c0644d | 508 pruebas web; «de N analistas» usa USUARIOS_DEMO (pendiente producción); filtro Sistema resuelto en cliente; se agregó «Excepciones» al filtro de sección |
| T6.1 | Notificador y tarjeta | Sonnet | | hecho | — | b71a58a | 3 intentos totales; variable nueva WEB_URL_BASE; NotificacionesModule aún sin importar en AppModule (T6.2); RUT enmascarado también en comentarios |
| T6.2 | Notificar después de cada guardado | Haiku | | hecho | — | 3c29ea0 | Haiku a la primera; proceso se guarda por POST /configuracion/cambios (no hay endpoint propio); 114 pruebas de integración |
| T7.1 | Catálogo de variables | Sonnet | sí | hecho | APROBADO (ronda 1) | fda53b5 | A: 19ba2ee API; B: 3397d33 web. Independiente de los filtros; solo Admin; sin bloqueo horario ni Teams |
| T8.1 | Pruebas end-to-end | Sonnet | | pausada | — | | Pausada por el usuario (11-11-2026): se retoma más tarde. Trabajo parcial (sin verificar ni probado 3 veces) guardado como commit wip en la rama fase-8-cierre-tecnico |
| T8.2 | Imagen única | Sonnet | sí | hecho | APROBADO tras 1 ajuste de documentación | 96bbb00 | Iniciada por indicación del usuario aunque T8.1 sigue pausada. Imagen 543 MB en disco (103 MB comprimida), usuario node, healthcheck; `servirWeb` en vez de ServeStaticModule |
| T8.3 | Verificación local y hook de git | Haiku | | hecho | — | PENDIENTE_HASH | Haiku a la primera. `npm run verify` OK en 82 s (lo corrí yo); el hook rechaza un commit con error de lint; `git remote -v` vacío; `prepare` activa core.hooksPath |
| T8.4 | Seguridad y accesibilidad | Sonnet | sí | pendiente | | | |
| T8.5 | Documentación y revisión final | Haiku + Opus | sí | pendiente | | | |

## Cierres de fase

| Fase | Revisión de Opus | Merge a main | Informe al usuario |
| --- | --- | --- | --- |
| 1 · Contratos y datos | CAMBIOS (1) → corregido por Sonnet | merge local + tag fase-1 | entregado |
| 2 · API base | APROBADO (sin bloqueantes) | merge local + tag fase-2 | entregado |
| 3 · Web base | APROBADO (sin bloqueantes) | merge local + tag fase-3 | entregado |
| 4 · Pantallas de configuración | CAMBIOS (1) → reloj único corregido; APROBADO en ronda 2 | merge local + tag fase-4 | entregado |
| 5 · Registro de actividad | APROBADO (sin bloqueantes) | merge local + tag fase-5 | entregado |
| 6 · Notificaciones en Teams | CAMBIOS (1) → RUT pegado a letras y recorte corregidos; APROBADO en ronda 2 | merge local + tag fase-6 | entregado |
| Final (T8.5) | | | |

## Bitácora

(Una línea por evento relevante: decisiones, bloqueos, cambios de modelo.)
- 2026-11-10 · T0.2: se cambió el script format a --check y se agregó format:fix (con --write, el criterio de aceptación reescribía archivos). T0.3: Docker Desktop estaba apagado; el orquestador lo abrió.
- 2026-11-10 · Cierre fase 1: Opus pidió cambios (corte semanal rechazado por los esquemas; seed sin validar contra contracts). Corregido en 1 ronda. Pendiente para fases siguientes: Carla (Lector) genera cambios en el demo (puede chocar con el 403 en test:int); `--reset` sin SEED_DEMO no borra auditoria/lote_cambio; fecha de referencia del demo = hoy (fijable para e2e).
- 2026-11-10 · T2.3 (sugerencias de Opus, no bloquean): documentar para el despliegue que el issuer de Entra /v2.0 exige accessTokenAcceptedVersion=2; unificar token local sin rol a 403 (hoy 401); considerar clockTolerance 30s en Entra.
- 2026-11-10 · T2.5 (sugerencias de Opus, no bloquean): usar batchUpdate en repository y auditoría (bajar ~400 DML a un viaje por tabla); rechazar o filtrar cambios con data igual al guardado (hoy proceso activo→activo audita 'reactivar'); la relectura tras el commit puede adelantarse a otro guardado (anotar o leer en commit timestamp). Revisar al cierre de fase 2.
- 2026-11-10 · Cierre fase 2 (Opus APROBADO, sin bloqueantes). Sugerencias para hacer ANTES de T5.1: (1) RelojModule @Global en common/ (hoy el proveedor Reloj está duplicado en configuracion y presencia); (2) filtrar cambios sin efecto (data igual a lo guardado) para no ensuciar la auditoría; (3) batchUpdate en repository/auditoría, snapshot de solo lectura en sincronizar e índice en lote_cambio(config_version) antes de producción.
- 2026-11-10 · T3.6: los gráficos (ui-col-chart, ui-strip-chart, ui-hbars) se mueven a T5.3 (ahí se conocen los datos). Montar ToastHostComponent en el shell al hacer T3.4. ModalService: un cuerpo con inputs (diálogo de conflictos) necesitará abrirComponente.
- 2026-11-10 · T3.4 (sugerencias de Opus): mostrar el switch maestro deshabilitado para Lector (doc 06 dice controles deshabilitados) al hacer T4.4; pruebas de 409/423 intactos en errorInterceptor y del anti-bucle de MsalAuthService (CLAVE_ULTIMO_REDIRECT nunca se borra); mensaje si falla /config.json; evaluar zod/mini o subpath de contracts para el bundle.
- 2026-11-10 · T3.5 (sugerencias de Opus para T4.5): fijarSobrescritura debe comprobar puedeEditar() y que exista remote[id]; aplicarSync podría hacer set solo de lo que cambió; quitar el input pendientes del shell si nadie lo usa.
- 2026-11-10 · Cierre fase 3 (Opus APROBADO, sin bloqueantes). Arreglado en el cierre: lang="es" y título en index.html. Para la fase 4: (1) escapar HTML de valores de usuario (comentarios, RUT, nombres) antes de pasarlos a ModalService texto/items (helper escaparHtml); quitar @angular/forms si nadie lo usa; (2) ui-filtro: botón "Solo esta" dentro de un label (no válido); ui-segmented sin flechas/tabindex móvil; ui-slider-doble con lo=hi=max tapa el pulgar "lo" (subir z-index).
- 2026-11-11 · T4.4 y T4.5 (sugerencias de Opus, no bloquean): mover el tooltip oscuro del switch maestro (`.tip`, `.cal::after`) a styles/ si repite ui-info-pop; en aplicarSync ignorar las versiones del lote en vuelo (hoy un sondeo adelantado al 200 muestra un toast de conflicto falso que se corrige solo); deshabilitar Descartar mientras hay guardado o modal abierto; role="status" duplicado entre el banner remoto y las notas `.remote-msg`. T4.9: Tailwind 4.3.3 exacto; reiniciar `npm run dev` cuando cambien angular.json o postcss.
- 2026-11-11 · T4.8 (sugerencias de Opus, no bloquean): con el flag apagado el Lector recibe 403 (no 404) en el POST porque el guard de roles corre antes; guardar configuración y excepciones son dos transacciones separadas (mostrar en la interfaz qué quedó guardado si falla la segunda); la lista de excepciones carga todo y filtra en el cliente (revisar si pasan de unos miles); sin sondeo de excepciones.
- 2026-11-11 · Cierre fase 4 (Opus: CAMBIOS en ronda 1 por reloj duplicado/bloqueo con hora del cliente; corregido con Reloj único sincronizado con el servidor; APROBADO en ronda 2). Sugerencias para el resto: RelojModule @Global como primer paso de T5.1; filtrar cambios sin efecto, batchUpdate e índice lote_cambio(config_version) antes de producción; "hace N min" de última modificación solo cubierto por pruebas.
- 2026-11-11 · Fase 5: las pruebas (vitest) no revisan tipos; un error de tipos en la API (FilaAgregado) solo apareció al levantar `npm run dev`. Desde ahora la verificación incluye `npm -w api run build`, y tras cambiar `contracts/` hay que correr `npm -w contracts run build` (la API lee `contracts/dist`). Pendientes T5.3: «de N analistas» sale de USUARIOS_DEMO (no hay catálogo de analistas en producción); el filtro «Sistema» con «Todos los tipos» recorre todas las páginas en el cliente (revisar si el volumen crece).
- 2026-11-11 · Cierre fase 5 (Opus APROBADO en ronda 1, sin bloqueantes). Sugerencias: (1) aceptar `seccion=sistema` en GET /actividad y quitar `listarTodos` del store (hoy «Sistema» + «Todos los tipos» pide todas las páginas por cada clic); (2) tooltip de gráficos no llega con teclado: `tabindex=0` y `aria-label` en cada marca; (3) reemplazar `::ng-deep` de `.mon-sel select` por clase global.
- 2026-11-11 · Cierre fase 6 (Opus: CAMBIOS en ronda 1 porque un RUT escrito en un comentario podía salir completo en la tarjeta; corregido por Sonnet; APROBADO en ronda 2). Pendientes: probar la tarjeta en un Teams real (cómo se ven los `\*` del RUT enmascarado; canal y webhook por definir, doc 12); `12,345,678-5` con comas y verificador en otra línea no se enmascaran (poco probable); quitar el `try/catch` redundante en cambios.service y excepciones.service (o un helper `notificarSinEsperar`); la máscara también tapa números tipo `1.500.000 5` y teléfonos (decisión: ante la duda se enmascara).
- 2026-11-11 · T7.1 aprobada por Opus (gate, ronda 1). Arreglado antes del merge: el estilo `textarea` del modal pisaba el de los formularios (ahora solo `.modal-comentario`). Sugerencias pendientes: índice único del código distingue mayúsculas (usar `UPPER(codigo)` en `codigo_vigente`) y el seed compara sin tolerar minúsculas creadas por un Admin; falta prueba de dos POST simultáneos con el mismo código; `variables.service.spec.ts` usa `{} as never` y aporta poco. El catálogo no se conecta aún con los filtros (decisión del usuario).
- 2026-11-24 · T8.2 (Opus: CAMBIOS solo de documentación, corregido). Sugerencias para T8.4/T8.5: cabeceras de caché (`max-age=31536000, immutable` para assets con hash; hoy `max-age=0`), excluir `.js.map` de la imagen, quitar `X-Powered-By` con helmet (T8.4), `PORT=${PORT:-8080}` de `start:prod` no funciona en Windows (dejar el 8080 por defecto en el schema). Al retomar T8.1: el script del workspace e2e se llama ahora `e2e` (antes `test`) para que `npm test` no lo ejecute.
