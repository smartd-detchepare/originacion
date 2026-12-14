# 06 · Frontend Angular 22

## Mapa del prototipo (para leerlo por partes y no completo)

Archivo: `/Users/detch/Desktop/SmartD/mantenedor/index.html` (~2.200 líneas). Los números son aproximados: si el archivo cambió, buscar por el nombre de la función.

| Líneas | Contenido |
| --- | --- |
| 10–545 | CSS: tokens `:root` y alias semánticos (14–75), layout, tarjetas, sliders, tablas, modal, savebar, monitoreo, responsive |
| 547–693 | HTML: sidebar, sesión cerrada, topbar con switch maestro y presencia, KPI, savebar, modal, toast |
| 699–714 | `CONFIG` y usuarios de demo |
| 719–875 | Definiciones: `R_GROUPS`, `RESTRICCIONES`, `NOVEDADES`, `DICS`, `PARAMETROS`, `PROCESO`, `EXCEP`, `VIEWS` |
| 893–1001 | Formatos, `normRut`, `valueText`, `chipText`, bloqueo horario (`lockState`) |
| 1010–1054 | `Server` simulado: `seed`, `commit` todo o nada con versiones, presencia |
| 1061–1110 | Estado del cliente: `base`, `draft`, `remote`, `overwrite`, `isDirty`, `exRows`, `exMerge` |
| 1114–1240 | Render de ítems: `controlHTML` por tipo, `cardHTML`, `rowHTML`, info técnica |
| 1256–1376 | Barra de filtros, chips de reglas aplicadas, `renderView` |
| 1376–1495 | Excepciones por RUT |
| 1524–1622 | Tarjeta del proceso, `execInfo`, `renderChrome` (KPI, savebar, banners), `renderMaster` |
| 1651–1765 | Eventos de edición (`apply`) y popovers |
| 1771–1955 | Registro de actividad: datos de ejemplo, KPI, gráficos, listado paginado |
| 1969–2003 | Modal y toast |
| 2008–2124 | Guardar, conflictos, descartar, switch maestro |
| 2130–2197 | Sincronización, presencia, cerrar sesión |

## Arquitectura de la app

- `app.config.ts`: `provideZonelessChangeDetection()`, `provideRouter(routes, withComponentInputBinding())`, `provideHttpClient(withFetch(), withInterceptors([authInterceptor, errorInterceptor]))`, `provideAppInitializer(cargarConfigRuntime)`, `LOCALE_ID` `es-CL`.
- Todos los componentes son standalone, `OnPush`, con `inject()`, `input()`, `output()`, `model()` y control flow `@if/@for/@switch`.
- Rutas con lazy loading (`loadComponent`): `/restricciones` (inicio), `/novedades`, `/parametros`, `/excepciones` (con `canMatch` al feature flag), `/actividad`, `/variables` (Admin), `/login-dev`, `/sesion-cerrada`. Guard de autenticación en el shell.
- Menú lateral colapsable (componente `app-menu-lateral` en `core/shell/menu-lateral/`, con sus propios estilos; el shell solo guarda la grilla y le pasa los conteos de cambios por `input()`): el botón junto a «Originación» (ícono de 4 barras como el símbolo del logo BICE, componente `app-icono-menu`; al colapsar las barras se encogen en escalonado y aparece un chevron hacia la derecha, y al expandir pasa lo inverso, solo con CSS y sin animar al cargar ni con `prefers-reduced-motion`) alterna entre menú completo (256 px) y solo íconos (76 px, con tooltip a la derecha). El estado queda en `localStorage` (`originacion.menuColapsado`, por defecto expandido). Bajo 820 px el menú va arriba y siempre expandido.
- Rol Lector: ve todo con los controles deshabilitados. Los guards de Angular solo ocultan; quien protege es la API.

## Estado (`state/configuracion.store.ts`)

Replica el modelo del prototipo con signals:

```ts
@Injectable({ providedIn: 'root' })
export class ConfiguracionStore {
  private readonly base = signal<Record<string, ItemConfig>>({});     // último guardado conocido
  private readonly draft = signal<Record<string, DataItem>>({});      // lo que se edita
  private readonly remote = signal<Record<string, ItemServidor>>({}); // cambios de otros sobre ítems que edito
  private readonly overwrite = signal<Record<string, string>>({});    // conflictos resueltos "mantener el mío"

  readonly dirtyIds = computed(() => …);            // canon(draft) !== canon(base)
  readonly cambiosPorSeccion = computed(() => …);   // puntos del menú y savebar
  readonly kpis = computed(() => …);                // restricciones/novedades activas, ejecución de hoy, última modificación

  aplicar(id: string, data: DataItem): void;        // edición local
  descartar(): void;
  guardar(comentario?: string): Promise<ResultadoGuardar>; // 200 | conflictos | bloqueado
  resolverConflictos(elecciones: Record<string, 'mio' | 'suyo'>): Promise<…>;
  aplicarSync(items: ItemConfig[]): AvisoSync[];    // misma lógica que sync() del prototipo
}
```

- `SyncService`: cada `pollMs` (2.000 ms por defecto, pausa cuando la pestaña está oculta) llama `GET /configuracion/cambios?desde=` y pasa el resultado a `aplicarSync`; los ítems actualizados destellan.
- `PresenciaService`: `PUT /presencia` cada 20 s, `DELETE` en `pagehide`, `GET` para los avatares.
- Avisar antes de salir con cambios sin guardar (`beforeunload` y cierre de sesión).

## Componentes compartidos (`shared/ui`)

| Componente | Origen en el prototipo |
| --- | --- |
| `ui-switch` (tamaños sm, md, lg) | `.switch` |
| `ui-slider` y `ui-slider-doble` (relleno según `dir`, escala min/max) | `sliderHTML`, `paintSliders` |
| `ui-segmented` y `ui-si-no` | `.segctl`, `yesNoHTML` |
| `ui-select` | `.value-select` |
| `ui-info-pop` (ícono "i" con `dl` técnico) | `infoHTML` |
| `ui-kpi` | `.kpi` (solo en el Registro de actividad; los indicadores de la cabecera son `app-kpis-cabecera`: una franja dentro del header, con la página actual resaltada, ver T15.5) |
| `ui-banner` (off, lock, remote) | `#banner-*` |
| `ui-savebar` | `#savebar` |
| `ui-filtro` (búsqueda, categorías multi-select, estado) | `renderFilterBar` |
| `ui-tag`, `ui-avatar`, `ui-empty`, `ui-pager` | `.tag`, `.avatar`, `.empty`, `.pager` |
| `ui-col-chart`, `ui-hbars` con tooltip | gráficos del registro de actividad |
| `ModalService` (CDK Dialog) y `ToastService` | `modal()`, `toast()` |

Controles por tipo (`features/*/controles`): `control-window`, `control-slider`, `control-range`, `fila-novedad` (literal y rango), `control-fecha`, `control-horas`, `control-lockwin`. Cada uno recibe `definicion` y un `model()` con su `data`. Las restricciones `flag` (solo switch) no tienen control: la tarjeta muestra solo el switch.

### Ajustes de la fase 12

Detalle en `docs/plan/14-ajustes-de-filtros.md`.

- **Columnas que revisa** (fase 13): la tarjeta ya no tiene casillas. Un engranaje junto al switch abre el modal de columnas (`selector-columnas`), solo si la regla tiene 2 o más. En el popover «i», las columnas activas van en verde y las apagadas, atenuadas. Detalle en `docs/plan/15-limites-en-catalogo-y-columnas.md`.
- **Ventana de observación**: oculta con `MOSTRAR_VENTANA = false` en `control-window`. El código queda, sin borrarlo.
- **Variables** (fase 14): la pestaña «Variables» es una tabla de solo lectura con las columnas Código, Tablón, Tipo de dato, Anulable, Descripción y Fecha de carga. Tiene buscador (columna o descripción), filtro por tablón con su conteo y el total («388 columnas»; con filtros, «N de 388 columnas»). No tiene acciones de escritura. Detalle en `docs/plan/17-catalogo-desde-metadata.md`.
- **Límites de barras** (fase 13): la tarjeta ya no tiene «Editar límites». En el Catálogo de variables (solo Admin), la pestaña «Límites de barras» lista cada barra con su mínimo y máximo. El modal «Editar» tiene Mínimo y Máximo, y «Guardar» los guarda al instante con `guardarLimites`. Si la barra tiene cambios sin guardar en Restricciones, avisa y no guarda. Detalle en `docs/plan/15-limites-en-catalogo-y-columnas.md`.
- **Detener proceso** (shell, `detencion-opciones`): solo fecha, con `min` = hoy y `max` = hoy + 7. No hay opción «Indefinidamente».

## Estilos

- Tailwind CSS v4 (`web/.postcssrc.json`, entrada `web/src/styles/tailwind.css`, solo `theme` y `utilities`, sin preflight). `styles/tema.css` guarda los 53 tokens del prototipo como `@theme`: fuente única de valores; genera `bg-primary-90`, `text-muted`, `rounded-card`, `shadow-card`…, y las variables (`var(--accent)`) siguen disponibles en los `.scss`.
- `web/src/styles/_*.scss` (capas `base` y `components`, cargadas desde `styles.scss`): base y clases compartidas por más de un componente (`.card`, `.btn`, `.pill-btn`, `.text-input`, `.tabla`, `.tono-*`, `.value-row`, `.avatar`, `.auth-*`…).
- Dónde va cada cosa: 1) estilo de una sola regla o de layout puntual (margen, `flex`, `block` del host con `host: { class: '…' }`) → utilidad de Tailwind en la plantilla; 2) el mismo bloque en dos o más componentes → clase global en `styles/`, nunca copiado; 3) lo que solo existe en un componente (estados, pseudoelementos, animaciones) → su `.scss`.
- El CSS de componente está encapsulado: no ve `@theme` ni las utilidades; no usar `@apply` allí (si hace falta, `@reference`). El CSS de componente no tiene capa y le gana a `components` y `utilities`: no redefinir en un `.scss` lo que ya da una clase global, sino ajustarlo con una utilidad o crear una variante global.
- Las clases propias no pueden llamarse como una utilidad (`fixed`, `grid`, `table`…). Tailwind solo lee `.html` y `.ts` (no `.scss`); `hidden`, `static` y `visible` están excluidas en `tailwind.css` porque coinciden con palabras del código (usar el atributo `hidden`).
- Fuente Poppins con `@fontsource/poppins` (400, 500, 600, 700, 800). Logo: solo `Logo-banco-BICE.svg` (no usar el de BICE Vida).
- Mantener los atributos de accesibilidad del prototipo (`role`, `aria-*`, foco visible) y el corte responsive a una columna.

## Autenticación en el frontend

- `AuthService` abstracto con dos implementaciones elegidas por `config.json`:
  - `DevAuthService` (`authMode: 'local'`): pantalla `/login-dev` para elegir usuario de demo; pide `POST /api/v1/dev/token` y guarda el token en memoria y `sessionStorage`.
  - `MsalAuthService` (`authMode: 'entra'`): `@azure/msal-angular` con `MsalGuard`, `MsalInterceptor` para `/api/`, redirect.
- `errorInterceptor`: 401 → login; 403 → toast "sin permiso"; 409/423 los maneja el store (no el interceptor).
