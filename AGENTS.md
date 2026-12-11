# AGENTS.md

Instrucciones para agentes de código (Claude Code, Codex y similares) que trabajen en este
repositorio. Para personas, el punto de entrada es [README.md](README.md).

## El proyecto

RadarSimSquare es un simulador de control de tránsito aéreo con vigilancia
radar primaria y secundaria (PSR/SSR) para el TMA Santiago (SCEL), con fines exclusivamente
formativos. Reproduce una posición radar de aproximación: presentación radar, pistas, etiquetas,
planes de vuelo (RDP/FDP), safety nets y puestos de controlador, pseudopiloto e instructor. La
experiencia toma como referencia a atcradarsimulator.com y las comunicaciones usan voz sintética en
español, con opción en inglés.

Es el **proyecto hermano de [ATCsimS](https://github.com/brunosilva9/ATCsimS)**: mismo stack,
**misma base de datos** (proyecto Firebase compartido) y los mismos tipos de dominio, publicados por
ATCsimS como paquetes. Los requisitos completos están en [docs/REQUISITOS.md](docs/REQUISITOS.md);
las secciones 15 a 25 explican la relación con ATCsimS, el stack, las entidades compartidas, la
arquitectura y los requisitos no funcionales. El diseño técnico y el orden de trabajo están en
[docs/PLAN.md](docs/PLAN.md).

| Ruta | Contenido |
|---|---|
| `packages/sim` | Motor de vuelo en tiempo continuo y modelo de piloto: la verdad del escenario. Determinista (skill `motor-determinista`). Sin interfaz ni Firebase. |
| `packages/rdp` | Sensores PSR/SSR, plots, seguimiento de pistas, asociación y safety nets. Sin interfaz ni Firebase. |
| `packages/fdp` | Planes de vuelo, autorizaciones, estados, correlación con pistas y coordinación. Sin interfaz ni Firebase. |
| `packages/session` | Une `sim`, `rdp` y `fdp`: reloj, registro de eventos, *snapshots*, rehecho y repetición. Sin interfaz ni Firebase. |
| `packages/comms` | Fraseología ES/EN, parser de instrucciones, voz sintética y efecto de radio. Diseñado para poder publicarse aparte. |
| `packages/scope` | Dibujo de la presentación radar con PixiJS. Sin lógica de dominio. |
| `apps/radar` | Aplicación React + Vite: puestos de controlador, pseudopiloto e instructor. |
| `tools/` | Scripts de Node: comentarios del backlog (`backlog-comments.mjs`) y, más adelante, terreno para MSAW, mapas de video y validaciones. |
| `docs/` | Requisitos, plan, backlog y decisiones. |

## Paquetes de ATCsimS

| Paquete | Qué se usa |
|---|---|
| `@brunosilva9/atcsims-core` | Tipos del dominio, performance por nivel y categoría, nivel de transición por QNH, mínimas radar provisionales, generador de tránsito, formato del enlace y del archivo del ejercicio y receta del banco (`decodePayload`, `parsePayload`, `buildScenario`). **No** se usan directamente `eto`, `conflicts` ni `exam`: son del ejercicio de fichas (`buildScenario` calcula con `eto` las horas de entrada, igual que ATCsimS). Su `distanceNm` sirve para mostrar, no dentro del motor (no es determinista entre navegadores). |
| `@brunosilva9/atcsims-navdata` | Saneamiento y búsquedas sobre la base; su copia de `data/*.json` solo para pruebas y como respaldo sin conexión. En ejecución, la base se lee de Firestore. |

- Se instalan desde GitHub Packages con el `.npmrc` del repo y la variable `NODE_AUTH_TOKEN`
  (token con `read:packages`). Nunca escribir un token en un archivo versionado.
- Versión fija (sin `^`). Actualizar un paquete es una tarea explícita, con su ítem del backlog.
- Si falta algo en `core` (un tipo, un campo, una función), **no se copia ni se parchea aquí**: se
  propone el cambio para ATCsimS (skill `base-compartida`).

## Todo el trabajo pasa por el backlog

[docs/BACKLOG.md](docs/BACKLOG.md) es la única referencia de lo planificado (skill `backlog`).

1. **Antes de empezar**, identificar el ítem del backlog al que corresponde la tarea. Si no existe,
   proponer agregarlo (en Next o Maybe) antes de implementar. Si existe, leer lo que dejó el ATC en
   `#/backlog` (`node tools/backlog-comments.mjs N-xx`); lo que no es de un ítem, recomendaciones,
   sugerencias y errores, está en `node tools/backlog-comments.mjs general`.
2. **Al implementar**, respetar el alcance y los criterios de aceptación del ítem. Si aparece
   trabajo fuera del alcance, se registra como ítem nuevo en lugar de hacerlo en silencio.
3. **Al hacer commit**, citar el identificador del ítem en el mensaje (por ejemplo, `N-03`).
4. **Al cerrar un ítem**, eliminarlo del backlog en el mismo commit que lo completa.
5. **Correcciones menores** no requieren ítem, pero si revelan un problema mayor, se registra.

Los ítems Maybe no se implementan sin una decisión explícita que los pase a Next. Cada ítem cita
los casos de uso (`CU-xx`) y escenarios (`EO-xx`) de `docs/REQUISITOS.md` que cubre.

## Comandos

Los mismos nombres de ATCsimS (detalle de la instalación en el README):

```bash
npm install                         # requiere NODE_AUTH_TOKEN con read:packages
npm run dev                         # requiere apps/radar/.env.local (misma config Firebase que ATCsimS)
npm run typecheck
npm test
npm run build
npm run test:firefox -w @atcsims-radar/session   # una vez antes: npx playwright install firefox
npm run test:browser -w @atcsims-radar/scope     # dibujo del scope en Firefox
npm run test:browser -w @atcsims-radar/app       # sesión en el Web Worker, en Firefox
npm run test:emulator -w @atcsims-radar/app      # multipuesto en el emulador de Firestore, en Node y en Firefox (firebase-tools y Java)
```

Los paquetes internos (`@atcsims-radar/*`) no se compilan: exportan su `src/index.ts`, que Vite
y Vitest transforman directamente. Los de ATCsimS se usan publicados, con versión fija.

Antes de dar una tarea por terminada deben pasar `typecheck`, `test` y `build`: son los mismos
pasos del workflow de CI. Un cambio en `sim`, `rdp` o `session` además pasa `test:firefox`: la
prueba de referencia tiene que dar el mismo resumen en Node y en Firefox. Un cambio en el dibujo
del scope (`packages/scope/src/render`) o en la sesión de la aplicación (`apps/radar/src/session`)
pasa su `test:browser`, y uno en `apps/radar/src/multi` pasa `test:emulator`, que usa un proyecto
`demo-` y nunca la base real.

## Base de datos compartida

La base es la misma de ATCsimS y la usa gente real. Detalle en la skill `base-compartida`.

- **La base de navegación es de ATCsimS. Este repo la lee y nunca la escribe** (`fixes`,
  `procedures`, `runways`, `radars`, `tma`…). Un dato que falta se carga desde `/admin` de ATCsimS.
- **`scenarios` es de ATCsimS**: el radar lo importa y nunca modifica el documento original.
- Las colecciones propias del radar llevan prefijo `radar` (`radarScenarios`, `radarSessions`,
  `radarRuns`, `radarBacklogComments`).
- **`firestore.rules` vive solo en el repo de ATCsimS.** Una colección nueva del radar se declara
  allá; aquí no se crea un archivo de reglas. `rules.emulator.test.ts` carga ese archivo (de `main`,
  o el local con `ATCSIMS_RULES`) y lo prueba con las escrituras reales del radar.
- Leer Firestore para diagnosticar está permitido. **Escribir en Firestore de producción requiere
  confirmación previa**, también para corregir datos o probar.
- Toda escritura sella `updatedAt` (epoch ms), como en ATCsimS.
- **Las posiciones de las aeronaves no se escriben en ninguna parte.** Solo viajan eventos
  (instrucciones, acciones del instructor) y *snapshots* ocasionales; cada puesto calcula el resto
  (`docs/REQUISITOS.md` §20.3).
- `tools/serviceAccountKey.json` es una credencial con permisos de administrador sobre la base
  compartida. No se versiona, no se copia y no se muestra su contenido.

## Convenciones de código

- **TypeScript estricto**, mismo `tsconfig.base.json` de ATCsimS (`exactOptionalPropertyTypes`,
  `noUncheckedIndexedAccess`). Los imports relativos llevan extensión `.js`.
- **Campo opcional (`?:`) y campo nulo (`| null`) no son lo mismo.**
- **El motor no inventa datos.** Si un fix no tiene coordenadas o una pista no tiene umbral, no se
  dibuja ni se usa, y la interfaz dice qué falta. Nunca se rellena un hueco en silencio.
- **Tres verdades separadas:** estado real (`sim`), observado (`rdp`) y autorizado (`fdp`). La
  pantalla del controlador nunca lee el estado real.
- **`sim`, `rdp`, `fdp` y `session` son deterministas** (skill `motor-determinista`): sin
  `Math.random()`, sin `Date.now()` y sin las funciones trascendentes de `Math` dentro del motor.
- **Unidades del dominio:** NM, ft, kt, grados, segundos de simulación. Conversiones solo en los
  bordes.
- **Estilos** con CSS Modules y tokens; sin colores fijos (skill `interfaz-radar`).
- **Comentarios en español**, explicando el porqué y no el qué.
- Cada cambio de comportamiento lleva su prueba. Los criterios de aceptación de
  `docs/REQUISITOS.md` §10 se prueban contra el motor, sin interfaz.

## Documentación y estilo

- Todo en español. La interfaz y la fraseología tienen además su versión en inglés (i18next).
- Los informes, planes y decisiones se escriben como `.md` en `docs/`. No se crean documentos ni
  páginas fuera del repositorio sin autorización.
- Tono profesional en el backlog, los documentos y los commits, con independencia del tono de la
  conversación.
- Mensajes de commit en español, en tercera persona del presente ("Corrige…", "Agrega…"), con una
  primera línea breve y un cuerpo que explica el motivo.

## Skills del proyecto

En `.claude/skills/`:

| Skill | Cuándo |
|---|---|
| `backlog` | Agregar, promover o cerrar ítems de `docs/BACKLOG.md`, y ubicar una tarea en él. |
| `base-compartida` | Cualquier lectura o escritura de Firestore, colección nueva, o cambio que necesite algo de ATCsimS (`core`, `navdata`, reglas, `/admin`). |
| `motor-determinista` | Cualquier cambio en `packages/sim` o `packages/rdp`, eventos de sesión o repetición. |
| `interfaz-radar` | Cualquier cambio de pantalla, componente, estilo o del dibujo del scope. Prima sobre `frontend-design`. |
| `frontend-design` | Proceso de diseño y redacción de textos de interfaz (skill oficial de Anthropic, Apache-2.0). |

## Git

- La rama de trabajo es `main`: cada push a `main` publica el sitio en GitHub Pages.
- Commit y push solo cuando el usuario lo pide.
