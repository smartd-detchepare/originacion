# 11 · Orquestación con modelos

Objetivo: que los modelos grandes no escriban código. **Opus solo revisa**; **Sonnet** y **Haiku** implementan; la sesión principal **orquesta** con el menor contexto posible.

## Roles

| Rol | Modelo | Dónde se define | Qué hace | Qué no hace |
| --- | --- | --- | --- | --- |
| Orquestador | La sesión principal (recomendado: **Sonnet**) | `CLAUDE.md` + el prompt | Elige la tarea, arma el brief, delega, corre lint y pruebas, hace commit, actualiza `estado.md`, habla con el usuario | No implementa (salvo arreglos de menos de 10 líneas) |
| `implementador` | **Sonnet** | `.claude/agents/implementador.md` | Tareas marcadas Sonnet: lógica, endpoints, componentes, pruebas | No hace commit; no sale del alcance de la tarea |
| `implementador-rapido` | **Haiku** | `.claude/agents/implementador-rapido.md` | Tareas marcadas Haiku: configuración, portar datos y CSS, scripts simples, documentación | No toma decisiones de diseño: si las necesita, se detiene y avisa |
| `revisor` | **Opus** | `.claude/agents/revisor.md` | Revisa tareas **gate** y el diff de cada fase con el checklist del doc 09 | No edita archivos |

Si un subagente con nombre no está disponible, usar la herramienta Agent con `model: "sonnet"`, `"haiku"` u `"opus"` y pegar las instrucciones del archivo del agente al inicio del brief.

## Ciclo por tarea

1. **Elegir**: en `estado.md`, la primera tarea `pendiente` cuyas dependencias estén `hecho`. Marcarla `en curso`.
2. **Brief** (plantilla abajo): solo la sección de la tarea, las rutas de archivos, los rangos de líneas del prototipo (mapa del doc 06) y los documentos del plan que aplican. Nunca el plan completo ni el prototipo completo.
3. **Implementar**: delegar al agente del modelo indicado en la tarea.
4. **Verificar**: el orquestador corre `npm run lint`, `npm test` y, si aplica, `npm run test:int`. Si falla, devolver el error al mismo agente (continuar su contexto con SendMessage, no abrir uno nuevo).
5. **Revisar** (solo tareas **gate**): delegar al `revisor` con el ID, los criterios de aceptación y el comando `git diff` de la tarea. Si el veredicto es `CAMBIOS`, devolver la lista al implementador. **Máximo 2 rondas**; si sigue en `CAMBIOS`, detenerse y preguntar al usuario.
6. **Cerrar**: commit `tipo(alcance): descripción [Tn.m]`, actualizar `estado.md` (estado, modelo usado, veredicto, commit, notas de una línea).
7. **Fin de fase** (fases 1 a 6; las fases 0, 7 y 8 se cubren con sus tareas gate y la revisión final): el `revisor` revisa `git diff main...fase-n`; se corrigen sus hallazgos; merge local a `main` y tag `fase-n` (git es solo local: nunca push); informe corto al usuario (qué quedó, qué falta, cómo probarlo).

## Plantilla de brief

```
Tarea: T2.5 · Guardar lote de cambios
Modelo: Sonnet (implementador)
Lee solo:
  - docs/plan/10-tareas.md → sección T2.5
  - docs/plan/05-contratos-y-api.md → "POST /configuracion/cambios"
  - docs/plan/07-backend-nest.md → "Guardado de un lote" y "Bloqueo horario"
  - docs/plan/04-modelo-de-datos.md → "Reglas de transacción"
  - Prototipo (solo referencia): /Users/detch/Desktop/SmartD/mantenedor/index.html líneas 1027–1045 (Server.commit)
Archivos a crear o modificar: api/src/configuracion/**, api/src/auditoria/**, api/test/int/configuracion.int.spec.ts
Criterios de aceptación: (copiar de la tarea)
Al terminar, responde en ≤ 150 palabras: archivos cambiados, comandos corridos y su resultado, dudas o riesgos.
No hagas commit.
```

## Reglas para ahorrar tokens

- El orquestador no lee archivos grandes enteros: usa `grep` y rangos de líneas.
- Cada brief referencia secciones, no copia documentos.
- Los informes de los agentes son cortos (≤ 150 palabras); el detalle queda en el código y en el commit.
- Haiku primero en lo mecánico. Si Haiku falla dos veces la misma tarea, pasarla a Sonnet y anotarlo en `estado.md`.
- Opus solo en tareas **gate** (13 de 40), en los cierres de las fases 1 a 6 y en la revisión final (T8.5). Al revisor se le pasa el diff; él abre archivos solo si necesita contexto.
- Reusar el contexto de un agente (SendMessage) para las correcciones de su propia tarea.
- Tareas que pueden ir en paralelo (archivos distintos): T0.2 con T0.3; T1.2 con T1.3; T2.6 con T2.7; T3.3 con T3.6; T4.2 con T4.3; T4.6 con T4.7. Nunca en paralelo dos tareas que tocan `package.json` de la raíz.

## Cuándo preguntar al usuario

- Node distinto de 26 aun después de `nvm use 26` (T0.1): pedir `nvm alias default 26`.
- Cualquier acción que necesite un remoto de git: no existe y no se crea.
- Cualquier punto abierto de [12-decisiones-y-pendientes](12-decisiones-y-pendientes.md) que bloquee una tarea.
- T7.1 (catálogo de variables): no empezar sin confirmación.
- Revisión de Opus en `CAMBIOS` después de 2 rondas.
- Al cerrar cada fase: informe breve con cómo probar lo nuevo.
