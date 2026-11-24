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
- Encabezados de seguridad: `helmet` con CSP compatible con Angular y MSAL; sin CORS (mismo dominio).

## Módulos

| Módulo | Responsabilidad |
| --- | --- |
| `ConfigModule` | Lee y valida variables de entorno con un esquema Zod; falla al arrancar si falta algo |
| `SpannerModule` (global) | Provee `Spanner` y `Database`; `runInTransaction(fn)` con reintentos; en local respeta `SPANNER_EMULATOR_HOST` |
| `AuthModule` | `JwtAuthGuard` global (jose), `RolesGuard`, `@Roles()`, `@Public()`, `@Usuario()`; `GET /me`; `POST /dev/token` solo en modo local |
| `ConfiguracionModule` | `GET /configuracion`, `GET /configuracion/cambios`, `POST /configuracion/cambios`; validación de `data` contra `definicion` |
| `ExcepcionesModule` | Lista y cambios por RUT |
| `VariablesModule` | Catálogo de variables (T7.1): solo Admin (`@Roles('Admin')` en el controller), versión por ficha, ficha + lote + auditoría en una transacción; sin bloqueo horario ni Teams |
| `AuditoriaModule` | `AuditoriaService.registrar(tx, lote, cambios)`: escribe `lote_cambio`, `auditoria` y sube `config_estado` en la transacción recibida |
| `ActividadModule` | Une `auditoria`, `ejecucion_proceso` y `sesion_log` en eventos; resumen con KPI y series agrupadas por día en `America/Santiago` |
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
