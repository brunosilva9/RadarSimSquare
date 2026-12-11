---
name: base-compartida
description: Reglas para trabajar con la base Firestore y el proyecto Firebase que este repo comparte con ATCsimS, y con los paquetes @brunosilva9/atcsims-core y atcsims-navdata. Usar antes de leer o escribir Firestore, al crear una colección o un campo, al necesitar un dato de navegación que falta, o al necesitar un cambio en core, navdata, firestore.rules o /admin.
---

# Base compartida con ATCsimS

Este repo no tiene base propia: usa el mismo proyecto Firebase (Auth + Firestore) que ATCsimS, que
ya está en uso por instructores y alumnos. Un error aquí rompe también el otro proyecto.

## Quién es dueño de qué

| Datos | Dueño | Este repo |
|---|---|---|
| Base de navegación: `fixes`, `procedures`, `approaches`, `airways`, `runways`, `holdings`, `aerodromes`, `tma`, `separation`, `performance`, `categoryPerformance`, `aircraftTypes`, `fleet`, `operators`, `ssrBlocks`, `units`, `radars`, `flightRoutes`, `sampleFlights` | ATCsimS (`/admin`) | Solo lee |
| `scenarios` (banco de ejercicios) | ATCsimS | Solo lee e importa; nunca modifica el original |
| `users` (roles) | Consola Firebase, a mano | Solo lee el propio |
| `radarScenarios`, `radarSessions` (+ `events`, `snapshots`), `radarRuns`, `radarSafetyNetProfiles`, `radarBacklogComments` | Este repo | Lee y escribe |
| `firestore.rules` | Repo de ATCsimS | No existe copia aquí |
| Tipos del dominio | `@brunosilva9/atcsims-core` | Importa; no redefine |

La tabla completa de entidades, y qué le falta a cada una para el radar, está en
`docs/REQUISITOS.md` §17 y §21.

## Leer

- En ejecución, la base se lee de Firestore, igual que `apps/web/src/state/navdata.ts` de ATCsimS.
  La copia de `@brunosilva9/atcsims-navdata` es para pruebas y respaldo sin conexión.
- Al cargar, validar lo que el radar necesita (coordenadas de fixes, umbrales, antenas, polígonos)
  y **listar lo que falta** en vez de inventar valores. También rechazar coordenadas imposibles
  (fuera de Chile, latitud positiva, longitud igual a la latitud). El 2026-12-08 faltaban 54 de 112
  coordenadas de fixes y las de las 3 antenas; el número cambia, así que se mide al cargar.
- Una sesión no lee la base de las colecciones en cada puesto: el instructor guarda en la sesión la
  porción que usó y los demás la leen de ahí (`docs/REQUISITOS.md` §20.3).
- Leer Firestore de producción para diagnosticar está permitido.

## Escribir

- **Nunca** en colecciones de ATCsimS.
- En colecciones `radar*`, solo desde la app o con confirmación explícita del usuario si es un
  script contra producción. Toda escritura sella `updatedAt` (epoch ms).
- **Las posiciones de las aeronaves no se escriben.** En una sesión multipuesto solo se escriben
  eventos (instrucción, acción del instructor) y *snapshots* cada 30–60 s escritos por el
  instructor (`docs/REQUISITOS.md` §20.3). Si un cambio implica escribir algo en cada paso de
  simulación o en cada barrido radar, está mal planteado: detenerse y proponer otra forma.
- Presupuesto orientativo: una sesión de una hora no debería pasar de unos cientos de escrituras.

## Colección nueva del radar

1. Nombre con prefijo `radar` y en `camelCase`.
2. Tipo en este repo (si es solo del radar) o en `core` (si ATCsimS también lo va a leer).
3. Redactar para el usuario el bloque de reglas que hay que agregar en `firestore.rules` de
   ATCsimS, siguiendo las funciones que ya existen ahí (`isAdmin()`, `isInstructor()`), y el ítem
   de backlog de ATCsimS que lo acompaña. Probarlo con `apps/radar/test/rules.emulator.test.ts`
   apuntando `ATCSIMS_RULES` al `firestore.rules` local de ATCsimS. Recordar que las reglas se
   publican a mano en Consola Firebase › Firestore › Reglas.
4. Documentarla en `docs/REQUISITOS.md` §17.5.

Si la colección es de navegación (por ejemplo, polígonos de sectores o altitudes mínimas), su
lugar es ATCsimS, editable desde `/admin`: proponerla allá en vez de crearla aquí.

## Cuando falta algo en core o navdata

No se copia código de ATCsimS ni se parchea `node_modules`. Se redacta el cambio como ítem para
ATCsimS (qué tipo, campo o función, y por qué lo necesita el radar), el usuario lo implementa y
publica una versión nueva del paquete, y aquí se actualiza la versión fija en un ítem propio.

## Credenciales

- `apps/radar/.env.local`: la misma config pública del SDK de Firebase que usa ATCsimS
  (`VITE_FIREBASE_*`). No es secreta, pero no se versiona.
- `tools/serviceAccountKey.json`: credencial de administrador. No se versiona, no se copia y no se
  muestra su contenido.
- `NODE_AUTH_TOKEN`: token para instalar los paquetes. Solo en el entorno, nunca en archivos.
