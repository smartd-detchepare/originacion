# originacion-mantenedor

Mantenedor web de filtros de Originación 2.0 (Banco BICE): restricciones, novedades, parámetros del proceso, excepciones por RUT y registro de actividad. Angular 22 + NestJS 12 en un solo servicio, con Cloud Spanner (emulador en local).

> Estado: **plan listo, desarrollo sin empezar.** Todo el plan está en [`docs/plan/`](docs/plan/00-indice.md).

## Cómo empezar

1. Lee el [índice del plan](docs/plan/00-indice.md).
2. Abre una sesión nueva de Claude Code en esta carpeta y pega el prompt de [`docs/PROMPT-nueva-sesion.md`](docs/PROMPT-nueva-sesion.md).
3. Sigue el avance en [`docs/plan/estado.md`](docs/plan/estado.md).

## Requisitos de la máquina

| Herramienta | Versión | Nota |
| --- | --- | --- |
| Node.js | **26 LTS** (instalado: 26.13.0 con nvm) | Angular 22 no corre con Node 22.15. Dejarlo por defecto: `nvm alias default 26` |
| Git | 2.x | Solo local, sin remoto |
| npm | 10 o superior | Viene con Node |
| Docker | 29 o superior | Para el emulador de Spanner |
| gcloud | opcional | No es obligatorio: los scripts crean instancia y base con el cliente de Node |

## Fuente funcional

El comportamiento de la aplicación se toma del prototipo [`../mantenedor/index.html`](../mantenedor/index.html). El documento de arquitectura del proyecto está en el Claude Doc *SmartD — Arquitectura* y la presentación en `../Originación 2.0 - Mantenedor de filtros.pptx`.
