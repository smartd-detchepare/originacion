# 09 · Calidad, pruebas y revisión

## Definición de terminado (cada tarea)

- [ ] Cumple todos los criterios de aceptación de la tarea en [10-tareas](10-tareas.md).
- [ ] `npm run lint` y `npm test` pasan sin errores ni advertencias nuevas.
- [ ] Si toca la API o la base: `npm run test:int` pasa contra el emulador.
- [ ] Si toca una pantalla: se probó en el navegador contra el emulador y se compara con el prototipo (mismo texto, mismo comportamiento).
- [ ] TypeScript `strict` sin `any` nuevos; sin `console.log`; sin secretos; sin RUT en logs.
- [ ] Si correspondía revisión de Opus: veredicto **APROBADO** registrado en `estado.md`.
- [ ] Commit con Conventional Commits y el ID de la tarea.

## Pruebas

| Tipo | Dónde | Qué cubre como mínimo |
| --- | --- | --- |
| Unitarias de `contracts` | Vitest | `normRut` (válidos, K, ceros, formatos con puntos y guiones), `lockState` (cruza medianoche, misma hora, bordes), `execInfo` (fin de semana, mensual viernes 18–24, FULL, detenida), `valueText` por tipo |
| Unitarias de api | Vitest + `@nestjs/testing` | Validación contra definición; deducción de acción de auditoría; armado de la tarjeta de Teams |
| Integración de api | Vitest contra el emulador (base temporal por suite) | Guardado OK con auditoría y `config_estado`; 409 sin escrituras parciales; 423 en horario bloqueado; 403 para Lector; sync por `configVersion`; resumen de actividad |
| Unitarias de web | Vitest (`ng test`) | `ConfiguracionStore`: dirty, descartar, aplicar sync con y sin edición local, resolver conflictos; controles por tipo |
| End-to-end | Playwright | Editar y guardar una restricción; conflicto con dos contextos de navegador; bloqueo 423; detener y reactivar el proceso; filtros y paginación del registro de actividad |

### Accesibilidad (axe en Playwright)

`e2e/tests/accesibilidad.spec.ts` audita con `@axe-core/playwright` (etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) las 7 pantallas (Restricciones, Novedades, Parámetros del proceso, Registro de actividad, Catálogo de variables y Usuarios como Admin, e ingreso de desarrollo en sus dos pasos), la pestaña «Límites de barras» del catálogo y los modales «Guardar cambios», el de límites de una barra y «Nuevo usuario». Falla ante violaciones `serious` o `critical` e indica regla, impacto, selectores y los colores medidos; las `moderate` y `minor` se imprimen y se adjuntan al informe sin fallar.

```bash
npm run e2e                      # corre todo, incluida accesibilidad
npm run e2e -- accesibilidad     # solo la accesibilidad (más rápido)
E2E_SKIP_BUILD=1 npm run e2e -- accesibilidad   # reutiliza el build anterior de la web
```

Excepción documentada: en Novedades se excluye del contraste de color solo el estado atenuado de las filas inactivas (`app-fila-novedad.off`, `opacity: .5` del prototipo) (decisión de diseño pendiente de confirmar).

## Checklist del revisor (Opus)

1. **Correctitud**: ¿cumple los criterios de aceptación y se comporta como el prototipo?
2. **Transacciones**: ¿toda escritura y su auditoría van en una sola transacción? ¿un 409 o 423 deja la base sin cambios?
3. **Seguridad**: roles en el backend, nada sensible en logs, `/dev/token` imposible en producción, validación de entrada con Zod y contra la definición.
4. **Contratos**: ¿web y api usan los esquemas de `contracts` en vez de tipos duplicados?
5. **Angular**: standalone, OnPush, signals, sin suscripciones colgando, accesibilidad del prototipo.
6. **Pruebas**: ¿prueban el comportamiento y no la implementación? ¿cubren los casos borde de la tabla?
7. **Simplicidad**: sin abstracciones que no pide la tarea, sin dependencias nuevas sin justificar.

Veredicto: `APROBADO` o `CAMBIOS` con una lista numerada de problemas (archivo:línea, por qué, qué hacer), ordenada por gravedad.
