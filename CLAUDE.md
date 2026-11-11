# originacion-mantenedor · reglas para Claude

Mantenedor de filtros de Originación 2.0 (Banco BICE). Monorepo: `web/` Angular 22, `api/` NestJS 12, `contracts/` Zod y reglas compartidas, `db/` migraciones y seed. Spanner con emulador en local.

## Antes de trabajar

- Plan: `docs/plan/00-indice.md`. Tareas: `docs/plan/10-tareas.md`. Avance: `docs/plan/estado.md`.
- Orquestación y modelos: `docs/plan/11-orquestacion-con-modelos.md`.
- Especificación funcional: prototipo `/Users/detch/Desktop/SmartD/mantenedor/index.html`. **No leerlo completo**: usar el mapa de líneas de `docs/plan/06-frontend-angular.md`.

## Versiones (no cambiar sin anotarlo en docs/plan/12)

Node 26 LTS (con nvm; `.nvmrc` = 26) · TypeScript ~6.0.3 (no 7) · Angular 22.2 · NestJS 12.4 · Zod 4.6 · @google-cloud/spanner 9.1 · jose 6.2 · Vitest 5.1 · Tailwind 4.3 · Playwright 1.65 · emulador Spanner 1.5.59.

## Comandos

```bash
npm run emulador      # Spanner en Docker
npm run db:reset      # setup + migrate + seed
npm run dev           # api :3000 + web :4200
npm run lint && npm test
npm run test:int      # api contra el emulador
npm run e2e
```

## Reglas de código

- Angular: standalone, OnPush, zoneless, signals, `inject()`, `input()/output()/model()`, control flow `@if/@for`. Sin NgRx, sin Angular Material (sí CDK).
- NestJS: controller → service → repository; solo los repositories escriben SQL, siempre con parámetros. Toda escritura y su auditoría en una sola transacción.
- Estilos: Tailwind v4 con los tokens del prototipo en `web/src/styles/tema.css`. Un bloque CSS usado por dos o más componentes va como clase global en `web/src/styles/` o como utilidad en la plantilla; el `.scss` de componente solo guarda lo propio. Detalle en `docs/plan/06-frontend-angular.md` (Estilos).
- Validación con los esquemas de `@originacion/contracts`; no duplicar tipos entre web y api.
- Fechas y horas de negocio en `America/Santiago`. Textos de la interfaz en español de Chile, iguales a los del prototipo.
- Logo: solo `Logo-banco-BICE.svg`, nunca el de BICE Vida.
- Prohibido: `any` sin justificar, `console.log` en la app, secretos en el repo, RUT o tokens en logs, `.env` en git.
- Commits: Conventional Commits con ID de tarea, por ejemplo `feat(api): guardar lote de cambios [T2.5]`.
- **Git solo local**: el repositorio no tiene remoto. Nunca `git remote add`, `git push`, `gh` ni crear repositorios en GitHub. Ramas por fase y merge local a `main`.
- Si `node -v` no es 26, cargar nvm antes de los comandos: `source ~/.nvm/nvm.sh && nvm use`.

## Modelos

- La sesión principal orquesta; no implementa (salvo arreglos de menos de 10 líneas).
- Implementan los agentes `implementador` (Sonnet) e `implementador-rapido` (Haiku) según la columna Modelo de cada tarea.
- Revisa el agente `revisor` (Opus): tareas gate y cierre de cada fase. Opus nunca edita archivos.
