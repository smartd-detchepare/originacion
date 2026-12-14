# Plan de desarrollo · originacion-mantenedor

Plan para construir el mantenedor de filtros de Originación 2.0 con **Angular 22** y **NestJS 12**, usando el **emulador de Cloud Spanner** en local, a partir del prototipo `../../../mantenedor/index.html`.

Versiones verificadas en el registro de npm el **10-11-2026**.

## Documentos

| # | Documento | Para qué sirve |
| --- | --- | --- |
| 01 | [Alcance y funcionalidades](01-alcance-y-funcionalidades.md) | Inventario de lo que hace el prototipo y qué entra al MVP |
| 02 | [Arquitectura y stack](02-arquitectura-y-stack.md) | Versiones exactas y decisiones técnicas |
| 03 | [Estructura del repositorio](03-estructura-del-repositorio.md) | Carpetas, scripts de npm y convenciones |
| 04 | [Modelo de datos](04-modelo-de-datos.md) | DDL de Spanner, carga inicial y reglas de transacción |
| 05 | [Contratos y API](05-contratos-y-api.md) | Endpoints, esquemas Zod y códigos de error |
| 06 | [Frontend Angular](06-frontend-angular.md) | Mapa del prototipo a componentes, estado con signals y estilos |
| 07 | [Backend NestJS](07-backend-nest.md) | Módulos, auth, transacciones, bloqueo horario y Teams |
| 08 | [Entorno local](08-entorno-local.md) | Emulador, variables de entorno, login de desarrollo y comandos |
| 09 | [Calidad, pruebas y revisión](09-calidad-pruebas-y-revision.md) | Definición de terminado, pruebas y checklist de revisión |
| 10 | [Tareas](10-tareas.md) | Backlog por fases con criterios de aceptación y modelo sugerido |
| 11 | [Orquestación con modelos](11-orquestacion-con-modelos.md) | Cómo se reparten el trabajo Haiku, Sonnet y Opus |
| 12 | [Decisiones y pendientes](12-decisiones-y-pendientes.md) | Decisiones tomadas, diferencias con el documento y preguntas abiertas |
| 13 | [Publicación al proceso](13-publicacion-al-proceso.md) | Fase 11: publicar cada guardado en las tablas que lee el proceso diario |
| 14 | [Ajustes de filtros](14-ajustes-de-filtros.md) | Fase 12: detención de 7 días, columnas por regla y límites de las barras |
| 15 | [Límites en el catálogo y columnas](15-limites-en-catalogo-y-columnas.md) | Fase 13: modal de columnas, popover con columnas activas y límites en el catálogo |
| 16 | [BBP v1.1](16-bbp-v1-1.md) | Fase 15: ajustes por el borrador del BBP (renta, reglas CMF semanales, novedades COMERCIAL) |
| 17 | [Catálogo desde la metadata](17-catalogo-desde-metadata.md) | Fase 14: catálogo de variables en solo lectura desde `METADATA_TABLONES_ORIGINACION`, con SQL seed |
| 18 | [Restricciones finales](18-restricciones-finales.md) | Fase 15: la lista final de 16 restricciones, comparador explícito, plantilla `CMF_SEMANAL` y SQL de ajuste |
| 19 | [BBP v1.2](19-bbp-v1-2.md) | Fase 16: nombres del BBP, columnas elegibles en 4 reglas de solo switch, regla de Banco y diccionarios de COMERCIAL, RENTA y Adicional |
| — | [Estado](estado.md) | Avance tarea por tarea (lo actualiza el orquestador) |
| — | [Prompt para la nueva sesión](../PROMPT-nueva-sesion.md) | Texto para iniciar el desarrollo |

## Resumen en 6 líneas

1. Monorepo con npm workspaces: `web/` (Angular), `api/` (NestJS), `contracts/` (Zod y lógica compartida), `db/` (migraciones y seed).
2. Una sola imagen: NestJS sirve el build de Angular y `/api/**`.
3. Spanner local con el emulador en Docker; la carga inicial sale de las definiciones (16 restricciones de la lista final de la fase 15, 139 novedades, 3 parámetros y el estado del proceso).
4. Login local con usuarios y roles de prueba; Entra ID (MSAL) queda listo detrás de `AUTH_MODE=entra`.
5. 9 fases y 40 tareas; cada tarea dice qué modelo la implementa (Haiku o Sonnet) y si Opus la revisa.
6. Primer hito usable: la pantalla de Restricciones editando y guardando contra el emulador (fin de la fase 4, tarea T4.5).
