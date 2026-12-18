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

Estado de Firestore el 2026-12-11: el ATC cargó en el `/admin` de ATCsimS las antenas de los 3
radares (posición, elevación y `rpm`, ya sin `rpn`), los umbrales de las 4 pistas, 35R incluido,
la variación magnética de SCEL (0,9°), los 7 waypoints y los 10 puntos DME de los procedimientos
SUR; los 54 fixes de esos procedimientos tienen posición, salvo el punto de altitud 4000FT. Hay 35
de 37 operadores con designador radiotelefónico. Los dos criterios de aceptación se cumplen en la
base; falta verlo en «Datos» con un usuario de ATCsimS (N-01). En ATCsimS siguen abiertos N-13 por
esa revisión y N-15 por los operadores LAP, QTR, THY, UPS y FAU, que no existen.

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

### N-13 (M-03) · STCA y alerta de discrepancia de nivel

**Cubre.** CU-12.1, CU-12.4, CU-12.5 (STCA predictivo); EO-07, EO-08, EO-12; §13 punto 4.

**Contexto.** El radar no tiene ninguna red de seguridad: dos pistas pueden perder la separación sin
que la pantalla lo avise. Lo único parecido es la discrepancia de nivel del FDP (N-06): marca la
etiqueta cuando el modo C se aparta más de 300 ft del nivel autorizado
(`packages/fdp/src/provisional.ts`), sin alerta, tiempo de activación ni registro. El parpadeo de
alerta ya existe en `packages/scope/src/pulse.ts` (D-09). El usuario pasó el ítem a Next el
2026-12-11.

ATCsimS tiene su propia detección de conflictos (`detectConflicts` en `core`), revisada el mismo
día con los datos de Firestore: funciona, pero compara horas de paso fix por fix, como la planilla
del instructor, y no sirve para el radar, que necesita posiciones y predicción. De esa revisión
salen tres datos que el STCA debe usar:

- El ATC cargó en `separation` 12 mínimas de aproximación por pista, SIVIGATS, LVP y «con salidas»
  (en la 17L con SIVIGATS, 5 NM sin salidas y 9 NM con salidas; 15 y 20 NM con LVP). La detección
  de ATCsimS no mira «con salidas» y siempre mide con la de sin salidas (ATCsimS N-21).
- Fuera de la aproximación, las mínimas de `core` siguen siendo provisionales de OACI: 5 NM de
  separación radar en el TMA y 1000 ft verticales (`PROVISIONAL_RADAR`, `PROVISIONAL_VERTICAL_FT`,
  P-03). Las de la dependencia son ATCsimS M-06, en Maybe.
- Un conflicto entre dos rutas que se cruzan sin un fix común solo lo ve un cálculo geométrico como
  el del STCA.

**Alcance.**

1. `rdp/safety`: STCA sobre las pistas del sistema, nunca sobre la posición verdadera (§12-A),
   con dos condiciones: pérdida actual (distancia horizontal y vertical bajo los umbrales) y
   pérdida prevista dentro del tiempo de anticipación, por extrapolación lineal de la velocidad y
   el régimen vertical de cada pista.
2. Umbrales por zona: dentro del TMA, la separación radar; en la aproximación, la mínima de
   `separation` que corresponda a la pista, SIVIGATS, LVP y «con salidas» del ejercicio; vertical,
   1000 ft. Cada alerta dice con qué mínima se midió y si es provisional.
3. Estados de la alerta: prevista, activa y resuelta, con histéresis para que no parpadee en el
   límite. Las pistas involucradas parpadean en rojo y una línea las une; lista de alertas activas
   y resueltas; sonido opcional.
4. Alerta de discrepancia de nivel (CU-12.4): la discrepancia del FDP pasa a ser una alerta con
   tolerancia y tiempo de activación configurables, que distingue ascenso y descenso no
   autorizados.
5. Parámetros del instructor por ejercicio: activar cada alerta, anticipación, umbrales y
   tolerancias, y pares excluidos (por ejemplo, en formación). Viajan con el ejercicio y con la
   sesión multipuesto.
6. Cada alerta y su resolución quedan como evento en el registro (`radarRuns`, CU-17), y la
   repetición las reproduce.
7. Pruebas contra el motor: dos pistas convergentes alertan a la hora prevista; con 1000 ft de
   diferencia no alertan; la alerta se resuelve al separarlas; la discrepancia de nivel respeta
   tolerancia y tiempo de activación.

**Criterios de aceptación.**

- Pruebas automáticas en verde para los casos del punto 7, deterministas con la misma semilla.
- En EO-12, el STCA avisa antes de la pérdida de separación según la anticipación configurada, y la
  alerta pasa a resuelta cuando el controlador separa las aeronaves.
- En EO-08, un ascenso o descenso no autorizado dispara la alerta de nivel después del tiempo de
  activación.
- Un controlador verifica que las alertas responden a la evolución real de las aeronaves (§13
  punto 4) y que los parámetros por defecto no generan alertas innecesarias.

**Decisiones pendientes.**

- Valores por defecto de anticipación, umbrales y tolerancias, a validar con el ATC; mientras
  tanto, los provisionales de `core` y del FDP, declarados en pantalla.
- Si el STCA usa la mínima de aproximación en la final o solo la separación radar del TMA.
- Sonido de las alertas: siempre, opcional por puesto u opcional por ejercicio.

**Depende de.** N-05 (presentación) y N-06, cerrado (FDP). ATCsimS N-21, para que `core` elija la
mínima de aproximación según haya salidas; mientras no esté, el radar hace esa elección por su
cuenta y lo declara.

### N-14 · Backlog en la aplicación, con sugerencias y errores del ATC

**Cubre.** Ningún caso de uso: es el canal del ATC con el proyecto, el mismo que tiene ATCsimS en
`/backlog` (su N-09 y N-22). Sirve a las verificaciones que piden un controlador (N-05, CU-04;
N-13, §13 punto 4).

**Contexto.** El backlog del radar solo existe en `docs/BACKLOG.md`: el ATC, que valida el
simulador y no hace commits, no lo ve ni puede dejar en él una fuente, un valor o un error. En
ATCsimS ya comenta los ítems desde `/backlog` (`backlogComments`). El 11 de diciembre de 2026 el
usuario pidió el backlog dentro del radar, con una caja donde el ATC deje recomendaciones,
sugerencias y errores y que se vea ahí mismo. Las reglas de Firestore viven en ATCsimS, así que la
colección nueva se declara allá (ATCsimS N-22).

**Alcance.**

1. `#/backlog`, solo para admin (rol de `users/{uid}`), con su entrada en la cabecera visible solo
   para esa cuenta: `docs/BACKLOG.md` incorporado al build y separado en ítems de Next y Maybe, con
   el cuerpo en markdown y los enlaces relativos llevados a GitHub.
2. Comentarios por ítem en `radarBacklogComments`, con la forma de `backlogComments` de ATCsimS;
   cada autor edita o borra solo lo suyo. Los de un ítem cerrado quedan en «Cerrados».
3. Sección «Sugerencias y errores» (`itemId: 'general'`), primera del índice y abierta al entrar:
   cada entrada lleva su tipo (recomendación, sugerencia o error), elegido al escribirla.
4. Textos en español e inglés; el cuerpo de los ítems queda en español y la pantalla lo avisa.
5. `tools/backlog-comments.mjs` (solo lectura) y la skill `backlog` dicen cuándo leerlos.
6. Pruebas de la separación, la agrupación y la pantalla, y de las reglas contra el emulador.

**Criterios de aceptación.**

- Con el `firestore.rules` de ATCsimS publicado, el ATC entra con su cuenta admin, deja una entrada
  de cada tipo y un comentario en un ítem, y los ve después de recargar.
- Una cuenta sin rol admin no ve la entrada «Backlog» ni puede leer la colección.
- `node tools/backlog-comments.mjs` muestra lo que dejó el ATC, con el tipo de cada entrada.

**Avance.** El 11 de diciembre de 2026 quedaron hechos los seis puntos del alcance: pruebas
unitarias y del emulador en verde con el `firestore.rules` local de ATCsimS. Falta publicar ese
archivo en Consola Firebase › Firestore › Reglas y que el ATC deje las primeras entradas.

**Depende de.** ATCsimS N-22 (regla de `radarBacklogComments`, publicada en la consola).

### N-15 · Pantalla completa de la posición radar

**Cubre.** CU-01, CU-06 (visualización); RNF-06, RNF-15.

**Contexto.** La posición ocupa toda la ventana bajo la cabecera de la aplicación (`FULL_SCREEN` en
`apps/radar/src/App.tsx`), pero la cabecera, la barra del navegador y la advertencia de finalidad
formativa se llevan unos 150 px de alto: en el portátil de 1366×768 de RNF-06 eso es la quinta parte
de la pantalla, que al scope le hace falta. El usuario pidió el 17 de diciembre de 2026 que el radar
pase a pantalla completa al comenzar una simulación.

**Alcance.**

1. `apps/radar/src/lib/fullscreen.ts`: la pantalla completa del navegador sobre el elemento de la
   posición, no sobre el documento, para que al dejarla el navegador salga solo; preferencia
   «pantalla completa al comenzar» en `localStorage` con el prefijo `radar.`.
2. La posición la pide al montarse si la preferencia lo dice y el navegador conserva el gesto que
   comenzó el ejercicio; si lo rechaza, el modo queda apagado sin avisar.
3. Botón de la barra para entrar y salir en cualquier momento, que guarda la elección; Esc sale sin
   cambiarla, porque es la salida del ejercicio en curso.
4. Mientras dura, la advertencia de finalidad formativa va dentro de la posición: la cabecera de la
   aplicación queda fuera de la pantalla (RNF-15).
5. Casilla en la preparación del ejercicio, junto a «Comenzar el ejercicio», en español e inglés.

**Criterios de aceptación.**

- Al comenzar un ejercicio con la casilla marcada, el scope, la barra y el panel ocupan toda la
  pantalla, y la advertencia de finalidad formativa sigue visible.
- Al terminar el ejercicio, volver a la preparación o cerrar la sesión del puesto, el navegador sale
  de la pantalla completa sin que la aplicación se lo pida.
- Pruebas automáticas en Firefox del modo y de la preferencia, con la API del navegador sustituida.
- Verificado a mano en 1920×1080 y en el portátil de 1366×768, en Chrome y en Firefox.

**Decisiones pendientes.**

- Si la preferencia viene encendida de fábrica. Hoy sí: un ejercicio que comienza entra en pantalla
  completa mientras no se apague la casilla.

**Avance.** Hechos los cinco puntos del alcance. `test/fullscreen.browser.test.tsx` cubre el tercer
criterio en Firefox: la posición la pide al montarse con la preferencia encendida y muestra la
advertencia dentro, no la pide sin la preferencia ni sin el gesto del usuario, el botón de la barra
entra y sale, y la casilla de la preparación guarda la elección. Los dos primeros criterios y el
cuarto piden mirarlos en pantalla.

### N-16 · Nivel de entrada de las llegadas de un ejercicio de ATCsimS

**Cubre.** CU-10, CU-13, CU-16; EO-11.

**Contexto.** Error informado por el ATC el 17 de diciembre de 2026: un ejercicio guardado del banco
de ATCsimS tiene una llegada a FL240 y, al comenzar la simulación, la aeronave aparece a 10000 ft y
nivelada.

Las dos cifras son datos distintos del mismo vuelo. FL240 es el **nivel de crucero**
(`cruiseLevelFt`), el que eligió el instructor; 10000 ft es el **nivel al cruzar el primer fix de la
STAR** que calculó ATCsimS (`legs[0].levelFt`). Al importar un escenario, el radar toma el segundo
para las llegadas y los sobrevuelos, y el de crucero solo para las salidas (`fromScenario` en
`apps/radar/src/world/exercise.ts`). Con ese nivel nace la aeronave, sin `targetAltFt`, o sea
nivelada (`placeFlights`: `pressureAltFt = flight.levelFt`), y el plan se crea con
`requestedLevelFt` y `clearedLevelFt` en el mismo valor, así que el FDP la da por autorizada ahí y
tampoco hay discrepancia de nivel que mirar.

El 10000 lo calcula `computeFlightPlan` de `core`: el primer fix del perfil queda en
`clamp(cruiseLevelFt, bounds[0])`, y el techo de ese fix es el menor entre su `maxAltFt` publicado
en la planilla y la «descent gate», que es el nivel más bajo de la tabla de performance cuya fila
menciona ese fix (`arrivalProfile`, `boundsAt` y `descentGates` en `core`). Es correcto para el
ejercicio de fichas, que pregunta a qué nivel cruza cada fix, y es lo contrario de lo que necesita
una posición radar: el descenso lo autoriza el controlador (CU-10), así que una llegada entra al TMA
a su nivel de crucero y baja cuando se lo instruyan. Hoy entra ya descendida y el ejercicio se queda
sin trabajo vertical.

Además queda a medias: el radar aplica la restricción del primer fix y ninguna de las siguientes,
porque las ventanas de altitud de los procedimientos son M-02, en Maybe.

**Alcance.**

1. Una llegada o un sobrevuelo importado de ATCsimS entra a su nivel de crucero, el que eligió el
   instructor; la salida sigue subiendo hasta ese mismo nivel, como hasta ahora.
2. El plan nace autorizado a ese nivel (`requestedLevelFt` y `clearedLevelFt`), para que la
   discrepancia de nivel del FDP mida contra lo que el controlador autorizó.
3. Si el perfil de ATCsimS recortaba el nivel del primer fix, se declara como supuesto junto al
   vuelo, con el fix y el valor recortado, igual que `CLIMBS_TO_REQUESTED_LEVEL` en las salidas: el
   instructor ve que en el ejercicio de fichas ese vuelo cruzaba más bajo.
4. La columna «Nivel» de la preparación muestra el nivel con el que la aeronave va a entrar.
5. Pruebas con un escenario cuyo primer fix tiene techo: la aeronave entra al nivel de crucero, el
   plan queda autorizado ahí y el supuesto aparece una sola vez.

**Criterios de aceptación.**

- Con el ejercicio del banco que informó el ATC, la llegada entra a FL240 y solo desciende cuando se
  le instruye.
- Prueba automática en verde del punto 5, determinista con la misma semilla.
- La preparación anuncia el mismo nivel que después muestra la etiqueta.

**Decisiones pendientes.**

- Si además hace falta una casilla en la preparación para entrar con el perfil de ATCsimS en vez del
  nivel de crucero. Mientras no se decida, solo el nivel de crucero.
- El tránsito del generador no cambia con este ítem: ATCsimS le asigna como nivel de crucero la
  restricción publicada del primer fix cuando existe (`entryLevelFl` de `core`), así que una llegada
  generada puede entrar igual de baja. Si eso también molesta, el cambio es del generador de
  ATCsimS y se redacta como ítem para allá.

**Depende de.** Nada. M-02 (ventanas de altitud de SID y STAR) completa el cuadro, pero este ítem no
la necesita.

---

## Maybe

Corresponde a las Etapas 2 y 3 de REQUISITOS.md §11.

### M-01 · Handover entre sectores
Transferencia de identificación, comunicaciones y control, con aceptación y rechazo (CU-11, EO-10).
Requiere los polígonos de sectores en ATCsimS (ATCsimS M-14).

### M-02 · SID, STAR y aproximaciones instrumentales
FMS que vuela los procedimientos completos (ventanas de altitud, velocidades máximas, tramos que
terminan en una altitud, puntos DME, esperas) e intercepta el ILS (CU-10, EO-11). Requiere la
geometría de esperas y aproximaciones en ATCsimS (ATCsimS M-11).

### M-04 · MSAW y enmascaramiento por terreno
Grilla de altitudes mínimas preprocesada desde Copernicus DEM, altitudes mínimas por área
(ATCsimS N-23) y, con el mismo modelo, la sombra de la cordillera en la cobertura radar (CU-12.2,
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
