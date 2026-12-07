# 01 · Alcance y funcionalidades

El prototipo `mantenedor/index.html` es la especificación funcional. Esta tabla lista todo lo que hace y en qué tarea se construye. Si algo del prototipo no está aquí, no se pierde: se agrega a [12-decisiones-y-pendientes](12-decisiones-y-pendientes.md).

## Pantallas

| Pantalla (ruta) | Qué hace en el prototipo | Datos | Rol que edita | Tarea |
| --- | --- | --- | --- | --- |
| Restricciones (`/restricciones`) | 16 reglas en 4 grupos (Renta 1, CMF 5, CMF semanal 5, Interno BICE 5), lista final de la fase 15 ([doc 18](18-restricciones-finales.md)). Los grupos Políticas y Perfil quedan vacíos y no se muestran. Tarjeta por regla con switch on/off; las de solo switch no tienen barra ni engranaje, y las 5 CMF mensuales y la renta tienen barra. Ninguna marcada "por confirmar" en la lista final. Barra de filtros: búsqueda, categorías, estado. Botón "Ver reglas aplicadas" con chips | `filtro` etapa RESTRICCION | Editor | T4.1 |
| Novedades (`/novedades`) | 125 variables en 5 diccionarios (BANCO 8, CMF 13, ESTRATEGIA 93, COMERCIAL 7, RENTA 4). Tabla con switch; 5 de tipo *rango* (Δ monto y meses) y 120 *literal*. Etiquetas "No existe" e "Inactiva en 1.0" | `filtro` etapa NOVEDAD | Editor | T4.2 |
| Parámetros (`/parametros`) | "Proceso full hasta" (fecha), "Horario bloqueado para iniciar" (rango de horas), "Bloqueo de edición del mantenedor" (ventana que puede cruzar medianoche) y tarjeta de detención del proceso | `parametro_proceso` | Editor | T4.3 |
| Excepciones por RUT (`/excepciones`) | Lista de RUT "siempre" o "nunca" a Experian con motivo y vigencia; agregar varios RUT; validación módulo 11. **Oculta en el prototipo** (`CONFIG.showExcepciones = false`) | `excepcion_rut` | Editor | T4.8 |
| Registro de actividad (`/actividad`) | Período 7/30/90 días o rango propio; 4 KPI con variación; gráficos de cambios por día, cambios por analista y por sección (el gráfico de resultado de las ejecuciones diarias se quitó el 18-11-2026); listado con búsqueda, filtros y paginación de 15 | `auditoria`, `ejecucion_proceso`, `sesion_log` | Todos (lectura) | T5.1–T5.3 |
| Catálogo de variables (`/variables`) | Solo lectura, desde `METADATA_TABLONES_ORIGINACION`; Admin. Sin crear, editar ni eliminar (doc 17) | `METADATA_TABLONES_ORIGINACION` | Admin | Fase 14 (T14.3) |
| Sesión cerrada | Pantalla tras cerrar sesión con botón "Volver a ingresar" | — | — | T3.4 |

## Comportamientos transversales

| Comportamiento | Detalle del prototipo | Tarea |
| --- | --- | --- |
| Borrador y cambios sin guardar | Cada ítem tiene `base` (lo guardado) y `draft` (lo editado). Ítem modificado se marca; punto con contador en el menú; barra inferior "N cambios sin guardar" con detalle por pantalla | T3.5, T4.5 |
| Guardar todo o nada | Modal con lista "antes → después" y comentario opcional para auditoría. Si una versión no coincide no se guarda nada | T2.5, T4.5 |
| Conflictos | Modal por campo: "Mantener el mío" o "Usar el de X". Si se mantiene el propio, la auditoría registra a quién sobrescribió | T2.5, T4.5 |
| Cambios de otros analistas | Sondeo cada 2 s: si otro guarda un ítem que no estoy editando, se actualiza y destella; si lo estoy editando, aviso en el ítem y banner | T2.6, T3.5 |
| Presencia | Avatares de quién más está conectado (vence a los 75 s) | T2.7, T4.7 |
| Bloqueo horario de edición | Entre las horas de `p_bloqueo` (por defecto 23:00 a 04:00) no se puede guardar: banner, switch y botón deshabilitados. La API responde 423 | T2.5, T4.6 |
| Estado del proceso (risk-start) | Switch maestro arriba a la derecha. Detener hasta una fecha o indefinidamente, con modal. Banner rojo cuando está detenido | T4.4 |
| KPI de la cabecera | Restricciones activas (de 16), Novedades activas (de 125, "N con umbral"), Ejecución de hoy (diaria clientes, mensual todos el viernes entre el 18 y el 24, FULL si `p_full` vigente, sin ejecución fin de semana, detenida) y Última modificación | T4.1 |
| Info técnica del campo | Ícono "i" con códigos en base de datos, aplica a, motivo, tipo de control y "v7 · Ana Rojas · 10-11 09:40" | T3.6 |
| Cerrar sesión | Advierte si hay cambios sin guardar | T3.4 |
| Notificaciones en Teams | No está en el prototipo (solo el texto del modal de detención). Ver documento: tarjeta por guardado con autor | T6.1, T6.2 |

## Fuera de alcance

- Monitoreo del volumen de las tablas que van a BigQuery: etapa futura con Looker Studio. Los enlaces "Auditoría en Looker" y "Dashboard de monitoreo" del menú del prototipo **no se construyen**; el Registro de actividad los reemplaza.
- El proceso que aplica los filtros (Data Factory o pipeline GCP): lo ajusta el equipo Data según el contrato de datos.
- Despliegue a GCP (Cloud Run, Load Balancer, WIF): este plan deja el repositorio listo para desplegar (Dockerfile y verificación local; git sin remoto), pero la fase de despliegue depende de los accesos.

## Marca

El usuario pidió **no usar el logo de BICE Vida**. El prototipo todavía lo muestra en el menú; la aplicación usa solo `Logo-banco-BICE.svg`. Los colores del prototipo (tokens `--color-*`) se mantienen.
