import type { INestApplication } from '@nestjs/common';
import helmet, { type HelmetOptions } from 'helmet';

/** Host de Microsoft Entra ID al que MSAL llama con `fetch` (descubrimiento OIDC y endpoint de tokens). */
const HOST_ENTRA = 'https://login.microsoftonline.com';

export interface OpcionesSeguridad {
  /** `NODE_ENV=production`: activa HSTS y `upgrade-insecure-requests` (en `http://localhost` romperían el desarrollo). */
  produccion: boolean;
  /** `AUTH_MODE=entra`: la SPA habla con Entra por MSAL, así que `connect-src` suma ese host. */
  entra: boolean;
}

/**
 * Opciones de `helmet` para la imagen única (API + build de Angular, mismo dominio, sin CORS).
 *
 * CSP, directiva por directiva (todo lo que la app carga sale de este mismo origen: el build trae el JS,
 * el CSS y las fuentes Poppins propias vía `@fontsource`; no hay Google Fonts, CDN, imágenes `data:` ni Graph):
 * - `default-src 'self'`: base cerrada; lo no listado abajo cae aquí.
 * - `script-src 'self'`: solo los bundles propios. Sin `unsafe-inline` ni `unsafe-eval`: el build de Angular
 *   desactiva el CSS crítico inline (`inlineCritical: false` en `web/angular.json`), que era lo único que
 *   emitía un `<script>` en línea.
 * - `style-src 'self' 'unsafe-inline'`: `unsafe-inline` es imprescindible. Angular inyecta en tiempo de ejecución
 *   un `<style>` por componente (estilos encapsulados) y CDK/overlays fijan `style=""` en elementos; sin nonce
 *   por petición (el `index.html` es estático) no hay forma de permitirlos de otra manera.
 * - `font-src 'self'`, `img-src 'self'`: fuentes y logo propios.
 * - `connect-src 'self'` (+ Entra en modo `entra`): la API es del mismo origen y MSAL consulta Entra con `fetch`.
 *   El inicio de sesión es una navegación (redirect), que `connect-src` no controla.
 * - `frame-src 'none'` y `frame-ancestors 'none'` (con `X-Frame-Options: DENY`): ni la app embebe iframes ni otro
 *   sitio puede embeberla. MSAL 5 puede renovar el token en un iframe oculto que vuelve a cargar la app dentro del
 *   iframe: `frame-ancestors` (y X-Frame-Options) bloquean ese regreso al origen, y la renovación cae a su plan B
 *   ya implementado (`MsalAuthService.obtenerToken` → 401 → redirect al login).
 * - `form-action 'self'`, `base-uri 'self'`, `object-src 'none'`: mínimos.
 */
export function opcionesHelmet({ produccion, entra }: OpcionesSeguridad): HelmetOptions {
  return {
    contentSecurityPolicy: {
      useDefaults: false, // el conjunto por defecto de helmet trae `script-src-attr` e `img-src data:` que no se necesitan
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'"],
        connectSrc: entra ? ["'self'", HOST_ENTRA] : ["'self'"],
        frameSrc: ["'none'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        ...(produccion ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    // Solo HTTPS real: en desarrollo (http://localhost) un HSTS quedaría pegado en el navegador.
    strictTransportSecurity: produccion ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    // Mismo dominio: sin CORS, y el aislamiento entre orígenes de helmet (COOP/CORP same-origin) no estorba.
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'no-referrer' },
    xFrameOptions: { action: 'deny' },
    // `hidePoweredBy` viene activo por defecto: quita `X-Powered-By`.
  };
}

/** Registra `helmet` como primer middleware: sus cabeceras llegan a la API, a los estáticos y al fallback SPA. */
export function configurarSeguridad(app: INestApplication, opciones: OpcionesSeguridad): void {
  app.use(helmet(opcionesHelmet(opciones)));
}
