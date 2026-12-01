# Límites en el catálogo y modal de columnas (fase 13)

Pedido del 01-12-2026, sobre lo entregado en la [fase 12](14-ajustes-de-filtros.md). Decisión del usuario: los límites de las barras se editan en una pestaña «Límites de barras» del Catálogo de variables (las barras de Restricciones no son fichas del catálogo).

## Diseño

1. **Mejoras pendientes de la fase 12** (sugeridas por Opus).
   - La API valida solo los límites que vienen en la data (`min`/`max`, `montoMin`/`montoMax`). Si no vienen, rigen los de la definición sin revisarlos de nuevo.
   - `DataWindow` y `DataSlider` (y sus tipos) se exportan desde contracts. La web deja de convertirlos a mano.
   - La tarjeta de regla deja de inyectar `AuthService` (ver punto 3).
   - El e2e conserva su copia de `sumarDias`: el paquete e2e no depende de contracts y agregar la dependencia solo por esto no vale la pena (decidido al cerrar la fase).
2. **Columnas en un modal.**
   - Las reglas de ventana con 2 o más columnas muestran un botón con ícono de engranaje («Configurar columnas de …») a la izquierda del switch de la tarjeta.
   - El botón abre un modal con una casilla por columna, que parte de `columnasActivas`. La última casilla marcada no se desmarca. «Aplicar» deja el cambio en el borrador de la tarjeta, igual que hoy, y se guarda con «Guardar cambios». «Cancelar» no cambia nada.
   - Las casillas salen del cuerpo de la tarjeta. Con el switch de la regla apagado o la pantalla en solo lectura, el botón queda deshabilitado.
   - En el popover «i», en «Campos en base de datos», cada columna activa va con fondo verde de éxito y cada columna apagada va atenuada (más transparente). Se usa la data en edición, así que el popover refleja también lo no guardado. Las reglas que no son de ventana muestran sus códigos como hoy.
3. **Límites en el Catálogo de variables.**
   - La pantalla del catálogo (solo Admin) suma dos pestañas: «Variables» (lo de hoy) y «Límites de barras».
   - «Límites de barras» tiene una fila por barra de Restricciones: las `slider` y el «Monto tolerado» de las ventanas con monto. Cada fila muestra grupo, regla, barra, mínimo, máximo y valor actual, más un botón «Editar».
   - «Editar» abre un modal solo con Mínimo y Máximo, validados con `validarLimites`. Al confirmar se guarda al instante con `POST /configuracion/cambios`: un solo ítem con su versión, la data guardada, los límites nuevos y el valor ajustado con `acotar`.
   - Se reutilizan la validación, el 403 `SIN_PERMISO`, el 409, la auditoría y Teams. La publicación no cambia, porque los límites no son negocio. Un 409 recarga la lista y avisa.
   - Las tarjetas de Restricciones ya no muestran «Editar límites». Las barras siguen usando los límites guardados.

## Tareas

| Tarea | Qué | Modelo | Gate |
| --- | --- | --- | --- |
| T13.1 | Mejoras pendientes de la fase 12 | Haiku | |
| T13.2 | Modal de columnas y popover con columnas activas | Sonnet | sí |
| T13.3 | Pestaña «Límites de barras» en el catálogo; quitar el editor de las tarjetas | Sonnet | sí |
| T13.4 | Documentación (04, 05, 06) y e2e | Haiku | |

Cierre de fase: revisión de Opus de `git diff main...fase-13-limites-columnas`, merge local y tag `fase-13`.

## Criterios de aceptación

- En `r_cast_dir_cmf`, el engranaje abre el modal. Al desmarcar una columna, aplicar y guardar, se publica sin esa condición. El popover muestra esa columna atenuada y las demás en verde.
- La tarjeta ya no tiene casillas ni «Editar límites».
- En el catálogo, Admin sube el máximo de «Renta mínima prospecto» desde «Límites de barras» y Restricciones muestra la barra con el nuevo tope. Un Editor no entra al catálogo, y la API le responde 403 si intenta cambiar límites.
