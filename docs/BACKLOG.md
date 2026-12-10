# Backlog

Mejoras y planes del simulador radar. Este archivo es la referencia única: lo que no está aquí no
está planificado. Los casos de uso (`CU-xx`), escenarios (`EO-xx`), decisiones (`D-xx`) y requisitos
no funcionales (`RNF-xx`) que se citan están en [REQUISITOS.md](REQUISITOS.md); el diseño técnico y
el orden, en [PLAN.md](PLAN.md).

## Cómo se usa

| Nivel | Significado |
|---|---|
| **Next** | Comprometido. Se hará, en el orden en que aparece salvo que se indique una dependencia. |
| **Maybe** | Idea evaluada pero no comprometida. Pasa a Next solo con una decisión explícita. |

- Cada ítem tiene un identificador estable (`N-xx` para Next, `M-xx` para Maybe). Si un ítem pasa
  de Maybe a Next, recibe un identificador `N-xx` nuevo y conserva el anterior entre paréntesis.
- Un ítem de Next se describe con contexto, alcance, criterios de aceptación y decisiones
  pendientes. Un ítem de Maybe basta con el problema y el valor esperado.
- Al cerrar un ítem se elimina de este archivo y se cita su identificador en el mensaje del commit
  que lo completa, que es donde queda el registro.
- Un ítem de ATCsimS se cita con prefijo: `ATCsimS N-xx`. El anexo A de PLAN.md lista los que pidió
  el radar y en qué ítem propio los necesita.

---

## Next

Corresponde a la Etapa 1 de REQUISITOS.md §11: simulador radar funcional básico. Hitos H1 a H7 de
PLAN.md §3.

### N-01 · Estructura del repositorio y conexión con ATCsimS

**Cubre.** §15–§16 de REQUISITOS.md; RNF-08, RNF-14, RNF-15.

**Contexto.** El repositorio solo tiene la documentación y la configuración del agente. Hay que
crear el monorepo con el mismo stack de ATCsimS y comprobar que se conecta a la base compartida y a
los paquetes publicados. No depende de ningún dato faltante.

**Alcance.**

1. npm workspaces con `apps/radar` y `packages/sim`, `rdp`, `fdp`, `session`, `comms` y `scope`,
   con las versiones de ATCsimS (TypeScript ^5.7, Vite ^6, React 19, React Router 7, zustand ^5,
   Vitest ^3, firebase ^11) y Node 24.
2. `tsconfig.base.json` igual al de ATCsimS; scripts `dev`, `typecheck`, `test`, `build`.
3. Dependencias fijas de `@brunosilva9/atcsims-core` y `@brunosilva9/atcsims-navdata` (hoy 0.3.0)
   desde GitHub Packages (`.npmrc` ya incluido).
4. Login con Firebase Auth (misma config que ATCsimS, `HashRouter`, `base: './'`) y lectura de la
   base de navegación desde Firestore.
5. Pantalla `#/datos`: lo cargado y **lo que le falta al radar**, en el orden de REQUISITOS.md §21
   (antenas, SCEL, fixes, coordenadas imposibles, umbrales, variación, polígonos), cada faltante
   con el nombre del registro.
6. `tokens.css` copiado de ATCsimS más los tokens `--scope-*`; advertencia de finalidad formativa
   en todas las pantallas.
7. Workflow de CI y publicación en GitHub Pages igual al de ATCsimS (typecheck, test y build antes
   de publicar), con `NODE_AUTH_TOKEN` y la configuración de Firebase como secrets del repo.
8. README con cómo levantar el proyecto en Windows y en Linux.

**Criterios de aceptación.**

- `npm ci && npm run typecheck && npm test && npm run build` pasan en local y en CI.
- Con un usuario de ATCsimS se entra y se ve la base de navegación leída desde Firestore.
- La pantalla de faltantes muestra los fixes sin coordenadas (54 el 2026-12-08), los 3 radares sin
  antena y las coordenadas imposibles (DEP, TEGEB2 y TOY mientras no se corrijan).
- Ningún archivo versionado contiene tokens ni credenciales.

**Decisiones tomadas.**

- D-04: el producto se llama igual que el repositorio, `RadarSimSquare` (decisión del usuario del
  2026-12-08). Los paquetes internos siguen siendo `@atcsims-radar/*`.
- Se usan las versiones mayores de ATCsimS aunque haya otras más nuevas (TypeScript 5, Vite 6,
  Vitest 3, firebase 11): las dos aplicaciones comparten la sesión de Auth en el mismo origen y se
  actualizan juntas. Textos con i18next 27 y react-i18next 18.
- Los paquetes internos exportan su `src/index.ts` y no se compilan. `sim`, `rdp`, `fdp` y
  `session` no tienen `DOM` en `lib`: TypeScript rechaza una API del navegador dentro del motor.
- CI instala con el token del propio workflow (`packages: read`); el secret `NODE_AUTH_TOKEN` queda
  como alternativa si GitHub Packages lo rechaza.
- El aeródromo base es SCEL, fijo: `tma.aerodrome` dice «TMA SANTIAGO» (ATCsimS N-03). Un
  procedimiento sin configuración (NEBEG7A) no se cuenta en ninguna ni se deduce de su pista.
- Los campos que todavía no existen se leen con los nombres de PLAN_MAPA.md §6, registrados en
  ATCsimS N-13 (`apps/radar/src/navdata/types.ts`).
- Las exclusiones se toman de `navdata`, para ver la misma base que ATCsimS, aunque eso arrastra al
  bundle su copia JSON (unos 128 kB).

**Avance.** Implementados los puntos 1 a 8. Con `package-lock.json` generado desde GitHub
Packages, pasan `typecheck`, 21 pruebas y `build` en el repositorio. Los 6 secrets
`VITE_FIREBASE_*` están cargados y Pages publica desde GitHub Actions. La función de faltantes,
corrida sobre Firestore el 2026-12-08, da 3 antenas sin posición, SCEL sin coordenadas, 54 fixes
sin coordenadas (uno es el punto de altitud 4000FT; en los procedimientos SUR, 18 de 51), DEP,
TEGEB2 y TOY como coordenadas imposibles, 4 pistas sin umbral, sin variación magnética, sin
polígono del TMA y 36 operadores sin designador. La primera corrida de CI pasó (typecheck, test,
build y publicación en Pages) instalando los paquetes con el token del workflow. Falta entrar con
un usuario de ATCsimS para revisar «Datos» en tema claro y oscuro.

### N-02 · Datos de vigilancia en ATCsimS

**Cubre.** CU-01, CU-02, CU-03; §21 de REQUISITOS.md.

**Contexto.** Los datos de navegación son de ATCsimS y se cargan en su `/admin`. El 2026-12-08
faltaban las coordenadas de las 3 antenas (sin ellas no hay blancos), las de SCEL y sus umbrales,
la variación magnética y 18 de los 51 fixes de los procedimientos SUR; además, TOY tiene la
longitud igual a su latitud.

**Alcance.**

1. Seguir los ítems pedidos a ATCsimS, que ya están en su backlog: ATCsimS N-03 (filas de TOY y
   EL449), N-13 (datos de vigilancia) y N-15 (designador radiotelefónico).
2. Mientras se cargan, el radar funciona con lo que haya y lo informa en `#/datos` (N-01).
3. Cuando ATCsimS publique una versión de `core` con los tipos de ATCsimS N-14, actualizar la
   versión fija y retirar los tipos locales de la capa de carga.

**Criterios de aceptación.**

- Los 3 radares, SCEL y sus umbrales tienen coordenadas y elevación en Firestore.
- Los fixes de las SID y STAR de la configuración SUR tienen posición en Firestore.

**Depende de.** ATCsimS N-03, N-13 y N-15 (los datos). ATCsimS N-14 está cerrado.

**Avance.** El punto 3 está hecho: con `core` 0.3.0 el radar lee radares, aeródromos, pistas,
operadores, aproximaciones, bloques SSR y el documento `tma` con los tipos de ATCsimS; quedan
locales el ID de cada sensor, el `rpn` de los radares sin migrar y `airspaces`, que ATCsimS no
tiene. ATCsimS N-13 dejó en su `/admin` todos los campos que el radar lee, con los mismos nombres,
y decidió que la variación magnética va en el aeródromo: el radar ya no la busca en `tma`. Un
punto DME (D25AMB y los demás) toma su posición al guardarlo, calculada con la declinación de su
VOR.

Estado de Firestore el 2026-12-10: SCEL tiene latitud, longitud y elevación, tomadas de OurAirports
(`positionSource: 'ourairports'`) por el importador de ATCsimS N-05, junto con otros 166
aeródromos. Faltan las antenas de los 3 radares, los 4 umbrales, la variación magnética de SCEL,
los 7 waypoints y los 10 puntos DME de los procedimientos SUR, con la declinación de sus VOR.
Hay 10 de 36 operadores con designador radiotelefónico, y 7 de ellos repiten el prefijo OACI
(AAL, ACA, AFR, AMX, ARG, AVA, BAW) en lugar del designador.

### N-05 · Presentación radar básica

**Cubre.** CU-01, CU-06 (visualización); EO-01 a EO-03; RNF-03, RNF-12.

**Contexto.** Primera pantalla de la posición radar, que dibuja solo lo que entrega el RDP (skill
`interfaz-radar`, PLAN.md §4.9). Es el momento de la primera revisión con el ATC.

**Alcance.**

1. `packages/scope` con PixiJS: mapa de video (fixes, procedimientos y pistas con coordenadas;
   límites del TMA cuando existan), zoom, desplazamiento, escalas y capas activables.
2. Símbolos PSR, SSR, combinado y pista en memoria distinguibles sin color; estela y vector.
3. Etiquetas armadas por una función pura: indicativo, código, nivel reportado y autorizado,
   velocidad y destino; datos de sensor y de FDP diferenciados; discrepancia de nivel resaltada;
   arrastrables con línea guía.
4. Medición de rumbo y distancia.
5. Redibujo por barrido y al interactuar; la sesión corre en un Web Worker.
6. Aviso visible cuando no hay sensores o los rumbos son verdaderos por falta de variación.

**Criterios de aceptación.**

- 30 pistas con mapa y etiquetas a 60 cuadros por segundo al hacer zoom y desplazar, en un portátil
  de 1366×768.
- Criterio de aceptación de CU-04 verificado por un controlador.
- Pruebas del contenido de la etiqueta en verde.

**Decisiones pendientes.**

- D-09: símbolos y formato de etiqueta de referencia. Adoptada en N-05 de forma provisional y
  descrita en la leyenda de la pantalla. El 2026-12-10 el usuario fijó el aspa × del primario, el
  cuadrado cruzado por el aspa de la combinada y el pulso rojo del blanco con IDENT; el cuadrado
  del secundario, el rombo en memoria y la etiqueta de tres líneas siguen provisionales hasta que
  el ATC describa los de la dependencia.
- D-05: fondo con MapLibre o solo mapa de video. Adoptada en N-05 de forma provisional: solo mapa
  de video.

**Depende de.** Para ver los blancos de los sensores de Santiago: coordenadas y elevación de las
antenas (N-02). Sin ellas, los sensores no se crean y la pantalla lo dice (`sensorFromRadar`).

**Avance.** Hecha la pantalla `#/individual` con los puntos 1 a 6 del alcance: `packages/scope`
arma el cuadro, la etiqueta, la vista, la medición y los rótulos sin encimarse, y lo dibuja con
PixiJS cargado bajo demanda; la sesión corre en un Web Worker y manda solo lo observado y lo
autorizado. Con ella se hizo la parte de pantalla de N-06. Límites de hoy:

- La base no tiene antenas: la pantalla lo avisa y ofrece sensores de prueba en el centro del plano,
  declarados mientras se usan. El tránsito de demostración, separado 5 NM, queda como opción de
  la preparación para revisar los símbolos; el del generador llegó con N-08.
- El mapa dibuja los límites del TMA y las pistas cuando ATCsimS cargue el polígono y los umbrales
  (ATCsimS N-05 y N-13).

Criterios: las pruebas de la etiqueta están en verde. RNF-03 medido en Firefox sin GPU con 30
pistas, un mapa de 300 fixes y etiquetas (`npm run test:browser -w @atcsims-radar/scope`): 6 ms de
mediana por dibujo al hacer zoom y desplazar, sin perder cuadros. Falta medirlo a mano en el
portátil de 1366×768 y que un controlador verifique el criterio de CU-04.

### N-09 · Sesiones multipuesto por eventos

**Cubre.** CU-15, CU-16 (básico); §7.2, §20.3; RNF-04, RNF-05.

**Contexto.** Controlador, pseudopiloto e instructor trabajan en equipos distintos con el mismo
motor; solo viajan eventos (PLAN.md §5).

**Alcance.**

1. `radarSessions` con `world`, `events` y `snapshots`; reloj común estimado con la hora del
   servidor; eventos con margen; rehecho desde el estado guardado.
2. Puesto de instructor básico: abrir la sesión, invitar por enlace, pausar, cambiar la velocidad e
   importar un ejercicio de ATCsimS; *snapshot* cada 60 s.
3. Puesto de pseudopiloto: lista de aeronaves, ejecutar o no ejecutar instrucciones, cambiar código.
4. Rechazo de un puesto con otra versión del motor.
5. Bloque completo de reglas y rol `pseudopiloto` ajustados para ATCsimS N-16, probados con el
   emulador de Firestore.

**Criterios de aceptación.**

- Tres navegadores (controlador, pseudopiloto e instructor) ven el mismo tránsito durante 30 minutos.
- Una sesión de una hora con 20 aeronaves queda bajo 500 escrituras en Firestore.
- El 95 % de los eventos llega a los demás puestos en menos de 1 s.

**Decisiones pendientes.**

- D-01 queda confirmada o se revisa según la latencia medida.

**Depende de.** ATCsimS N-16, cerrado: las reglas están publicadas.

**Avance.** La parte que no necesita Firestore está en `packages/session`: el reloj común
(`clock.ts`: ancla, velocidad, cambios con margen y desfase con la hora del servidor) y el puesto
(`station.ts`: entrar con los eventos publicados o desde un *snapshot*, rechazo por versión del
motor, eventos con margen, rehecho de los tardíos y vuelta atrás cuando una pausa llega tarde).
Una prueba lo comprueba con tres puestos de relojes desfasados sobre una red simulada, con una
demora mayor que el margen y un puesto que entra a mitad de sesión. El modo individual usa el mismo
reloj. La lectura y escritura de `radarSessions` (sesión, base usada, eventos, reloj, desfase y
*snapshots*) está en `apps/radar/src/multi` y se prueba contra el emulador de Firestore con tres
clientes y uno que entra tarde; las reglas se ajustaron a esos documentos. El motor tiene el modo
con pseudopiloto: la instrucción espera su respuesta (`PILOT_ANSWER`) y el pseudopiloto puede
actuar por su cuenta (`PILOT_ACTION`, `PILOT_SQUAWK`); el registro guarda el modo. El motor de
cada puesto corre en un Web Worker (`stationWorker.ts`), probado en Firefox con un controlador y un
pseudopiloto unidos por un relevo con demora. Están las pantallas `#/instructor`,
`#/controlador?s=` y `#/pseudopiloto?s=`, y `test:emulator` las prueba de punta a punta en Firefox:
cuatro puestos con su worker y su cliente de Firestore, uno que entra tarde con el *snapshot*, y al
pausar los cuatro muestran el mismo cuadro. Las reglas (punto 5) están en el `firestore.rules` de
ATCsimS, y `rules.emulator.test.ts` carga ese archivo y lo prueba con las escrituras reales de la
aplicación; se ajustaron para que un instructor pueda sumarse como pseudopiloto. El registro de una sesión se guarda en modo `MULTI` y lo
leen sus controladores. El panel del instructor mide los dos criterios: el porcentaje de eventos
que llegó en menos de 1 s y las escrituras de la sesión. Falta correr la sesión de 30 minutos con
tres navegadores y anotar esas cifras. La preparación del instructor ya importa un ejercicio de
ATCsimS (enlace, archivo o receta del banco).

---

## Maybe

Corresponde a las Etapas 2 y 3 de REQUISITOS.md §11.

### M-01 · Handover entre sectores
Transferencia de identificación, comunicaciones y control, con aceptación y rechazo (CU-11, EO-10).
Requiere los polígonos de sectores en ATCsimS (ATCsimS M-12).

### M-02 · SID, STAR y aproximaciones instrumentales
FMS que vuela los procedimientos completos (ventanas de altitud, velocidades máximas, tramos que
terminan en una altitud, puntos DME, esperas) e intercepta el ILS (CU-10, EO-11). Requiere la
geometría de esperas y aproximaciones en ATCsimS (ATCsimS M-11).

### M-03 · STCA y alerta de discrepancia de nivel
Primeras safety nets con parámetros configurables por el instructor (CU-12.1, CU-12.4, EO-08,
EO-12). Usan las mínimas provisionales de `core` mientras no llegue P-03.

### M-04 · MSAW y enmascaramiento por terreno
Grilla de altitudes mínimas preprocesada desde Copernicus DEM, altitudes mínimas por área
(ATCsimS M-12) y, con el mismo modelo, la sombra de la cordillera en la cobertura radar (CU-12.2,
EO-13).

### M-05 · Alerta de desviación de ruta, APW y código duplicado como alerta
Resto de safety nets de CU-12.3 y CU-12.5 (EO-09).

### M-06 · Voces neuronales por piloto
Piper en el navegador con voces ES e EN distintas por aeronave (§19 nivel 2), revisando la licencia
de cada voz.

### M-07 · Instrucciones por micrófono
Push-to-talk con reconocimiento de voz restringido a la fraseología (§19 nivel 3).

### M-08 · Repetición y evaluación
Avanzar y retroceder en la repetición, historial por aeronave, informes de desempeño y pérdidas de
separación (CU-17); mostrar los `radarRuns` en `/runs` de ATCsimS.

### M-09 · Fallas, emergencias y meteorología en el puesto de instructor
Fallas de sensores en vivo, pérdida de comunicaciones, emergencias y meteorología (CU-16, EO-15).

### M-10 · Vigilancia ADS-B
Nuevo sensor sobre la interfaz `Sensor` común (§13).

### M-11 · Publicar `comms` como paquete abierto
La fraseología ATC en español es escasa en código abierto; publicarla sin datos del curso.

### M-12 · Modo individual sin conexión
Caché persistente de Firestore y service worker para practicar en una sala sin red después de la
primera carga (RNF-07).
