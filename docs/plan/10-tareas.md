# 10 · Tareas

40 tareas en 9 fases. Cada tarea dice qué modelo la implementa y si Opus la revisa sola (**gate**) o junto con su fase.

- **Haiku**: trabajo mecánico y acotado (configuración, portar datos o CSS, documentación).
- **Sonnet**: lógica, componentes, endpoints y pruebas.
- **Opus**: solo revisa; no implementa. Revisa cada tarea marcada **gate** y, al cerrar cada fase, el diff completo de la fase.

Leyenda de dependencias: una tarea parte cuando sus dependencias están en `hecho` en [estado.md](estado.md).

---

## Fase 0 · Preparación

### T0.1 · Node 26, git local y monorepo — Haiku
- Depende de: —
- Hacer: verificar `node -v`; si no es 26, probar `source ~/.nvm/nvm.sh && nvm use 26`; si tampoco, **detenerse y pedir al usuario** `nvm alias default 26`. `git init -b main` **sin remoto**; `package.json` raíz con workspaces `contracts`, `db`, `api`, `web` y `engines.node >=26`; `.nvmrc` (26); `.gitignore` (node_modules, dist, .env, api/tmp, coverage, .angular, test-results). El primer commit incluye `docs/`, `CLAUDE.md` y `.claude/`.
- Aceptación: `node -v` 26.x; `npm -v` ≥ 10; `git remote -v` vacío; `git status` limpio tras el commit `chore: estructura inicial [T0.1]`.

### T0.2 · TypeScript, ESLint y Prettier — Haiku
- Depende de: T0.1
- Hacer: `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `paths` a `@originacion/contracts`), TypeScript `~6.0.3` en la raíz, `eslint.config.mjs` flat (typescript-eslint; angular-eslint se agrega en T3.1), Prettier (`printWidth 120`, comillas simples), `.editorconfig`, scripts `lint` y `format`.
- Aceptación: `npm run lint` y `npm run format -- --check` corren sin errores sobre el repo vacío.

### T0.3 · Emulador y variables de entorno — Haiku
- Depende de: T0.1
- Hacer: `docker-compose.yml` (emulador 1.5.59, puertos 9010 y 9020), `.env.example` del doc 08, script `emulador`.
- Aceptación: `npm run emulador` levanta el contenedor y el puerto 9010 responde.

---

## Fase 1 · Contratos y datos

### T1.1 · Paquete `contracts`: dominio y esquemas — Sonnet
- Depende de: T0.2
- Hacer: `contracts/` como paquete `@originacion/contracts` (ESM, build con `tsc`). `dominio/item.ts` y `esquemas/*` del doc 05 con Zod 4.6: unión discriminada de `data` por tipo, request y respuestas de cambios, excepciones, actividad, auth.
- Aceptación: `npm -w contracts run build` genera `dist` con tipos; pruebas de que cada esquema acepta un ejemplo válido y rechaza uno inválido por tipo.

### T1.2 · Reglas puras portadas del prototipo — Sonnet
- Depende de: T1.1
- Hacer: `reglas/rut.ts`, `reglas/bloqueo.ts`, `reglas/ejecucion.ts`, `reglas/textos.ts` y `formato/*` portando `normRut`, `fmtRut`, `lockState`, `lockText`, `execInfo`, `nextMonthly`, `valueText`, `chipText`, `stopTxt`, `clp`, `fmtDate`, `fmtTs`, `rel` del prototipo (líneas ~893–1001 y ~1536–1554). Recibir `ahora` y `tz` como parámetros (sin `new Date()` interno).
- Aceptación: pruebas con los casos de la tabla del doc 09; mismos textos que muestra el prototipo.

### T1.3 · DDL, setup del emulador y migraciones — Sonnet
- Depende de: T0.3, T1.1
- Hacer: `db/migrations/V001__esquema_inicial.sql` (doc 04), `db/scripts/setup-emulador.ts` (crea instancia `local` y base `originacion-config` si no existen), `db/scripts/migrate.ts` (aplica en orden y registra en `schema_migrations`), scripts `db:setup` y `db:migrate` con `tsx`.
- Aceptación: con el emulador recién levantado, `db:setup && db:migrate` crea todas las tablas; correrlo dos veces no falla ni duplica.

### T1.4 · Seed de definiciones — Haiku
- Depende de: T1.3
- Hacer: `db/seed/definiciones.ts` copiando las constantes del prototipo (líneas ~719–856) a datos tipados con los tipos de `contracts`; `db/scripts/seed.ts` idempotente con `--reset`.
- Aceptación: prueba que verifica los conteos del doc 04 (30/125/3+proceso y por tipo, grupo y diccionario) y que una segunda ejecución no cambia versiones.

### T1.5 · Seed de demo — Haiku
- Depende de: T1.4
- Hacer: `db/seed/demo.ts`: usuarios de demo, 180 días de `sesion_log`, `lote_cambio`/`auditoria` y `ejecucion_proceso` con semilla fija (portar `monDemoData`, líneas ~1776–1811), 3 excepciones del prototipo. Solo si `SEED_DEMO=true`. Script `db:reset`.
- Aceptación: `npm run db:reset` deja la base lista; misma semilla → mismos datos.

**Cierre de fase 1: revisión de Opus de todo el diff de la fase.**

---

## Fase 2 · API base

### T2.1 · Esqueleto NestJS 12 — Sonnet
- Depende de: T1.1
- Hacer: `api/` con Nest 12.4 (Express 5), `ConfigModule` con esquema Zod de entorno, `ConsoleLogger` JSON, prefijo `api/v1`, `ZodValidationPipe` propio en `common/zod` (con `createZodDto`), `ErrorFilter` con el formato del doc 05, `HealthModule`, `GET /config.json`, Vitest con `unplugin-swc`.
- Aceptación: `npm -w api run start:dev` arranca; `/api/v1/health` 200; un DTO inválido devuelve 400 con `code: VALIDACION`.

### T2.2 · Spanner y transacciones — Sonnet — **gate**
- Depende de: T2.1, T1.3
- Hacer: `SpannerModule` global, `runInTransaction` con reintentos, cierre limpio al apagar, `health` con `SELECT 1`. Infra de integración: crea una base temporal por suite en el emulador, migra y borra al final.
- Aceptación: `npm run test:int` levanta una base, escribe y lee en una transacción y la limpia.

### T2.3 · Autenticación y roles — Sonnet — **gate**
- Depende de: T2.1
- Hacer: `JwtAuthGuard` global con jose (modos `local` y `entra`), `RolesGuard`, decoradores `@Roles`, `@Public`, `@Usuario`; `GET /me`; `POST /dev/token` solo en local y fuera de producción; `POST /sesion`.
- Aceptación: sin token 401; token de Lector en endpoint de Editor 403; `/dev/token` responde 404 con `NODE_ENV=production`; pruebas de cada caso.

### T2.4 · Leer configuración — Sonnet
- Depende de: T2.2, T2.3, T1.4
- Hacer: repository y service de `filtro` y `parametro_proceso`; `GET /configuracion` con `data = {on, ...valor}`, `por`, `porNombre`, `en`, `configVersion` y hora del servidor.
- Aceptación: prueba de integración que devuelve 30 + 125 + 3 + proceso con los valores por defecto del prototipo.

### T2.5 · Guardar lote de cambios — Sonnet — **gate**
- Depende de: T2.4, T1.2
- Hacer: `POST /configuracion/cambios` según doc 05 y doc 07: transacción única, versiones, 409 con datos del servidor, 423 por bloqueo horario (`FAKE_NOW` solo en desarrollo), validación contra definición, `lote_cambio` + `auditoria` + `config_estado`, acción deducida, `sobrescribio`.
- Aceptación: pruebas de integración: guardado OK (versiones +1, auditoría por ítem, un lote, `configVersion` +1); 409 deja la base idéntica; 423 dentro del horario y 200 fuera; Lector 403; valor fuera de rango 400.

### T2.6 · Sincronización — Haiku
- Depende de: T2.5
- Hacer: `GET /configuracion/cambios?desde=` (ítems con cambios en lotes posteriores a esa versión).
- Aceptación: tras un guardado, `desde=versionAnterior` devuelve solo los ítems cambiados; `desde=versionActual` devuelve lista vacía.

### T2.7 · Presencia — Haiku
- Depende de: T2.3, T2.2
- Hacer: `PUT`, `DELETE` y `GET /presencia` (conectados con `visto_en` < 75 s).
- Aceptación: dos usuarios con latido aparecen; tras `DELETE` desaparece al instante.

**Cierre de fase 2: revisión de Opus del diff de la fase.**

---

## Fase 3 · Web base

### T3.1 · Esqueleto Angular 22 — Haiku
- Depende de: T0.2, T1.1
- Hacer: `ng new web` (Angular 22.2, standalone, SCSS, routing, sin SSR, zoneless, Vitest); `proxy.conf.json` a `localhost:3000`; angular-eslint; script `dev` en la raíz con api y web en paralelo; alias a `@originacion/contracts`.
- Aceptación: `npm run dev` muestra la app en :4200 y `/api/v1/health` responde a través del proxy; `ng test` y `ng lint` pasan.

### T3.2 · Estilos, tokens y marca — Haiku
- Depende de: T3.1
- Hacer: `_tokens.scss` con los tokens `:root` y alias semánticos del prototipo (líneas ~14–75) sin cambiar valores; base tipográfica; Poppins con `@fontsource/poppins`; `Logo-banco-BICE.svg` en assets (no usar el de BICE Vida).
- Aceptación: una página de prueba muestra colores y tipografía idénticos al prototipo.

### T3.3 · Shell de la aplicación — Sonnet
- Depende de: T3.2
- Hacer: layout del prototipo (líneas ~547–669): sidebar con menú Gestión y Monitoreo (sin los enlaces a Looker), puntos de cambios pendientes, usuario con avatar y botón de salir; topbar con migas, título, descripción de la vista, presencia y switch maestro (vacío por ahora); rutas lazy del doc 06.
- Aceptación: navegar entre rutas cambia título, migas y descripción como `VIEWS` del prototipo; responsive a una columna bajo el corte del prototipo.

### T3.4 · Autenticación en web — Sonnet — **gate**
- Depende de: T3.3, T2.3
- Hacer: `AuthService` con `DevAuthService` (`/login-dev`) y `MsalAuthService` (sin probar contra Entra hasta tener App Registration), `authInterceptor`, `errorInterceptor`, guard de sesión, `POST /sesion` al entrar, cerrar sesión con aviso de cambios sin guardar, pantalla `/sesion-cerrada`.
- Aceptación: login con cada usuario de demo; Lector ve controles deshabilitados; 401 vuelve al login; build sin errores en modo `entra`.

### T3.5 · Store de configuración y sincronización — Sonnet — **gate**
- Depende de: T3.4, T2.6
- Hacer: `ConfiguracionStore` (doc 06) con base, draft, remote, overwrite, `dirtyIds`, conteo por sección, KPI; cliente HTTP tipado con `contracts`; `SyncService` con pausa en pestaña oculta.
- Aceptación: pruebas unitarias del store: editar marca dirty; volver al valor original lo limpia; sync de un ítem no editado lo actualiza; sync de un ítem editado lo deja en `remote`; descartar restaura.

### T3.6 · Componentes compartidos — Sonnet
- Depende de: T3.2
- Hacer: los componentes de la tabla `shared/ui` del doc 06 con el CSS del prototipo, `ModalService` (CDK Dialog con comentario opcional, botón peligro) y `ToastService`.
- Aceptación: cada control funciona con teclado y lector de pantalla como en el prototipo; pruebas de `ui-slider-doble` (no cruza valores) y del modal (resuelve con comentario o `null`).

**Cierre de fase 3: revisión de Opus del diff de la fase.**

---

## Fase 4 · Pantallas de configuración

### T4.1 · Restricciones y KPI — Sonnet
- Depende de: T3.5, T3.6
- Hacer: pantalla de restricciones por grupos con "N de M activas", tarjeta por regla con switch, info técnica, descripción, etiqueta "por confirmar" y control por tipo (`window`, `slider`, `flag`, `range`); barra de filtros (búsqueda, categorías, estado); popover "Ver reglas aplicadas" con chips; los 4 KPI de la cabecera con `execInfo`.
- Aceptación: mismos textos, grupos y comportamiento que el prototipo para las 30 reglas; filtros combinables; KPI correctos.

### T4.2 · Novedades — Sonnet
- Depende de: T4.1
- Hacer: tabla por diccionario con switch, info técnica, detalle y parámetro (`rango`: Δ monto en M$ y meses; `literal`: "Cualquier cambio vs. ayer"); etiquetas "No existe" e "Inactiva en 1.0"; mismos filtros.
- Aceptación: 125 filas en 5 diccionarios; editar un rango marca el ítem y la savebar.

### T4.3 · Parámetros — Sonnet
- Depende de: T4.1
- Hacer: tarjetas de `p_full` (fecha con etiqueta "Vigente: hoy se ejecuta FULL" / "Vencida"), `p_ventana` (rango de horas) y `p_bloqueo` (desde/hasta con texto del bloqueo y estado actual), más la tarjeta de detención del proceso.
- Aceptación: textos de `lockText` y estado "Ahora: …" como el prototipo, incluida la ventana que cruza medianoche.

### T4.9 · Tailwind y estilos globales — Sonnet
- Depende de: T4.1, T4.2, T4.3 (se hace antes de T4.4)
- Hacer: instalar Tailwind CSS v4 en `web/` (versión fija, con `@tailwindcss/postcss` y `.postcssrc.json`), cargarlo desde `web/src/styles/` y mapear los 53 tokens de `_tokens.scss` a `@theme` sin cambiar valores. Mover a `web/src/styles/` (capas `base`, `components`, `utilities`) los estilos repetidos entre componentes (tarjeta, botón, tabla, tag, campos, barra de filtros, KPI) y migrar T4.1–T4.3 y los `ui-*` para que usen esas clases en vez de duplicarlas. Documentar la convención en `docs/plan/06-frontend-angular.md` (sección Estilos) y en `CLAUDE.md`.
- Aceptación: la interfaz se ve igual que antes (comparar capturas de restricciones, novedades y parámetros en escritorio y móvil); no quedan bloques de CSS repetidos entre componentes; los `.scss` de componente solo guardan lo propio del componente; lint, pruebas, formato y build pasan; el budget del build no sube más de 30 kB.

### T4.4 · Detener y reactivar el proceso — Sonnet — **gate**
- Depende de: T4.3, T2.5
- Hacer: switch maestro con modal (detener hasta fecha o indefinidamente, comentario), banner rojo, pill con calendario, guardado inmediato del ítem `proceso` con su versión y manejo de 409 ("El estado del proceso cambió").
- Aceptación: detener y reactivar quedan en auditoría como `detener`/`reactivar`; dos usuarios: el segundo recibe el aviso de conflicto.

### T4.5 · Guardar, conflictos y descartar — Sonnet — **gate**
- Depende de: T4.1, T2.5
- Hacer: savebar con conteo y detalle por pantalla; modal "Guardar cambios" con antes → después y comentario; modal de conflicto por campo (mío o suyo) que reintenta con `sobrescribe`; descartar; avisos de cambios remotos en ítem y banner; destello de ítems actualizados; toasts del prototipo.
- Aceptación: e2e manual con dos ventanas reproduce los tres casos del prototipo (guardar limpio, conflicto mantener el mío, conflicto usar el suyo) y la auditoría registra `sobrescribio`. **Primer hito usable.**

### T4.6 · Bloqueo horario en la interfaz — Haiku
- Depende de: T4.5
- Hacer: banner de bloqueo, switch y botón guardar deshabilitados, modal "Edición bloqueada" ante un 423, toast al empezar y terminar el bloqueo (revisión cada 30 s).
- Aceptación: con `FAKE_NOW` dentro del horario, la interfaz queda en solo lectura y el 423 muestra el modal.

### T4.7 · Presencia en la interfaz — Haiku
- Depende de: T2.7, T3.3
- Hacer: avatares de otros conectados en la topbar con tooltip, latido y salida en `pagehide`.
- Aceptación: dos ventanas se ven mutuamente; al cerrar una, desaparece en el siguiente sondeo.

### T4.8 · Excepciones por RUT — Sonnet — **gate**
- Depende de: T4.5
- Hacer: API `GET /excepciones` y `POST /excepciones/cambios` (versión por RUT, 409, 423, auditoría con RUT solo en la tabla) y pantalla del prototipo (líneas ~1376–1495): lista con estado vigente/vencida, agregar varios RUT con validación módulo 11, quitar, editar. Detrás de `FEATURE_EXCEPCIONES` (apagado por defecto, como el prototipo).
- Aceptación: RUT inválido rechazado en web y api; dos usuarios agregando RUT distintos no generan conflicto; mismo RUT sí.

**Cierre de fase 4: revisión de Opus del diff de la fase.**

---

## Fase 5 · Registro de actividad

### T5.1 · API de listado de actividad — Sonnet
- Depende de: T2.5, T1.5
- Hacer: `GET /actividad` uniendo auditoría, ejecuciones y sesiones con filtros, búsqueda y paginación (doc 07).
- Aceptación: pruebas de integración con datos de demo: filtros por tipo, usuario, sección y texto; orden descendente; totales correctos.

### T5.2 · API de resumen — Sonnet — **gate**
- Depende de: T5.1
- Hacer: `GET /actividad/resumen` con KPI y variación contra el período anterior, y las 4 series agrupadas por día en `America/Santiago`.
- Aceptación: con datos fijos, los números coinciden con un cálculo manual en la prueba; un período sin datos devuelve ceros, no errores.

### T5.3 · Pantalla de registro de actividad — Sonnet
- Depende de: T5.2, T3.6
- Hacer: pantalla del prototipo (líneas ~1831–1955): período 7/30/90 o personalizado, 4 KPI, gráficos `ui-col-chart`, `ui-strip-chart` y dos `ui-hbars` con tooltip, listado con filtros, búsqueda y paginación de 15.
- Aceptación: mismo aspecto y comportamiento que el prototipo; los datos vienen de la API.

**Cierre de fase 5: revisión de Opus del diff de la fase.**

---

## Fase 6 · Notificaciones en Teams

### T6.1 · Notificador y tarjeta — Sonnet
- Depende de: T2.5
- Hacer: interfaz `Notificador`, `TeamsWebhookNotificador` (POST de Adaptive Card, 3 reintentos) y `OutboxLocalNotificador`; constructor de la tarjeta con autor, rol, cambios con `valueText`, comentario, hora de Chile, enlace y RUT enmascarado.
- Aceptación: prueba con un servidor HTTP falso: 3 reintentos ante 500; la tarjeta nunca contiene un RUT completo.

### T6.2 · Notificar después de cada guardado — Haiku
- Depende de: T6.1, T4.4, T4.8
- Hacer: llamar al notificador tras el commit en cambios, proceso y excepciones; marcar `notificado_en`.
- Aceptación: guardar en local agrega una línea a `api/tmp/teams-outbox.jsonl` con el nombre de quien guardó; si el notificador falla, el guardado igual responde 200.

**Cierre de fase 6: revisión de Opus del diff de la fase.**

---

## Fase 7 · Catálogo de variables (por confirmar)

### T7.1 · Catálogo de variables (rol Admin) — Sonnet — **gate**
- Depende de: T4.5 y **confirmación del usuario**
- Hacer (confirmado por el usuario el 11-11-2026): ficha editable e **independiente** de los filtros (los filtros siguen leyendo sus definiciones del código). Migración `variable` (código único, nombre, diccionario BANCO/CMF/ESTRATEGIA/COMERCIAL/RENTA, tipo literal/rango, descripción, activa, versión, borrado lógico), sembrada con las definiciones existentes. API `GET/POST/PATCH/DELETE /variables` solo Admin (403 a los demás; versión por ficha → 409; auditoría en la misma transacción con sección `variables`; sin bloqueo horario ni tarjeta de Teams). Pantalla `/variables` con entrada propia en el menú, visible solo para Admin: tarjeta con buscador, filtro por diccionario, switch activa/inactiva, «Nueva variable», edición y eliminación en modal.
- Aceptación: el Admin crea, edita, desactiva y elimina (lógico); Editor y Lector reciben 403 en la API y no ven el menú; dos Admin editando la misma ficha → 409 sin escritura parcial; cada cambio queda en auditoría y aparece en el registro de actividad con sección «variables»; código duplicado → 400 claro; pruebas de integración y de componentes.

---

## Fase 8 · Cierre técnico

### T8.1 · Pruebas end-to-end — Sonnet
- Depende de: fase 5 y fase 6
- Hacer: Playwright con los 5 flujos del doc 09, levantando emulador, seed y app.
- Aceptación: `npm run e2e` pasa en local de forma estable (3 corridas seguidas).

### T8.2 · Imagen única — Sonnet — **gate**
- Depende de: T8.1
- Hacer: `Dockerfile` multi-etapa (build de contracts, web y api; imagen final `node:26-slim` con usuario no root, solo `api/dist` + `public`), `npm run build` y `start:prod`.
- Aceptación: `docker build` y `docker run` con el emulador sirven la app en :8080 con login local.

### T8.3 · Verificación local y hook de git — Haiku
- Depende de: T8.2
- Hacer: git es solo local, así que no hay CI en GitHub. `scripts/verify.sh` y `npm run verify` (lint, test, test:int con el emulador, build y `docker build` sin publicar); `.githooks/pre-commit` con lint y pruebas unitarias de los workspaces modificados; script `prepare` que ejecuta `git config core.hooksPath .githooks`.
- Aceptación: un commit con un error de lint es rechazado por el hook; `npm run verify` pasa completo; `git remote -v` sigue vacío.

### T8.4 · Seguridad y accesibilidad — Sonnet — **gate**
- Depende de: T8.2
- Hacer: `helmet` con CSP, `npm audit` sin altas, revisar que ningún log tenga RUT ni tokens, revisión de accesibilidad con axe en Playwright sobre las 5 pantallas.
- Aceptación: sin vulnerabilidades altas; sin violaciones graves de axe.

### T8.5 · Documentación y revisión final — Haiku, luego Opus — **gate**
- Depende de: T8.1–T8.4
- Hacer: README con arranque, comandos, variables y cómo probar conflictos y bloqueo; actualizar `12-decisiones-y-pendientes.md`. Opus revisa el repositorio completo contra este plan.
- Aceptación: una persona nueva levanta el proyecto siguiendo solo el README; veredicto final de Opus APROBADO.

## Fase 9 · Login simulado con tabla de usuarios (temporal, mientras no haya Entra en dev)

Decidido por el usuario el 29-11-2026. Solo existe con `AUTH_MODE=local` y `NODE_ENV` distinto de `production` (regla actual, sin cambios). En modo `entra` la pantalla y los endpoints no existen; la tabla la crea igual la migración `V005`, pero no se lee.

### T9.1 · Tabla `usuario`, contratos y API — Sonnet — **gate**
- Hacer: migración `V005__usuarios.sql` (tabla `usuario`: correo único, nombre, rol Admin/Editor/Lector, activo, version, timestamps, actualizado_por); seed con los 4 `USUARIOS_DEMO`; `POST /dev/token` busca el correo en la tabla (no registrado o inactivo → 400 «Este correo no está registrado»); el verificador local revalida en cada request que el usuario siga activo y toma su rol vigente de la tabla; CRUD `/usuarios` solo Admin (listar, crear, editar rol/nombre/activo con versión → 409), con auditoría `seccion=usuarios` en la misma transacción; no se puede dejar el sistema sin un Admin activo.
- Aceptación: pruebas unitarias e integración; endpoints 404 en modo `entra`; 403 para Editor y Lector.

### T9.2 · Pantalla de ingreso que simula Entra — Sonnet
- Depende de: T9.1
- Hacer: `/login-dev` pasa a dos pasos: botón «Iniciar sesión con Microsoft» (logo SVG de Microsoft) y luego una tarjeta estilo Microsoft con campo de correo y «Siguiente», sin contraseña. Error visible si el correo no está registrado. Actualizar los e2e que entran por `/login-dev`.
- Aceptación: pruebas de componente; `npm run e2e` pasa.

### T9.3 · Pantalla «Usuarios» (Admin) — Sonnet
- Depende de: T9.1
- Hacer: entrada «Usuarios» en el menú de Administración, solo Admin y solo en modo `local`; listado y ficha para crear, cambiar nombre/rol y activar/desactivar, mismo patrón que el catálogo de variables (T7.1). «Usuarios» en el filtro de sección del registro de actividad.
- Aceptación: pruebas de componente y store; axe sin violaciones graves.

## Fase 10 · Despliegue manual sin gcloud ni Docker

Pedido del usuario el 29-11-2026: en el equipo del banco no podrá usar gcloud ni Docker.

### T10.1 · SQL para Spanner Studio, paquete para Cloud Run y guía — Sonnet
- Hacer: `npm run db:exportar-sql` (DDL de las migraciones + datos del emulador en `entregables/spanner/`, sin `presencia`; demo aparte), `npm run db:verificar-sql` (carga los archivos en una base temporal del emulador y compara conteos), `npm run empaquetar` (app compilada + `Dockerfile` de solo ejecución + zip en `entregables/cloud-run/`) y la guía `docs/despliegue-manual.md`.
- Aceptación: verificación OK; el paquete arranca sin Docker (`/api/v1/health` y `/`); zip sin `.env`, `node_modules` ni `.map`.

## Fase 11 · Publicación al proceso de filtros

Diseño, criterios y dependencias con BICE en [13-publicacion-al-proceso.md](13-publicacion-al-proceso.md).

### T11.1 · Traducción compartida en contracts — Sonnet
- Hacer: mover `construirPropuesta` a `contracts/src/publicacion/` recibiendo `ItemConfig` y con la opción `incluir`, con sus pruebas; `db/` depende de `@originacion/contracts` y lo compila antes de sus scripts; `db:propuesta`, seed y `db:where` leen `PUBLICACION_SCHEMA` y `FEATURE_EXCEPCIONES`; `db:where` usa `hoyISO` de contracts.
- Aceptación: con la configuración actual, seed, `db:propuesta` y `db:where` dan el mismo resultado que antes; con `FEATURE_EXCEPCIONES=false` no se publican excepciones; pruebas pasan.

### T11.2 · Publicar en cada guardado — Sonnet — **gate**
- Depende de: T11.1
- Hacer: módulo `api/src/publicacion/` (repository + service) llamado desde `cambios.service.ts` y `excepciones.service.ts` dentro de la misma transacción, con lectura completa **antes** de escribir, comparación por columnas de negocio y versión publicada = máxima publicada + 1 solo si cambia el negocio (doc 13, puntos 2 a 4); variables `PUBLICACION_SCHEMA` (validada como identificador) y `PUBLICACION_HABILITADA`; `ejecutarLote` en el envoltorio de transacción.
- Aceptación: los criterios del doc 13 con pruebas de integración (incluye 409/423/400 sin filas nuevas y error de publicación sin guardado).

### T11.3 · Aviso en restricciones sin traducción — Haiku
- Depende de: T11.1
- Hacer: aviso «No se publica al proceso» en las filas de Restricciones que la traducción no puede publicar.
- Aceptación: prueba de componente; axe sin violaciones graves.

### T11.4 · Documentación y e2e — Haiku
- Depende de: T11.2
- Hacer: actualizar docs 04, 05, 07 y `docs/despliegue-manual.md`; e2e de un guardado que publica.
- Aceptación: `npm run e2e` pasa.

## Fase 12 · Ajustes de filtros

Diseño y criterios en [14-ajustes-de-filtros.md](14-ajustes-de-filtros.md).

### T12.1 · Detención de máximo 7 días — Haiku
- Hacer: quitar «Indefinidamente» del modal; fecha entre hoy y hoy + 7 (`DIAS_MAX_DETENCION` en contracts); la API rechaza detención sin fecha o a más de 7 días; textos sin «indefinidamente».
- Aceptación: pruebas de contracts, API y modal; una detención indefinida ya guardada se sigue mostrando.

### T12.2 · Selector de columnas y ventana oculta — Sonnet — **gate**
- Depende de: T12.1
- Hacer: `columnas` en la data `window`, `columnasActivas` en contracts usada por web, API y traducción; validación en la API; casillas por columna en la tarjeta; ocultar la ventana de observación; textos con «N de M columnas».
- Aceptación: sin tocar el selector la publicación no cambia; desmarcar una columna publica la regla sin esa condición (prueba de integración).

### T12.3 · Límites de barras editables por Admin — Sonnet — **gate**
- Depende de: T12.2
- Hacer: `min`/`max` en la data `slider` y `montoMin`/`montoMax` en la `window`; validación y 403 para quien no es Admin; «Editar límites» en la tarjeta solo para Admin.
- Aceptación: pruebas de contracts, API (incluye 403 sin filas nuevas) y componente.

### T12.4 · Documentación y e2e — Haiku
- Depende de: T12.3
- Hacer: docs 04, 05 y 06; e2e de los tres cambios.
- Aceptación: `npm run e2e` pasa.

## Fase 13 · Límites en el catálogo y columnas

Diseño y criterios en [15-limites-en-catalogo-y-columnas.md](15-limites-en-catalogo-y-columnas.md).

### T13.1 · Mejoras pendientes de la fase 12 — Haiku
- Hacer: la API valida solo los límites que vienen en la data; `DataWindow`/`DataSlider` exportados desde contracts y sin casts en la web (el e2e conserva su copia de `sumarDias`: no depende de contracts).
- Aceptación: pruebas de API (límites ausentes no se validan) y unitarias en verde.

### T13.2 · Modal de columnas y popover — Sonnet — **gate**
- Depende de: T13.1
- Hacer: botón con engranaje junto al switch de las reglas de ventana con 2 o más columnas; modal con casillas; popover con columnas activas en verde y apagadas atenuadas.
- Aceptación: aplicar en el modal deja la tarjeta con cambios sin guardar; cancelar no cambia nada; el popover refleja el borrador.

### T13.3 · Límites de barras en el catálogo — Sonnet — **gate**
- Depende de: T13.2
- Hacer: pestañas «Variables» y «Límites de barras» en el catálogo; modal Mínimo/Máximo que guarda un ítem con `POST /configuracion/cambios`; quitar «Editar límites» y `AuthService` de las tarjetas.
- Aceptación: guardar límites desde el catálogo cambia la barra en Restricciones; 409 recarga y avisa.

### T13.4 · Documentación y e2e — Haiku
- Depende de: T13.3
- Hacer: docs 04, 05 y 06; ajustar `ajustes-filtros.spec.ts` al modal y a la pestaña del catálogo.
- Aceptación: e2e completo en verde.

## Fase 14 · Catálogo de variables desde la metadata

Diseño: [doc 17](17-catalogo-desde-metadata.md).

### T14.1 · SQL seed de la metadata — Haiku
- Hacer: `db/scripts/exportar-metadata-sql.ts` y `db/seed/sql/metadata-tablones.sql` (2 schemas, `INSERT OR UPDATE`), con prueba de sincronía.

### T14.2 · Base y API del catálogo en solo lectura — Sonnet (gate)
- Hacer: `V006` borra `variable`; seed sin variables; `GET /variables` desde la metadata; sin escrituras ni 409; actividad sin unir con `variable`.
- Aceptación: unitarias e integración de la API (Admin 200 con 388 columnas, Editor y Lector 403, sin verbos de escritura).

### T14.3 · Pantalla de solo lectura — Sonnet (gate)
- Depende de: T14.2
- Hacer: pestaña «Variables» con tabla de la metadata, buscador y filtro por tablón; sin formulario ni acciones.

### T14.4 · Documentación y e2e — Haiku
- Depende de: T14.3
- Hacer: docs 01, 03, 04, 05, 06, 07, 08 y 12; e2e de axe sobre «Variables» y «Límites de barras», y prueba del catálogo (388 columnas, filtro CMF).
- Aceptación: e2e completo en verde.

## Fase 15 · Restricciones finales

Diseño, lista final de 16 restricciones y supuestos en [doc 18](18-restricciones-finales.md). Entregada por el usuario el 07-12-2026.

### T15.1 · Contracts, publicación y seed — Sonnet — **gate**
- Hacer: comparador explícito por restricción (`definicion.excluye`) invertido en la publicación con `nulo_cumple = true`; `flag` de solo switch con todas sus columnas; plantilla `CMF_SEMANAL` (propuesta, `V007` y `where.ts`); renta como condición simple sobre `RENTA_FINAL`; la lista final en `db/seed/definiciones.ts` y `db/seed/sql/definiciones.sql`; SQL de ajuste `db/seed/sql/ajuste-restricciones-fase-15.sql` (`npm run db:ajuste-fase-15-sql`); pruebas de contracts, db, api e integración.
- Aceptación: la propuesta publica 16 reglas (las 5 semanales con `CMF_SEMANAL`, la renta como `COMERCIAL.RENTA_FINAL >= valor`) y ninguna regla eliminada; el SQL de ajuste, corrido dos veces, deja el mismo resultado que una base nueva.

### T15.2 · Web: tarjetas de solo switch y KPI — Sonnet
- Depende de: T15.1
- Hacer: tarjetas de solo switch (sin barra ni engranaje); popover «i» con la condición; grupos vacíos ocultos; conteos de KPI; límites de barras; pruebas web y e2e.
- Aceptación: Restricciones muestra 16 reglas en 4 grupos (Renta 1, CMF 5, CMF semanal 5, Internos 5); las 5 CMF mensuales y la renta tienen barra, con 0 y $2.100.000 al partir; `npm run e2e` pasa.

### T15.3 · Documentación de la fase 15 — Haiku
- Depende de: T15.1
- Hacer: docs 04 (`excluye` y `plantilla`, V007, conteos y SQL de ajuste), 05 (`flag` solo switch, sin `range` en restricciones), 13 (contrato con ingeniería de datos: `CMF_SEMANAL`, comparadores invertidos, renta simple), 01, 16 (nota y preguntas 1 y 3 resueltas) y `docs/despliegue-manual.md` (cómo aplicar la fase 15 en una base con datos).
- Aceptación: los docs no mencionan «30 reglas» ni `RENTA_PROSPECTO` como estado actual, y los enlaces entre docs funcionan.

Cierre de fase: revisión de Opus, ajuste aplicado a la base local `originacion-config` (pedido del usuario) con la salida republicada, merge local y tag `fase-15`.

