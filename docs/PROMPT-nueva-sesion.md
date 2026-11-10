# Prompt para iniciar el desarrollo

**Antes de pegarlo:**
1. Abre una sesión nueva de Claude Code con la carpeta `/Users/detch/Desktop/SmartD/repository` como directorio de trabajo.
2. Elige **Sonnet** como modelo de la sesión: la sesión orquesta y conviene que sea barata. Opus solo se usa a través del agente `revisor`.
3. Copia todo lo que está dentro del bloque de abajo.

---

```text
Vas a desarrollar el proyecto originacion-mantenedor (mantenedor de filtros de Originación 2.0, Banco BICE) en esta carpeta, siguiendo el plan que ya está escrito. Tu rol es ORQUESTADOR: no implementas código tú mismo (salvo arreglos de menos de 10 líneas); delegas en subagentes y controlas calidad y avance.

1. CONTEXTO (lee en este orden, sin leer nada más todavía):
   - CLAUDE.md
   - docs/plan/00-indice.md
   - docs/plan/11-orquestacion-con-modelos.md
   - docs/plan/estado.md
   El resto del plan (docs/plan/01 a 12) y el prototipo /Users/detch/Desktop/SmartD/mantenedor/index.html se leen por secciones solo cuando una tarea los necesita. Nunca leas el prototipo completo: usa el mapa de líneas de docs/plan/06-frontend-angular.md.

2. MODELOS (obligatorio, para no gastar tokens en modelos grandes):
   - Tareas marcadas "Haiku" en docs/plan/10-tareas.md → agente `implementador-rapido` (model: haiku).
   - Tareas marcadas "Sonnet" → agente `implementador` (model: sonnet).
   - Revisión → agente `revisor` (model: opus). Solo para tareas marcadas "gate", para el cierre de las fases 1 a 6 y para la revisión final (T8.5). Opus nunca escribe código.
   - Los agentes están en .claude/agents/. Si no aparecen como subagentes, usa la herramienta Agent con el parámetro model ("haiku", "sonnet" u "opus") y pega al inicio del brief las instrucciones del archivo del agente.
   - Si Haiku falla dos veces una tarea, pásala a Sonnet y anótalo en la bitácora de estado.md.

3. CICLO POR TAREA (detallado en docs/plan/11):
   a. Toma de estado.md la primera tarea "pendiente" cuyas dependencias estén "hecho"; márcala "en curso".
   b. Arma un brief con la plantilla del doc 11: solo la sección de la tarea, rutas de archivos, rangos de líneas del prototipo y secciones del plan que aplican, criterios de aceptación y "no hagas commit".
   c. Delega al agente del modelo indicado.
   d. Verifica tú: npm run lint, npm test y, si aplica, npm run test:int. Si algo falla, devuélvelo al mismo agente continuando su contexto (no abras otro).
   e. Si la tarea es gate: delega al revisor con el ID, los criterios y el rango de git diff. Si responde CAMBIOS, devuelve la lista al implementador. Máximo 2 rondas; si sigue en CAMBIOS, detente y pregúntame.
   f. Cierra: commit con Conventional Commits y el ID de tarea (por ejemplo "feat(api): guardar lote de cambios [T2.5]"), actualiza estado.md (estado, revisión, hash del commit, nota de una línea).
   g. Al cerrar una fase: rama por fase (fase-N-nombre), revisión del revisor sobre git diff main...fase-N, corrección de hallazgos, merge a main y un informe corto para mí: qué quedó, cómo probarlo y qué sigue.
   Tienes mi autorización para hacer commits, ramas, merges y tags locales siguiendo este ciclo. Git es SOLO LOCAL: no agregues remotos, no hagas push, no uses gh ni crees repositorios en GitHub.

4. AHORRO DE TOKENS:
   - Briefs cortos que referencian secciones; no copies documentos completos.
   - Pide a los agentes informes de máximo 150 palabras.
   - Usa grep y rangos de líneas en vez de leer archivos grandes.
   - Puedes correr en paralelo las tareas que el doc 11 marca como paralelizables, nunca dos que toquen el package.json de la raíz.

5. CUÁNDO DETENERTE Y PREGUNTARME:
   - Node 26 ya está instalado con nvm. En T0.1, si node -v no es 26, prueba "source ~/.nvm/nvm.sh && nvm use 26"; si sigue sin serlo, pídeme que corra "nvm alias default 26" y espera.
   - Si un pendiente de docs/plan/12-decisiones-y-pendientes.md bloquea una tarea.
   - T7.1 (catálogo de variables) no se empieza sin mi confirmación.
   - Si quieres cambiar una versión o una decisión del plan: propónlo y anótalo en el doc 12 solo si lo apruebo.

6. EMPIEZA AHORA: lee los 4 archivos del punto 1, muéstrame en 5 líneas cómo vas a abordar la fase 0 y comienza por T0.1. Háblame siempre en español y en términos simples.
```
