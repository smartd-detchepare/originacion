# Ajustes de filtros pedidos por el usuario (fase 12)

Pedido del 01-12-2026: cuatro cambios en la detención del proceso y en las tarjetas de Restricciones. Decisiones del usuario: los límites son los extremos de la barra (no un filtro entre dos valores), aplican a todas las barras de Restricciones (incluido «Monto tolerado» de las ventanas) y solo los cambia Admin; el selector de columnas va en las restricciones de tipo ventana.

## Diseño

1. **Detención de máximo 7 días.**
   - Se quita «Indefinidamente» del modal «Detener proceso». La fecha «Detener hasta» va de hoy a hoy + 7 días (`DIAS_MAX_DETENCION = 7` en contracts, fechas en `America/Santiago`).
   - La API rechaza (400) una detención sin fecha o con fecha posterior a hoy + 7. El proceso vuelve solo al pasar la fecha (ya funciona así: una detención vencida no cuenta).
   - Una detención indefinida que ya esté guardada se sigue mostrando como hoy; solo no se pueden crear nuevas.
   - Textos: el aviso del switch maestro y los comentarios dejan de mencionar «indefinidamente».
2. **Selector de columnas en las restricciones de tipo ventana.**
   - La data `window` suma `columnas?: string[]`: las columnas activas, un subconjunto de `codigos` sin repetidos y con al menos una.
   - Sin `columnas` (todo lo guardado hasta hoy) se usan las que cubre la ventana actual (`buckets` y `meses`, como hoy). Así nada cambia hasta que alguien toque el selector. Una función pura de contracts, `columnasActivas(item)`, es la única fuente para la web, la API y la traducción.
   - La traducción (`construirPropuesta`) usa `columnasActivas`: una condición por columna activa.
   - La tarjeta muestra una casilla por columna (solo si la regla tiene 2 o más) dentro del cuerpo de la tarjeta, con el código de la columna. El primer clic parte de las columnas activas actuales.
   - Textos (actividad, «Reglas aplicadas», avisos): «3 de 7 columnas» en vez de «Últimos 12 meses» cuando la data trae `columnas`.
3. **Ventana de observación oculta.** El selector y el texto «Ventana de observación» no se muestran (constante `MOSTRAR_VENTANA = false` en el control, sin borrar el código). La data sigue guardando `meses` como está; ya no define nada cuando hay `columnas`.
4. **Límites de las barras editables por Admin.**
   - Barras `slider` de Restricciones: la data suma `min?` y `max?`. Ventanas con monto: `montoMin?` y `montoMax?`. Sin ellos se usan los de la definición (o 0 y 2.000.000 para el monto, como hoy).
   - Los límites viajan en el mismo guardado (barra de cambios, versión, conflicto, auditoría y Teams). La traducción no los usa.
   - Validación en la API: `min < max`, ambos múltiplos del paso, `min ≥ 0` y el valor dentro de los límites. Si los límites cambian respecto de lo guardado y el usuario no es Admin, responde 403 `SIN_PERMISO` y no guarda nada.
   - En la web, solo Admin ve «Editar límites» en la tarjeta: dos campos (Mínimo y Máximo). Si el valor queda fuera, se ajusta al límite más cercano.

## Tareas

| Tarea | Qué | Modelo | Gate |
| --- | --- | --- | --- |
| T12.1 | Detención de máximo 7 días (contracts, API, modal y textos) | Haiku | |
| T12.2 | Selector de columnas y ventana oculta | Sonnet | sí |
| T12.3 | Límites de barras editables por Admin | Sonnet | sí |
| T12.4 | Documentación (04, 05, 06) y e2e de los tres cambios | Haiku | |

Cierre de fase: revisión de Opus de `git diff main...fase-12-ajustes-filtros`, merge local y tag `fase-12`.

## Criterios de aceptación

- No se puede guardar una detención sin fecha ni a más de 7 días; al pasar la fecha el proceso figura activo.
- Desmarcar una columna y guardar publica la regla sin esa condición (versión nueva). Sin tocar el selector, lo publicado no cambia.
- La tarjeta ya no muestra la ventana de observación.
- Admin cambia el máximo de «Renta mínima» y la barra llega al nuevo tope; Editor no ve el control y la API le responde 403 si lo intenta.
