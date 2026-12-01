# 07 · Backend NestJS 12

## Arranque (`main.ts`)

```ts
const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({ json: true, colors: false }), // Cloud Logging
});
app.setGlobalPrefix('api/v1', { exclude: ['config.json'] });
app.useGlobalPipes(new ZodValidationPipe());
app.useGlobalFilters(new ErrorFilter());
app.enableShutdownHooks();                 // cierra el cliente de Spanner al apagar
await app.listen(process.env.PORT ?? 3000);
```

- `servirWeb` (`api/src/web-estatica.ts`, con `useStaticAssets` de Express y fallback SPA a `index.html`) sirve el build de Angular desde `api/dist/public` en producción; excluye `/api/*` y `/config.json`, y responde 404 a archivos con extensión que no existen. No usa `@nestjs/serve-static` (no está en el repo y no se suman dependencias). En local Angular corre con `ng serve` y proxy.
- Encabezados de seguridad (T8.4, `api/src/seguridad.ts`): `configurarApp(app, { produccion, entra })` registra `helmet` como primer middleware (antes del prefijo, de los estáticos y del fallback SPA), así que cubre `/`, las rutas de Angular, los archivos del build y `/api/v1/*`. Sin CORS (mismo dominio). `X-Powered-By` eliminado. Todo está probado en `api/src/seguridad.spec.ts`.
  - CSP: `default-src 'self'`; `script-src 'self'` (sin `unsafe-inline` ni `unsafe-eval`); `style-src 'self' 'unsafe-inline'`; `font-src 'self'`; `img-src 'self'`; `connect-src 'self'` (más `https://login.microsoftonline.com` solo con `AUTH_MODE=entra`); `frame-src 'none'`; `frame-ancestors 'none'`; `form-action 'self'`; `base-uri 'self'`; `object-src 'none'`; `upgrade-insecure-requests` solo en producción.
  - `unsafe-inline` solo en `style-src`: Angular inyecta un `<style>` por componente en ejecución y CDK fija atributos `style`; el `index.html` es estático, así que no hay nonce por petición. Para no necesitar `unsafe-inline` en scripts, `web/angular.json` desactiva el CSS crítico inline (`optimization.styles.inlineCritical: false`), que era lo único que metía un `<script>` en línea en el `index.html`. Las fuentes (Poppins vía `@fontsource`) y el logo salen del propio build: no hay Google Fonts, CDN, imágenes `data:` ni Microsoft Graph.
  - Otras cabeceras: `Strict-Transport-Security: max-age=31536000; includeSubDomains` solo con `NODE_ENV=production` (en `http://localhost` quedaría pegado en el navegador); `X-Frame-Options: DENY`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`; `Cross-Origin-Opener-Policy` y `Cross-Origin-Resource-Policy: same-origin`.
  - Desarrollo: con `ng serve` el HTML lo sirve Angular, no la API, así que la CSP solo afecta a las respuestas de la API (que son JSON); no rompe el proxy.
  - Consecuencia de `frame-ancestors 'none'`: la renovación silenciosa de MSAL por iframe oculto (vuelve a cargar la app dentro del iframe) queda bloqueada. `MsalAuthService.obtenerToken` ya trata el fallo como sesión vencida (401 → redirect al login). Si se quisiera la renovación silenciosa, habría que pasar `frame-ancestors` y `frame-src` a `'self'` más `https://login.microsoftonline.com`.
- Logs (revisados en T8.4): solo `ErrorFilter` (nombre del error, método, ruta sin query y `requestId`, solo en 5xx) y los notificadores (`loteId` y código HTTP o nombre del error). Nunca se registran cuerpos, cabeceras (`Authorization`), RUT, tokens ni la URL del webhook; lo prueban `common/error.filter.spec.ts` y los specs de los notificadores. No hay `console.*` en `api/src` ni en `web/src`.
- `npm audit` (T8.4): sin vulnerabilidades altas ni críticas. Se aplicó `npm audit fix --omit=dev` (solo cambia el lock, sin `--force` ni versiones mayores: `@google-cloud/spanner` 9.1.0→9.1.1 dentro de `~9.1.0`, `gaxios` 7.3.1, `gcp-metadata` 8.1.2) y eliminó las 5 moderadas de producción (glob, minimatch, rimraf, gaxios, gcp-metadata). En producción quedan 2 bajas: `@babel/core` (lectura de archivo vía `sourceMappingURL`) que trae `@google-cloud/spanner` ≥ 8.1; el arreglo exigiría bajar spanner a 8.0 (cambio mayor respecto de CLAUDE.md), así que se documenta y no se hace. En desarrollo quedan además 9 moderadas (`minimatch` dentro de eslint/typescript-eslint), sin impacto en la imagen. Revisar tras cada actualización de `@google-cloud/spanner`.
- Pendiente anotado: evaluar `CacheLookupPolicy` en `MsalAuthService.obtenerToken` (no se tocó).

## Módulos

| Módulo | Responsabilidad |
| --- | --- |
| `ConfigModule` | Lee y valida variables de entorno con un esquema Zod; falla al arrancar si falta algo |
| `SpannerModule` (global) | Provee `Spanner` y `Database`; `runInTransaction(fn)` con reintentos; en local respeta `SPANNER_EMULATOR_HOST` |
| `AuthModule` | `JwtAuthGuard` global (jose), `RolesGuard`, `@Roles()`, `@Public()`, `@Usuario()`; `GET /me`; `POST /dev/token` solo en modo local |
| `ConfiguracionModule` | `GET /configuracion`, `GET /configuracion/cambios`, `POST /configuracion/cambios`; validación de `data` contra `definicion` |
| `ExcepcionesModule` | Lista y cambios por RUT |
| `PublicacionModule` | Publica en el schema del proceso dentro de la transacción del guardado: `PublicacionRepository` (único SQL del schema, con parámetros), `PublicacionService.leerPrevia` (lee metadata y lo publicado antes del primer DML) y `PublicacionService.publicar` (traduce con `construirPropuesta`, compara y escribe) y `comparacion.ts` (funciones puras: `compararReglas`, `compararPorClave`, `compararControl`, `planificarPublicacion`). El schema llega con el token `PUBLICACION_SCHEMA` |
| `PublicacionConsultaModule` | `GET /publicacion/sin-traduccion` (`PublicacionController`, `SinTraduccionService`). Va aparte de `PublicacionModule` porque `ConfiguracionModule` ya lo importa: si fuera el mismo, habría un ciclo de módulos |
| `VariablesModule` | Catálogo de variables, solo lectura (fase 14): `GET /variables` lee `METADATA_TABLONES_ORIGINACION` del schema `PUBLICACION_SCHEMA`. Solo Admin (`@Roles('Admin')` en el controller). Sin escrituras ni bloqueo horario |
| `AuditoriaModule` | `AuditoriaService.registrar(tx, lote, cambios)`: escribe `lote_cambio`, `auditoria` y sube `config_estado` en la transacción recibida |
| `ActividadModule` | Une `auditoria`, `ejecucion_proceso` y `sesion_log` en eventos. Los eventos antiguos del catálogo (`entidad = variable`) toman su nombre de `antes`/`despues` o del id; resumen con KPI y series agrupadas por día en `America/Santiago` |
| `PresenciaModule` | Latidos y conectados |
| `NotificacionesModule` | `Notificador` (interfaz) con `TeamsWebhookNotificador` y `OutboxLocalNotificador` |
| `HealthModule` | `GET /health` con `SELECT 1` a Spanner |

Capas por módulo: `controller` (HTTP y roles) → `service` (reglas) → `repository` (SQL con parámetros). Solo los repositories escriben SQL.

## Guardado de un lote (núcleo del sistema)

```ts
async guardar(usuario: Usuario, req: GuardarCambios): Promise<ResultadoGuardar> {
  const resultado = await this.spanner.runInTransaction(async (tx) => {
    const bloqueo = lockState(await this.repo.leerBloqueo(tx), new Date(), TZ);
    if (bloqueo.locked) throw new EdicionBloqueadaError(bloqueo);

    const actuales = await this.repo.leerItems(tx, req.cambios.map(c => c.id));
    const conflictos = req.cambios.filter(c => actuales[c.id].version !== c.version);
    if (conflictos.length) throw new ConflictoError(conflictos.map(c => actuales[c.id]));

    req.cambios.forEach(c => validarContraDefinicion(actuales[c.id], c.data)); // 400 si no cumple
    await this.repo.actualizarItems(tx, req.cambios, usuario);
    const lote = await this.auditoria.registrar(tx, usuario, req, actuales);
    await tx.commit();
    return lote;
  });
  void this.notificador.notificarLote(resultado.loteId); // después del commit, sin esperar
  return this.armarRespuesta(resultado);
}
```

- La acción de auditoría se deduce: `activar`/`desactivar` si solo cambió `on`; `detener`/`reactivar` para `proceso`; `editar` en el resto.
- `sobrescribe` del request se guarda en `auditoria.sobrescribio`.
- Publicación en la misma transacción: después de `auditoria.registrar`, al final de la transacción, `PublicacionService.publicar` aplica el lote en memoria sobre la lectura previa y escribe el schema publicado. Si falla, la transacción no se confirma y la API responde 500.
- **Leer todo antes de escribir.** Spanner no deja leer en la misma transacción una tabla con un DML `PENDING_COMMIT_TIMESTAMP`. Por eso la lectura previa (configuración completa, metadata y lo publicado; las excepciones solo al guardar excepciones) se hace una vez, antes del primer DML. La función de la transacción no tiene efectos fuera de ella, porque Spanner puede reintentarla.
- Comparación solo por columnas de negocio (nunca `fecha_*` ni `usuario_*`).
- `Tx.ejecutarLote(...)` (batchUpdate) escribe en un solo lote. Lo usa `PublicacionRepository.aplicar` para todas las escrituras del schema publicado (un guardado de excepciones puede ser cientos de filas).
- `SpannerService.leerEnSnapshot(fn)` hace lecturas de solo lectura en un snapshot (lo usa `GET /publicacion/sin-traduccion`).
- Variables nuevas: `PUBLICACION_SCHEMA` (identificador SQL, regex `^[A-Za-z_][A-Za-z0-9_]{0,127}$`; si es inválido la API no arranca) y `PUBLICACION_HABILITADA` (por defecto `true`; `false` = no se publica nada).

## Autenticación

- Modo `entra`: `jwtVerify(token, createRemoteJWKSet(new URL('https://login.microsoftonline.com/{tenant}/discovery/v2.0/keys')), { issuer, audience })`. Rol desde el claim `roles` (App Roles `Mantenedor.Admin`, `Mantenedor.Editor`, `Mantenedor.Lector`). Nombre desde `name`, correo desde `preferred_username`.
- Modo `local`: la API firma tokens HS256 con `DEV_JWT_SECRET` para los usuarios de demo y los verifica con la misma clave. `POST /dev/token` no existe si `NODE_ENV=production` o `AUTH_MODE` no es `local`.
- Pendiente del kickoff: allí se mencionó "IAM de GCP" para el acceso. El guard queda detrás de una interfaz para cambiar el proveedor sin tocar los controllers (ver doc 12).

## Bloqueo horario

`lockState` de `contracts` con la hora de `America/Santiago`. Toda escritura (configuración, proceso, excepciones; no el catálogo de variables) responde **423** dentro del horario de `p_bloqueo`. El cambio del propio `p_bloqueo` también queda bloqueado dentro del horario.

## Notificaciones en Teams

- Una tarjeta (Adaptive Card) por lote: quién (nombre, correo, rol), qué cambió (antes → después con `valueText`), comentario, fecha y hora de Chile, enlace a la pantalla. RUT enmascarado (`12.***.***-5`).
- `TEAMS_WEBHOOK_URL` vacío → `OutboxLocalNotificador` escribe la tarjeta en `api/tmp/teams-outbox.jsonl` (para revisar en local).
- 3 reintentos con espera exponencial; si fallan, log de error con `loteId`. Al aceptar, se marca `lote_cambio.notificado_en`.
- Nunca bloquea ni revierte un guardado.
- Detalles de T6.1 (`api/src/notificaciones/`): `Notificador.notificarLote(loteId)` sirve para cambios, proceso y excepciones (todos quedan en `lote_cambio`/`auditoria`). Son 3 intentos de envío en total (esperas de 1 s y 2 s) y el log de error lleva solo `loteId` y el código HTTP, nunca la URL del webhook ni datos del lote. El outbox local no marca `notificado_en` (nada llegó a Teams). El enlace usa `WEB_URL_BASE` (vacía = `http://localhost:4200`; obligatoria en producción con webhook). Todo RUT, también el escrito en el comentario, sale enmascarado, y el markdown del comentario se escapa.

## Registro de actividad

- `GET /actividad` arma eventos desde: `auditoria` (tipo `cambio`, `conflicto` si `sobrescribio`, `proceso` si la sección es proceso), `ejecucion_proceso` (tipo `ejecucion`, usuario "Sistema") y `sesion_log` (tipo `sesion`). Paginación con `LIMIT/OFFSET` (volumen bajo: 3 a 5 analistas).
- `GET /actividad/resumen` devuelve: cambios en el período y variación contra el período anterior, ejecuciones correctas/con error/no ejecutadas, analistas que modificaron, conflictos resueltos; series de cambios por día, resultado por día, cambios por analista y por sección.
