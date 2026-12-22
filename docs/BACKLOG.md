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
- Un ítem de Next se describe con estado, contexto, alcance, criterios de aceptación y decisiones
  pendientes. Un ítem de Maybe basta con el problema y el valor esperado.
- **Estado** abre cada ítem de Next y dice si se puede empezar: «Listo» (nada lo bloquea), «Listo en
  parte» (algunos puntos del alcance esperan un dato o una decisión, y dice cuáles) o «En
  verificación» (el código está hecho y falta comprobarlo en pantalla o con el ATC, y dice qué).
  Se actualiza en el mismo commit que cambia lo que dice. Los ítems de Maybe no lo llevan: no están
  comprometidos. El cuadro completo sale con
  `grep -n "^### \|^\*\*Estado" docs/BACKLOG.md`.
- Al cerrar un ítem se elimina de este archivo y se cita su identificador en el mensaje del commit
  que lo completa, que es donde queda el registro.
- Un ítem de ATCsimS se cita con prefijo: `ATCsimS N-xx`. El anexo A de PLAN.md lista los que pidió
  el radar y en qué ítem propio los necesita.

---

## Next

Corresponde a la Etapa 1 de REQUISITOS.md §11: simulador radar funcional básico. Hitos H1 a H7 de
PLAN.md §3.

### N-01 · Estructura del repositorio y conexión con ATCsimS

**Estado.** En verificación — los ocho puntos del alcance están hechos y CI publica en Pages; falta
entrar con una cuenta de ATCsimS y mirar «Datos» en tema claro y oscuro.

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
- La pantalla de faltantes nombra cada registro que le falta al radar. Los casos con los que se
  escribió —54 fixes sin coordenadas, 3 radares sin antena, DEP, TEGEB2 y TOY— ya no existen: el ATC
  los corrigió entre el 11 y el 20 de diciembre de 2026, así que el criterio se comprueba contra lo
  que falte el día de la revisión.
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
Packages, pasan `typecheck`, `test` y `build` en el repositorio. Los 6 secrets `VITE_FIREBASE_*`
están cargados, CI publica en Pages desde GitHub Actions instalando los paquetes con el token del
propio workflow. Falta entrar con un usuario de ATCsimS para revisar «Datos» en tema claro y oscuro.

**Estado de la base el 2026-12-20**, leído con la credencial de administrador y pasado por la misma
función de faltantes de la pantalla. Lo que la aplicación reporta hoy:

| Faltante | 2026-12-08 | 2026-12-20 |
|---|---|---|
| Antenas sin posición | 3 | 0 |
| SCEL sin coordenadas | sí | no, y con variación magnética 0,9° |
| Fixes sin coordenadas | 54 de 376 | 0 |
| Coordenadas imposibles | DEP, TEGEB2, TOY | 35, **todas correctas**: ver M-16 |
| Pistas sin umbral | 4 | 0 |
| Polígono del TMA | falta | falta (ATCsimS N-05) |
| Operadores sin designador | 36 de 37 | 0 |

Con eso se cumplieron los dos criterios de N-02, que esta entrega cerró. Lo que sigue abierto fuera
de este repositorio es el polígono del TMA (ATCsimS N-05) y los cinco operadores que no existen
—FAU, LAP, QTR, THY y UPS, de ATCsimS N-15—, que no son teóricos: ocho vuelos de `sampleFlights` y
de los escenarios los usan, y esos indicativos se dicen deletreados letra por letra.

### N-05 · Presentación radar básica

**Estado.** En verificación — la pantalla está hecha y RNF-03 medido en Firefox; faltan la revisión
de un controlador (CU-04) y la medición a mano en el portátil de 1366×768.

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

**Depende de.** Nada. Las coordenadas y la elevación de las tres antenas están en la base desde el
2026-12-11 (ATCsimS N-13, comprobado en Firestore el 2026-12-17), así que los sensores de Santiago
se arman con datos reales; sin ellas la pantalla lo avisa y ofrece sensores de prueba
(`sensorFromRadar`).

**Avance.** Hecha la pantalla `#/individual` con los puntos 1 a 6 del alcance: `packages/scope`
arma el cuadro, la etiqueta, la vista, la medición y los rótulos sin encimarse, y lo dibuja con
PixiJS cargado bajo demanda; la sesión corre en un Web Worker y manda solo lo observado y lo
autorizado. Con ella se hizo la parte de pantalla de N-06. Límites de hoy:

- Los sensores de prueba en el centro del plano, declarados mientras se usan, quedan de respaldo
  para cuando falte una antena; con la base de hoy la posición arma los tres sensores reales y falta
  verlo en pantalla. El tránsito de demostración, separado 5 NM, queda como opción de la preparación
  para revisar los símbolos; el del generador llegó con N-08.
- Las cuatro pistas tienen umbral desde el 2026-12-11 (ATCsimS N-13); el mapa dibujará los límites
  del TMA cuando ATCsimS cargue el polígono (ATCsimS N-05).

Criterios: las pruebas de la etiqueta están en verde. RNF-03 medido en Firefox sin GPU con 30
pistas, un mapa de 300 fixes y etiquetas (`npm run test:browser -w @atcsims-radar/scope`): 6 ms de
mediana por dibujo al hacer zoom y desplazar, sin perder cuadros. Falta medirlo a mano en el
portátil de 1366×768 y que un controlador verifique el criterio de CU-04.

### N-09 · Sesiones multipuesto por eventos

**Estado.** En verificación — los cinco puntos están hechos y el panel del instructor mide los
criterios; falta la corrida de 30 minutos con tres navegadores y anotar las cifras.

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

**Estado.** En verificación — el cálculo, el dibujo, el puesto y las pruebas automáticas están
hechos; queda media parte del punto 6, el registro de alertas del puesto de instructor para el
debriefing, y los dos criterios que necesitan al ATC: que verifique en pantalla EO-12 y EO-08 y que
confirme que los valores por defecto no generan alertas innecesarias.

**Cubre.** CU-12.1, CU-12.4, CU-12.5 (STCA predictivo); EO-07, EO-08, EO-12; §13 punto 4.

**Contexto.** El radar no tiene ninguna red de seguridad: dos pistas pueden perder la separación sin
que la pantalla lo avise. Lo único parecido es la discrepancia de nivel del FDP (N-06, cerrado):
`levelDiscrepancy` compara el modo C con el nivel autorizado llevado a altitud de presión con el
QNH, tolera 300 ft (`LEVEL_TOLERANCE_FT`), calla los primeros 30 s después de la autorización
(`CLEARANCE_GRACE_S`) y separa la aeronave que se quedó fuera del nivel (`NOT_AT_LEVEL`) de la que
se aleja (`MOVING_AWAY`); se ve resaltada en la etiqueta y en el panel de la pista. Le falta para
ser una alerta: valores configurables, decir si el ascenso o el descenso no autorizado va hacia
arriba o hacia abajo, estados propios y tiempo de activación aparte del margen de la autorización.
El usuario pasó el ítem a Next el 2026-12-11.

Lo comprobado en el código y en la base el 18 de diciembre de 2026, antes de empezar:

- No hay nada escrito: `packages/rdp/src` no tiene `safety`. El parpadeo rojo de alerta tampoco
  existe; `packages/scope/src/pulse.ts` es el pulso del blanco con IDENT, hecho a propósito con una
  curva suave «para que no se confunda con el rojo parpadeante de una alerta» (D-09). El dibujo sí
  tiene ya su bucle de animación donde colgarlo.
- La pista trae lo que el cálculo necesita: posición filtrada, velocidad sobre el suelo en
  componentes, modo C y los modos C de los últimos 20 s, y `trackPositionAt` ya extrapola en línea
  recta. Falta el régimen vertical en ft/min, que `verticalTrend` calcula y descarta al devolver
  solo la tendencia.
- La geometría cabe en la regla del motor determinista: las distancias se miden con `Math.sqrt`,
  como en el resto de `rdp`; `Math.hypot` y el `distanceNm` de `core` quedan fuera.
- Las 12 mínimas que cargó el ATC son de 17L y 35R, las dos cabeceras de la pista que recibe las
  llegadas en cada configuración (35L no tiene aproximaciones publicadas). **Seis están en minutos**
  y no en millas: son exactamente las que no tienen SIVIGATS. Las seis en millas son las de
  SIVIGATS: 17L, 5 NM sin salidas y 9 con salidas, 15 y 20 con LVP; 35R, 5 y 9.
- El ejercicio del radar no sabe si hay SIVIGATS, LVP o salidas: `detectOptions` los fija en
  `sivigats: false, lvp: false` (`apps/radar/src/world/generator.ts`) y no hay estado para ellos en
  ninguna parte. Con eso, la fila que corresponde hoy está en minutos, y un STCA que mide distancias
  no puede aplicarla. **Corregido el 2026-12-20:** esto vale para el tránsito generado, no para un
  ejercicio importado, cuyo documento sí trae `sivigats`, `runwayInUse` y `weather.lvp` (M-14). Lo
  que falta es leerlos, no que existan.
- `approachMinimum` de `core` 0.3.0 elige por pista, SIVIGATS y LVP sin mirar «con salidas», y se
  queda con la primera fila que coincide: por el orden de los identificadores de la base, la de sin
  salidas (ATCsimS N-21).
- `runwayInUse` devuelve la primera pista de la configuración, que en NORTE es 35L, y las mínimas y
  las aproximaciones son de 35R. Eso ya afecta hoy a la planilla del ejercicio, antes que al STCA.
- El registro de la corrida guarda lo que entra al motor y no lo que sale (`run.ts`): una alerta es
  resultado del cálculo y vuelve a producirse sola al repetir, así que no se guarda como evento. Los
  avisos tienen su propio canal (`Notices`), que la vuelta atrás recorta.

ATCsimS tiene su propia detección de conflictos (`detectConflicts` en `core`), revisada el
2026-12-11 con los datos de Firestore: funciona, pero compara horas de paso fix por fix, como la
planilla del instructor, y no sirve para el radar, que necesita posiciones y predicción. Fuera de la
aproximación, las mínimas de `core` siguen siendo provisionales de OACI: 5 NM de separación radar en
el TMA y 1000 ft verticales (`PROVISIONAL_RADAR`, `PROVISIONAL_VERTICAL_FT`, P-03); las de la
dependencia son ATCsimS M-06, en Maybe. Y un conflicto entre dos rutas que se cruzan sin un fix
común solo lo ve un cálculo geométrico como el del STCA.

**Alcance.**

1. `rdp/safety`: STCA sobre las pistas del sistema, nunca sobre la posición verdadera (§12-A),
   con dos condiciones: pérdida actual (distancia horizontal y vertical bajo los umbrales) y
   pérdida prevista dentro del tiempo de anticipación, por extrapolación lineal de la velocidad y
   el régimen vertical de cada pista. Reutiliza `trackPositionAt` y necesita el régimen vertical en
   ft/min, que `rdp` pasa a exponer.
2. Umbrales por zona: dentro del TMA, la separación radar; vertical, 1000 ft. La mínima de
   aproximación de `separation` se usa solo cuando el ejercicio puede decir SIVIGATS, LVP y salidas
   y la fila que corresponde está en millas; mientras tanto, y siempre que esté en minutos o falte
   la pista, se mide con la separación radar. Cada alerta dice con qué mínima se midió, si es
   provisional y, cuando corresponda, por qué no se usó la de aproximación.
3. Estados de la alerta: prevista, activa y resuelta, con histéresis para que no parpadee en el
   límite. Las pistas involucradas parpadean en rojo —parpadeo nuevo, distinto del pulso de IDENT— y
   una línea las une; lista de alertas activas y resueltas; sonido opcional.
4. Alerta de discrepancia de nivel (CU-12.4): la discrepancia del FDP pasa a ser una alerta con
   tolerancia y tiempo de activación configurables, que distingue el ascenso del descenso no
   autorizado.
5. Parámetros del instructor por ejercicio: activar cada alerta, anticipación, umbrales y
   tolerancias, y pares excluidos (por ejemplo, en formación). Son entrada del motor, así que viajan
   en `SessionSetup`, con el ejercicio, con el registro y con la sesión multipuesto.
6. Cada alerta y su resolución salen por el canal de avisos de la sesión, no por el registro: al
   repetir se regeneran en los mismos pasos. El puesto de instructor las lista para el debriefing
   (CU-17).
7. Pruebas contra el motor: dos pistas convergentes alertan a la hora prevista; con 1000 ft de
   diferencia no alertan; la alerta se resuelve al separarlas; la discrepancia de nivel respeta
   tolerancia y tiempo de activación; una mínima en minutos no se usa como distancia y la alerta lo
   declara.

**Criterios de aceptación.**

- Pruebas automáticas en verde para los casos del punto 7, deterministas con la misma semilla.
- En EO-12, el STCA avisa antes de la pérdida de separación según la anticipación configurada, y la
  alerta pasa a resuelta cuando el controlador separa las aeronaves.
- En EO-08, un ascenso o descenso no autorizado dispara la alerta de nivel después del tiempo de
  activación, y la alerta dice en qué sentido.
- Ninguna alerta se guarda en `radarRuns`: repetir la corrida las vuelve a producir en los mismos
  pasos.
- Un controlador verifica que las alertas responden a la evolución real de las aeronaves (§13
  punto 4) y que los parámetros por defecto no generan alertas innecesarias.

**Decisiones pendientes.**

- Valores por defecto de anticipación, umbrales y tolerancias: adoptados de forma provisional los de
  `core` y del FDP (120 s de anticipación, 5 NM, 1000 ft, 300 ft de tolerancia y 20 s de activación),
  declarados en el panel de alertas y configurables por el instructor. Falta validarlos con el ATC:
  es uno de los criterios de aceptación.
- Si el ejercicio gana los tres interruptores que faltan —SIVIGATS, LVP y salidas— para poder usar
  las mínimas de aproximación en la final: resuelto como ítem propio, M-14, que también arregla la
  planilla y el generador. Aquí el STCA arranca con la separación radar y lo declara en el panel. El
  2026-12-20 se vio que un ejercicio importado ya trae los tres, así que M-14 es más chico de lo que
  parecía y no espera nada de ATCsimS.
- Qué pista está en uso en la configuración NORTE (`runwayInUse` dice 35L y las mínimas y
  aproximaciones del ATC son de 35R): queda en M-14, con la pregunta al ATC. No afecta a este
  cálculo, que hoy no usa las mínimas de aproximación.
- Sonido de las alertas: resuelto como opcional por puesto, encendido de fábrica, igual que el tema
  del scope (`radar.alerts.sound` en el almacenamiento local). Un ejercicio no silencia el puesto de
  otro controlador.

**Depende de.** Nada que lo bloquee: N-06 está cerrado y N-05 está implementado (lo que le queda son
verificaciones con el ATC, que no condicionan este cálculo). ATCsimS N-21 —que `core` elija la
mínima según haya salidas— hace falta recién cuando el ejercicio sepa decirlo; hasta entonces el
radar no usa esas mínimas.

**Avance.** Implementado el alcance salvo media parte del punto 6: **el puesto de instructor todavía
no tiene su lista de alertas para el debriefing** (CU-17), que es dibujar lo que `notices.safety` ya
guarda (paso, tipo y alerta). En el puesto del controlador sí queda registro: cada alerta se escribe
en el registro de comunicaciones con su hora de simulación y las aeronaves, con origen propio
(`ALERT`, «Alerta») para no confundirla con los avisos de la frecuencia, y se anotan el encendido, el
paso de prevista a activa —donde se pierde la separación de verdad— y la resolución. El resumen de
la corrida cuenta además cuántas hubo de cada tipo.

- `packages/rdp/src/safety.ts` tiene la geometría y la vida de la alerta, solo sobre las pistas del
  sistema: `probePair` resuelve a mano cuándo la distancia horizontal baja de la mínima y cuándo las
  ventanas horizontal y vertical se solapan dentro de la anticipación, con `+ − × ÷` y `Math.sqrt`.
  Sin modo C de alguna de las dos pistas la condición vertical no se aplica y la alerta lo dice
  (`verticalFt` nulo). La histéresis es la mínima por `MARGINAL_FACTOR` (1,2) para sostener lo ya
  encendido, más 10 s de retención antes de resolver.
- La alerta de nivel se arma con lo que entrega el FDP: `clearedLevels` (`packages/fdp/src/views.ts`)
  le pasa a las redes el nivel autorizado y la discrepancia por pista, de modo que `rdp` no lee el
  FDP. El tiempo de activación es propio y se suma al margen de la autorización.
- La sesión las orquesta en un cuarto paso de `stepWorld` y guarda su estado en `SessionState`, así
  que entran en el *snapshot* y en la vuelta atrás. Las alertas salen por `Notices` y no por el
  registro: el hash de referencia cambió a `0f78a1fb` y da el mismo resumen en Node y en Firefox.
- El dibujo tiene su capa de alerta entre el pulso de IDENT y las etiquetas, con un parpadeo
  cuadrado (`alertBlink`, 1 s) distinto de la curva suave del IDENT, línea entre el par, círculo en
  el blanco y recuadro en la etiqueta; respeta «reducir movimiento».
- El puesto muestra el panel de alertas vivas y resueltas, con el botón para excluir un par, la
  casilla de sonido y la nota que declara con qué mínima se midió, si es provisional y por qué no se
  usa la de aproximación. El instructor configura por ejercicio activar cada alerta, anticipación,
  umbrales, tolerancia y tiempo de activación.
- La etiqueta de una pista alertada dice `STCA` en rojo, detrás de `ID` y `DUP` y en el mismo lugar
  que ellos (decisión del usuario del 2026-12-20): el parpadeo se ve de reojo, pero la palabra se
  lee, también sin distinguir colores. Sale de `ScopeTrack.stca`, que el cuadro calcula de las
  mismas alertas, y desaparece al resolverse aunque la alerta siga unos segundos en el panel.
  Tocarlo abre el menú de rumbo, que es lo primero que se hace con un STCA. De paso, el resalte de
  discrepancia de la etiqueta pasó a usar la tolerancia del ejercicio y no la de fábrica: si el
  instructor la cambia, la etiqueta resalta lo mismo que alerta.
- **Desvío del punto 5:** los pares excluidos no pueden viajar en `SessionSetup`, porque el
  identificador de pista lo asigna el tracker durante la corrida y no existe al preparar el
  ejercicio. Se implementaron como evento `SAFETY_EXCLUDE`, que igual es entrada del motor y viaja
  con el registro y con la sesión multipuesto. El resto de los parámetros sí va en `SessionSetup`.
- Costo medido en 240 pasos con 30 aeronaves (mínimo de 40 muestras alternadas): 20 ms sin las redes,
  23 ms con las redes apagadas y 27 ms con las dos encendidas, contra el límite de 50 ms de RNF-02.
  Para eso el cálculo corre una vez por segundo de simulación y descarta pares por ejes antes de la
  raíz. La prueba de RNF-02 toma el mejor de 20 corridas en vez de 7, sin tocar el límite: con 7 el
  ruido del equipo la hacía fallar sola.

Criterios: en verde las pruebas del punto 7 y las de EO-12 y EO-08 contra el motor, sin interfaz
(`packages/rdp/test/safety.test.ts`, `packages/fdp/test/safety.test.ts`). Falta que un controlador
verifique en pantalla que las alertas siguen la evolución real de las aeronaves y que los valores por
defecto no generan alertas innecesarias.

### N-14 · Backlog en la aplicación, con sugerencias y errores del ATC

**Estado.** En verificación — los siete puntos están hechos y el canal funciona de punta a punta: el
ATC entró con su cuenta el 2026-12-18 y dejó una sugerencia en «Sugerencias y errores» y comentarios
en M-01, M-02 y N-02, que se leen desde el repositorio con `tools/backlog-comments.mjs`. Faltan las
dos mitades que nadie ha probado todavía: una entrada de tipo recomendación y otra de tipo error, y
que una cuenta sin rol admin no vea la pantalla.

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
7. `tools/backlog-comments.mjs` distingue lo que no se ha leído: guarda la fecha de la última
   lectura en un archivo local no versionado, marca «NUEVO» cada entrada creada o editada después y
   acepta `--nuevos` para ver solo esas. Sigue siendo de solo lectura: no escribe en Firestore.

**Criterios de aceptación.**

- Con el `firestore.rules` de ATCsimS publicado, el ATC entra con su cuenta admin, deja una entrada
  de cada tipo y un comentario en un ítem, y los ve después de recargar.
- Una cuenta sin rol admin no ve la entrada «Backlog» ni puede leer la colección.
- `node tools/backlog-comments.mjs` muestra lo que dejó el ATC, con el tipo de cada entrada.
- `node tools/backlog-comments.mjs --nuevos` no repite lo ya leído y vuelve a mostrar una entrada si
  el ATC la edita.

**Avance.** El 11 de diciembre de 2026 quedaron hechos los seis puntos del alcance: pruebas
unitarias y del emulador en verde con el `firestore.rules` local de ATCsimS.

El 17 de diciembre de 2026 el ATC dejó las primeras entradas con su cuenta admin, así que ese
archivo está publicado y la dependencia se cumplió: una sugerencia en «Sugerencias y errores» y un
comentario en M-01, en M-02 y en N-02, los tres atendidos en la misma entrega que cierra N-02 y
promueve M-02. El punto 7 quedó hecho el mismo día: la herramienta anota en
`tools/.backlog-comments-read.json` el `updatedAt` de cada entrada leída, marca «NUEVO» lo que no
estaba o el ATC editó después, acepta `--nuevos` y `--leido`, y no mueve la marca cuando se pide un
ítem suelto. Comprobado contra la base con las cuatro entradas: primera lectura, sin novedades,
reaparición de una entrada al retroceder su marca y filtro por ítem. Faltan los dos criterios que
dependen del ATC: una entrada de cada tipo (solo dejó una sugerencia) y comprobar que una cuenta sin
rol admin no ve la pantalla.

**Depende de.** ATCsimS N-22 (regla de `radarBacklogComments`, publicada en la consola).

### N-15 · Pantalla completa de la posición radar

**Estado.** En verificación — los cinco puntos están hechos y la prueba en Firefox cubre el tercer
criterio; falta mirarlo en 1920×1080 y en 1366×768, en Chrome y en Firefox, y decidir si la
preferencia viene encendida de fábrica.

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

**Estado.** En verificación — los cinco puntos están hechos el 22 de diciembre de 2026, con su
prueba; falta que el ATC abra en la posición radar el ejercicio que informó y vea la llegada entrar
a FL240.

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

Comprobado el 2026-12-20 corriendo `computeFlightPlan` de `core` sobre el ejercicio que informó el
ATC (`ej-202612041809-767b`, que él retocó ese mismo día), con los procedimientos, la performance y
las esperas de la base. Sus cinco llegadas salen a FL240 y entran así:

| Vuelo | STAR | Entra en | Nivel |
|---|---|---|---|
| LAN844 | VENTANAS1D | VTN | **10 000 ft**, 14 000 por debajo del crucero |
| JAT035 | SIMOK7B | SIMOK | 24 000 ft |
| LXP284 y SKU633 | UMKAL7C | UMKAL | 24 000 ft |
| AFR406 | ASIMO7D | ASIMO | **25 000 ft**, 1 000 por encima del crucero |

O sea que el error se reproduce hoy en una de las cinco: por VTN la ventana publicada es 10000/24000
y la «descent gate» de la tabla de performance manda, así que el primer fix queda en 10000. Por UMKAL
(24000/24000) y por SIMOK (sin mínimo) la llegada nace a FL240, como corresponde.

El cálculo destapó además un caso que este ítem no contemplaba: **ASIMO7D publica 25000/25000, por
encima del nivel de crucero que eligió el instructor**, y el perfil deja la aeronave 1000 ft más
arriba de lo que él pidió. Hay que decidir qué gana cuando la ventana está por encima del crucero.

Además queda a medias: el radar aplica la restricción del primer fix y ninguna de las siguientes.
Las ventanas de altitud de los procedimientos las vuela N-17 (M-02).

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

**Hecho.** `fromScenario` (`apps/radar/src/world/exercise.ts`) toma el nivel de crucero para todos
los vuelos y guarda aparte, en `profileEntry`, el fix y el nivel del perfil cuando difieren. Al
ubicar el vuelo se declara el supuesto `ENTERS_AT_CRUISE_LEVEL`, con el nivel en pies hasta la
altitud de transición y en nivel de vuelo encima: «entra a su nivel de crucero y baja cuando se le
autorice; en las fichas de ATCsimS cruzaba VTN 10000 ft». La columna «Nivel» de la preparación ya
mostraba `levelFt`, que ahora es el de crucero, igual que el nivel autorizado de la etiqueta.

**Decisiones.** Se aplicaron las propuestas el 22 de diciembre de 2026, a confirmar por el ATC al
verificar:

- Sin casilla en la preparación para entrar con el perfil de ATCsimS: solo el nivel de crucero.
- Con la ventana del primer fix **por encima** del crucero (ASIMO7D, 25000/25000 con FL240), entra a
  su crucero igual y se declara el supuesto: subirla a cumplir una ventana que nadie le autorizó
  sería inventar una autorización.

**Pendiente fuera de este ítem.**

- El tránsito del generador no cambia con este ítem: ATCsimS le asigna como nivel de crucero la
  restricción publicada del primer fix cuando existe (`entryLevelFl` de `core`), así que una llegada
  generada puede entrar igual de baja. Si eso también molesta, el cambio es del generador de
  ATCsimS y se redacta como ítem para allá.

**Depende de.** Nada. N-17 (M-02) completa el cuadro, pero este ítem no la necesita. Conviene hacerlo
primero: N-17 parte del nivel con el que la aeronave entra.

### N-17 (M-02) · SID, STAR y aproximaciones instrumentales

**Estado.** Listo en parte — los puntos 1, 2, 3, 6 y 7 se pueden hacer con los 22 procedimientos de
la base; el punto 5 espera la geometría de las aproximaciones (ATCsimS M-11, todavía en Maybe allá)
y el 4 pasó a N-21. Antes de escribir código hay que decidir con el ATC si la aeronave desciende sola
por la STAR.

**Cubre.** CU-10, CU-13; EO-11 de REQUISITOS.md.

**Contexto.** Decisión del usuario del 17 de diciembre de 2026, a partir del comentario del ATC en
M-02: «modificadas las SIDs y Stars con los niveles minimos de cruce, pasar a NEXT». Con eso llegó el
dato que faltaba: los 22 procedimientos SUR traen ventana de altitud en sus tramos (comprobado en
Firestore el 2026-12-17; en UMKAL7C, por ejemplo, UMKAL 24000/24000, LOSAN 18000, EL449 14000/17000,
SAFEL 11000, UGOLA 8000, EL220 7000, PUMAR 6500 y TEGEB 5000/8000).

Hoy el motor vuela solo la ruta lateral: `AircraftState.route` es una lista de fixes y
`dynamics.ts` pasa al siguiente al cruzarlo. No hay ventanas de altitud, ni velocidades máximas, ni
tramos que terminan en una altitud, ni esperas, ni intercepción del ILS
(`packages/sim/src/instructions.ts`). El nivel que ATCsimS calculó para cada fix solo se usa al
nacer la aeronave, y desde N-16 ni eso: la llegada entra a su crucero.

Lo que la base ya tiene, comprobado el 2026-12-17 y otra vez el 2026-12-20 (sin cambios, salvo que el
ATC retocó VENTANAS1D): 22 procedimientos, 14 SID y 8 STAR, **todos de 17L y configuración SUR**, o
sea que un ejercicio en NORTE no tiene procedimiento ninguno; 145 tramos, 106 con `minAltFt`, 40 con
`maxAltFt` y 18 con `maxSpeedKt`; nueve
esperas (DABIT, IVANN, KADAK, MORPA, PADOP, PEFOR, TBN, TEGEB, UGOLA) con nivel inferior, superior y
`mclFt`, pero sin geometría —rumbo de acercamiento, sentido del viraje, tiempo o distancia del
tramo—; nueve aproximaciones con tipo, IAF, DA/MDA y pista, sin geometría del tramo final; y un
punto de altitud, 4000FT de la SID DONTI5B, con `type: 'ALTITUDE_POINT'` y posición calculada. Las
pistas 17L y 17R tienen umbral, rumbo magnético e ILS, así que la intercepción del localizador se
arma con lo que hay.

**Alcance.**

1. El plan lleva las restricciones de cada fix (altitud mínima y máxima, velocidad máxima) y el
   piloto las cumple mientras vuela el procedimiento, sin que el controlador las repita. Una
   autorización del controlador manda sobre la restricción (CU-10) y queda registrada como tal.
2. Tramos que terminan en una altitud: el viraje ocurre al alcanzarla, no al cruzar una posición
   (4000FT en DONTI5B).
3. Velocidades máximas publicadas, en los tramos que las traen.
4. Esperas: pasaron a N-21 el 22 de diciembre de 2026, para hacerlas sin esperar el resto.
5. Aproximación: autorización, intercepción del localizador de 17L y 17R con el umbral y el rumbo
   magnético de la base, descenso por la senda y entrega a torre.
6. El scope muestra el procedimiento activo de cada vuelo y sus restricciones; las capas SID y STAR
   ya existen.
7. Pruebas contra el motor, deterministas: un vuelo por la STAR cruza cada fix dentro de su ventana,
   una autorización del controlador la levanta y la intercepción del ILS queda dentro de los
   límites.

**Criterios de aceptación.**

- Una llegada autorizada a volar la STAR cruza cada fix dentro de la ventana publicada, con prueba
  automática contra el motor y la misma semilla.
- Una autorización de nivel del controlador prevalece sobre la ventana y el vuelo la sigue.
- La aeronave autorizada a la aproximación intercepta el localizador y desciende por la senda hasta
  la entrega a torre.
- El ATC verifica en pantalla que el procedimiento se vuela como en la dependencia.

**Decisiones pendientes.**

- Si la aeronave desciende sola por la STAR o solo cuando el controlador la autoriza. Propuesta: lo
  segundo, que es lo real en una posición radar («descienda por la llegada»); las ventanas limitan
  el descenso autorizado, no lo inician. Es la decisión que más cambia el ejercicio y conviene
  tomarla con el ATC antes de escribir código.
- Velocidades máximas: solo 18 de 145 tramos las traen. Si el ATC las quiere completas, el dato se
  carga en el `/admin` de ATCsimS y se redacta como ítem para allá.

**Depende de.** ATCsimS M-11 (geometría de las aproximaciones) para el punto 5; los puntos 1, 2, 3,
6 y 7 no la necesitan. N-16, que fija el nivel con que entra cada llegada, ya está hecho.

### N-18 · Tema claro y ajustes de presentación del scope

**Estado.** En verificación — los siete puntos del alcance están hechos, con sus pruebas en verde en
Node y en Firefox. Falta que el ATC lo mire en el proyector de la sala y la medición a mano de
RNF-03 en el portátil de 1366×768, que es la misma sesión que piden N-05 y N-15.

**Cubre.** CU-01, CU-05, CU-06; RNF-06, y el contraste mínimo de la skill `interfaz-radar`.

**Contexto.** Sugerencia del ATC del 17 de diciembre de 2026 en «Sugerencias y errores»: «Mejorar
contraste u opción dia/noche para el caso de que se utilice un proyector». El usuario la precisó el
mismo día: la sala proyecta en un ambiente bien iluminado, donde el scope oscuro no se lee, así que
hacen falta tema claro y oscuro y, sobre todo, que el ATC controle cómo se ve el radar —contraste,
iluminación, ancho de los trazos, tamaño de las etiquetas—, con lo elegido guardado por tema y una
vuelta a los valores de fábrica.

Hoy los tokens `--scope-*` se definen una sola vez en `apps/radar/src/styles/tokens.css`, con el
comentario «Scope: constante en ambos temas»; `ScopeView.tsx` lee la paleta con `readPalette` al
crear el scope y no la vuelve a leer; el tamaño del texto es fijo (`LABEL_FONT_PX = 13` y
`MAP_FONT_PX = 11` en `packages/scope/src/render/scope.ts`, con la fuente de mapa de bits armada una
vez a ese tamaño); los trazos se dibujan con `width: 1` y `pixelLine: true`; y `ScopeOptions`
—capas, estela, vector, etiqueta— vive en el estado de React (`RadarPosition.tsx`) sin guardarse, así
que al recargar vuelve a `DEFAULT_SCOPE_OPTIONS`.

Esto cambia una regla de la skill `interfaz-radar`: «Scope: siempre oscuro, no cambia con el tema
del sistema». La decisión del usuario del 17 de diciembre de 2026 la reemplaza: el scope tiene tema
oscuro, que sigue siendo el de fábrica, y tema claro para proyección, y el ATC ajusta el resto. La
skill se actualiza en el mismo commit que implemente el ítem.

**Alcance.**

1. Juego completo de tokens `--scope-*` del tema claro, y el scope los relee al cambiar de tema sin
   recrear la sesión ni perder el ejercicio en curso.
2. Ajustes del ATC, cada uno con su rango y su valor de fábrica: iluminación del mapa de video,
   contraste de blancos y etiquetas, ancho de los trazos y tamaño del texto de las etiquetas y de
   los rótulos del mapa.
3. Las etiquetas crecen con el tamaño elegido sin encimarse: la fuente de mapa de bits se rearma al
   cambiarlo.
4. Lo elegido se guarda en `localStorage` con el prefijo `radar.`, separado por tema, y abarca
   también las opciones de presentación que hoy se pierden al recargar (capas, estela, vector,
   etiqueta).
5. «Valores de fábrica» devuelve el tema activo a los suyos y no toca el otro.
6. Panel de ajustes en la posición, en español e inglés, con foco visible en cada control.
7. Pruebas: el contraste de cada token del tema claro, el guardado y la restauración por tema, el
   reset, y en Firefox el dibujo con el texto en su tamaño mayor sin rótulos encimados.

**Criterios de aceptación.**

- Cada token de texto del tema claro supera 4.5:1 sobre su fondo, con prueba automática, igual que
  los del oscuro.
- Recargar la página conserva tema y ajustes; cambiar de tema trae los del otro; el reset devuelve
  los de fábrica sin tocar el tema inactivo.
- Con el texto en su tamaño mayor se cumple RNF-03, medido en Firefox sin GPU.
- El ATC confirma en el proyector de la sala que distingue blancos, estelas y etiquetas.

**Decisiones tomadas.** Las dos, por el usuario, el 18 de diciembre de 2026.

- El tema del scope se elige aparte del de la aplicación, con `data-scope-theme` en la raíz: lo
  decide la sala y no el sistema operativo.
- Los ajustes son del puesto, como el resto de `ScopeOptions`: no viajan a la sesión ni cambian lo
  que calcula el motor.

**Depende de.** Nada.

**Avance.** Hechos los siete puntos el 18 de diciembre de 2026.

El tema vive en `data-scope-theme` de la raíz y el dibujo relee los tokens con `setPalette` sin
recrear la sesión: el ejercicio en curso no se pierde al cambiarlo. Los dos ajustes de color son el
mismo cálculo (`presentation.ts`): un factor que mueve el token entre el fondo y la tinta máxima del
tema, un token nuevo (`--scope-ink-max`) que es blanco en el oscuro y negro en el claro. No se hizo
con opacidad porque la opacidad se detiene en 1 y no hay forma de pedir más que el token, que es
justo lo que necesita un proyector. Los colores con significado —alerta, IDENT, advertencia,
selección y transferencia— quedan fuera del ajuste: una alerta no se puede apagar. El tamaño del
texto rearma la fuente de mapa de bits con nombre nuevo y desinstala la anterior recién cuando ya
ningún texto la usa.

Dos cosas que el ítem daba por ciertas y no lo eran:

- El criterio del contraste decía «igual que los del oscuro», pero no existía ninguna prueba de
  contraste. Ahora están los dos temas en `apps/radar/test/tokens.test.ts`, que lee `tokens.css` y
  mide cada token: 4.5:1 el texto, 3:1 lo que informa con una forma, y las líneas del mapa de video
  solo tienen que distinguirse del fondo sin competir con el texto.
- El punto 3 se cumple en lo que depende del tamaño: la caja de cada etiqueta crece con su texto y
  los rótulos del mapa siguen descartando los que se encimarían. Lo que no existe, y no existía
  antes tampoco a 13 px, es la separación automática entre las etiquetas de dos aeronaves cercanas:
  hoy se arrastran a mano (CU-06). Queda registrado como M-13.

Pruebas: el cálculo de color, el saneamiento de lo guardado y los rótulos a 19 px en
`packages/scope/test/presentation.test.ts`; el guardado por tema, el saneamiento y la falta de
`localStorage` en `apps/radar/test/scopeSettings.test.ts`; el panel, el guardado por tema y «Valores
de fábrica» en Firefox en `apps/radar/test/scopeSettings.browser.test.tsx`; y el dibujo en tema
claro con el texto en su tamaño mayor, dentro del presupuesto de RNF-03, en
`packages/scope/test/render.browser.test.ts`.

### N-19 · Registro de ítems cerrados y su lectura en la pantalla del backlog

**Estado.** Listo — nada lo bloquea.

**Cubre.** Ningún caso de uso: es el canal del ATC con el proyecto, como N-14.

**Contexto.** Al cerrar un ítem se borra de este archivo y su registro queda solo en el mensaje del
commit que lo completó («Cómo se usa»). Quien no lee el historial de git —el ATC, que valida el
simulador y no hace commits— no tiene cómo saber qué se hizo ya: en `#/backlog`, un ítem cerrado
aparece solo si dejó un comentario en él, y entonces sale sin título y sin cuerpo, como «Ítem
cerrado». El 18 de diciembre de 2026 el usuario pidió poder ver los cerrados, plegados para que no
estorben la lista de lo pendiente. Hasta hoy se completaron N-02, N-03, N-04, N-06, N-07, N-08,
N-10, N-11 y N-12, se descartó M-01 y pasaron a Next M-02 (como N-17) y M-03 (como N-13): tres
desenlaces que el registro tiene que distinguir, porque un ítem promovido no está cerrado, es el
mismo trabajo con otro número.

**Alcance.**

1. `docs/BACKLOG-CERRADO.md`: al cerrar un ítem, su cuerpo se mueve ahí tal como quedó, con la
   fecha de cierre, el commit y el desenlace, completado o descartado. Este archivo sigue teniendo
   solo lo pendiente. Un ítem promovido no va al registro: su número anterior ya está en el título
   del nuevo.
2. Los diez ítems cerrados antes de este, recuperados del historial, para que el registro empiece
   completo y no desde la mitad.
3. La pantalla separa los dos archivos y muestra «Cerrados» plegado, con la cuenta de ítems y un
   control para abrirlo. Abierto, cada ítem lleva su título, su desenlace y su fecha, y su cuerpo se
   lee como el de cualquier otro.
4. Un comentario en un ítem promovido se lee bajo su número nuevo y no como cerrado, por el
   identificador anterior del título, como ya hace `tools/backlog-comments.mjs`.
5. Esa herramienta nombra el ítem cerrado al que pertenece un comentario, en lugar de decir solo
   «(cerrado)».
6. La regla de cierre cambia donde está escrita: «Cómo se usa» de este archivo, AGENTS.md y la
   skill `backlog`.
7. Pruebas: la separación del registro de cerrados, el grupo plegado y abierto, y el comentario de
   un ítem promovido bajo su número nuevo.

**Criterios de aceptación.**

- Cerrar un ítem lo mueve al registro en el mismo commit que lo completa, y este archivo queda solo
  con Next y Maybe.
- Al entrar a `#/backlog` no se ve ningún ítem cerrado hasta abrir el grupo; abierto, están los del
  registro —hoy, nueve completados y M-01 descartado—, cada uno con su título, su fecha y su cuerpo.
- El comentario que el ATC dejó en M-02 se lee en N-17 y no en «Cerrados».
- Las pruebas del punto 7, en verde.

**Decisiones pendientes.**

- Archivo aparte o sección «Cerrados» al final de este archivo. Propuesta: archivo aparte, para que
  lo pendiente se lea de un vistazo y el archivo de trabajo no crezca sin fin.
- Cuerpo completo o resumen de cierre. Propuesta: el cuerpo completo tal como quedó, que ya está
  escrito y explica por qué se hizo así; un resumen obliga a redactarlo dos veces.
- Si la pantalla recuerda que el grupo se dejó abierto. Propuesta: no, vuelve plegado en cada
  visita, porque a esta pantalla se entra a ver lo pendiente.

**Depende de.** Nada.

### N-20 · Medición anclada entre dos pistas

**Estado.** En verificación — el código y las pruebas están hechos; falta usarlo en la posición radar
con un ejercicio en marcha y que el ATC diga si los clics son los que espera.

**Cubre.** CU-01 (medición de rumbo y distancia).

**Contexto.** La medición de rumbo y distancia se hacía solo arrastrando con el botón derecho, o con
el principal y la herramienta «Medir». Si el arrastre empezaba o terminaba sobre un blanco, la línea
lo seguía, pero había una sola medición y la reemplazaba la siguiente: para vigilar la distancia
entre dos aeronaves había que volver a trazarla cada vez. El 21 de diciembre de 2026 el usuario pidió
dejar dos aviones unidos por la medición hasta decidir quitarla, trazándola con clics: elegir un
avión con el botón principal, sacar el vector con el derecho y terminarlo en el otro; o elegir un
avión, pulsar «Medir» y elegir el otro.

**Alcance.**

1. Con una pista elegida, un clic derecho saca de ella el vector de medición, que sigue al puntero
   sin botón apretado. Sin pista elegida, el clic derecho sobre un blanco o una etiqueta la elige y
   saca el vector de ella. Con una pista elegida, el clic derecho sobre otra las une de una vez.
2. El clic siguiente, de cualquier botón, termina el vector: sobre otra pista, su blanco o su
   etiqueta, las deja unidas; en el fondo, la medición queda de la pista a ese punto. Sobre la misma
   pista de la que sale, no lo termina. Escape lo cancela.
3. «Medir» con una pista elegida saca el vector de ella y el clic siguiente lo termina; la
   herramienta no queda puesta. Sin pista elegida, sigue siendo la herramienta de arrastre.
4. Toda medición de pista a pista queda anclada, también la que se arrastra: se redibuja con cada
   barrido siguiendo a las dos, con el rumbo y la distancia a mitad de la línea. Puede haber varias;
   la misma pareja, una sola vez.
5. Una anclada se quita con un clic derecho sobre su texto; «Borrar mediciones» quita todas. Escape
   y el clic en el fondo no las tocan. La pista que deja de presentarse se lleva sus mediciones.
6. El estado de la herramienta en un módulo puro, `packages/scope/src/measureTool.ts`, con sus
   pruebas, y una prueba del dibujo en Firefox con clics reales.

**Criterios de aceptación.**

- Elegir A, clic derecho, clic en B: la línea A–B queda con su rumbo y su distancia y se mueve con
  las dos aeronaves hasta quitarla. Lo mismo con A elegido, «Medir» y clic en B.
- Una medición nueva, de arrastre o de vector, no borra las ancladas.
- Las pruebas de `measureTool.test.ts` y la de `render.browser.test.ts`, en verde.

**Decisiones pendientes.**

- Si el ATC quiere un límite de mediciones ancladas o que cada una muestre también los indicativos.
  Por ahora no hay límite y la línea lleva solo rumbo y distancia, de la primera pista a la segunda.

**Depende de.** Nada.

### N-21 · Espera sobre un fix

**Estado.** En verificación — falta que el ATC la vea en pantalla. Hecho el 22 de diciembre de 2026:

- instrucción `HOLD` en el motor, con entrada por sector, circuito, velocidad OACI y salida con
  directo, navegación propia o rumbo;
- orden en la línea (`es UGOLA`, `esi KADAK`, `esd LOSAN/177`) y pestaña «Espera» en el menú de la
  etiqueta, con los fixes de la ruta y primero los que tienen espera en la base;
- colación en español y en inglés, con «según lo publicado», «espera estándar» y el aviso de nivel
  fuera de la espera;
- aviso en el panel del pseudopiloto antes de ejecutar, y línea en el registro de comunicaciones;
- circuito en el scope, desde la autorización del FDP.

La espera publicada usa la geometría que cargue el ATC (ATCsimS N-27). Hoy la base solo tiene los
niveles: el piloto vuela la estándar y avisa si el nivel queda fuera.

**Cubre.** CU-10, CU-15.

**Contexto.** Hoy el controlador no puede dejar una aeronave en espera. Las instrucciones del motor
(`packages/sim/src/instructions.ts`) son rumbo, viraje, nivel, velocidad, directo, retomar la ruta,
código, ident y frecuencia. La espera estaba en el punto 4 de N-17, junto con las STAR y las
aproximaciones, que esperan decisiones del ATC; el 22 de diciembre de 2026 se separó aquí porque se
puede hacer ya.

Ese mismo día el ATC comentó que varios fixes tienen la espera estandarizada: un circuito a 220 kt,
con virajes a la derecha en unos y a la izquierda en otros. Los demás fixes usan la espera estándar.
La base de ATCsimS tiene 9 esperas (DABIT, IVANN, KADAK, MORPA, PADOP, PEFOR, TBN, TEGEB y UGOLA),
con niveles y sin geometría. Agregar la geometría es ATCsimS N-27, que trae como comparación los
valores de radarsimchile para 7 esperas.

radarsimchile ya vuela esperas: va al fix, elige la entrada OACI, se aleja una distancia que depende
de la velocidad y vuelve a acercarse. Sirve de referencia del comportamiento; no se copia su código.

**Alcance.**

1. Instrucción `HOLD` en `packages/sim`. Lleva el fix y, cuando el controlador los dicta, el rumbo
   de acercamiento, el sentido del viraje y el tiempo de alejamiento. La espera termina con
   `DIRECT`, `RESUME_OWN_NAVIGATION` o un rumbo.
2. La forma de la espera sale, por orden de prioridad:
   - de lo que dictó el controlador;
   - de la espera publicada en `holdings` (ATCsimS N-27), con el rumbo magnético convertido con la
     variación de SCEL;
   - si no hay ninguna de las dos, de la estándar OACI: virajes a la derecha, acercamiento por la
     derrota con que la aeronave llega al fix, 1 min de alejamiento hasta 14000 ft y 1,5 min por
     encima.

   Cuando el piloto vuela la estándar, el panel lo dice: es un supuesto, no un dato de la base.
3. Entrada según el sector OACI (directa, paralela o desplazada), por el rumbo con que la aeronave
   llega al fix.
4. Circuito con el modelo de viraje que ya tiene el motor. El tramo de alejamiento cuenta desde el
   través del fix.
5. Velocidad y nivel: al entrar, la aeronave reduce a la velocidad de espera (la publicada o la
   estándar), salvo que el controlador le haya asignado una menor. Espera en el nivel autorizado.
6. Panel del controlador y del pseudopiloto: la instrucción con un selector de fix, que muestra
   primero los que tienen espera publicada. La colación va en español y en inglés: «espera en UGOLA
   según lo publicado», «espera en LOSAN, acercamiento 177, virajes a la derecha».
7. El scope dibuja el circuito de la espera activa de cada vuelo.
8. En la sesión multipuesto, la instrucción viaja por los mismos eventos que las demás.
9. Pruebas deterministas contra el motor:
   - la entrada correcta desde cada uno de los tres sectores;
   - vueltas de la misma duración;
   - la salida con un directo;
   - la espera estándar en un fix sin espera publicada.

**Criterios de aceptación.**

- Una aeronave instruida a esperar en un fix, con espera publicada o sin ella, entra, da vueltas
  sin derivar y sale al recibir un directo. Lo comprueba una prueba automática con la misma
  semilla.
- Con la espera estándar, el panel dice que es la estándar.
- El ATC verifica en pantalla que la espera se ve y se vuela como en la dependencia.

**Decisiones.** Tomadas el 22 de diciembre de 2026:

- Velocidad: la tabla OACI (230 kt hasta 14000 ft, 240 kt hasta FL200 y 265 kt por encima), o la
  de la carta en la espera que la publique. La reducción empieza 3 min antes del fix, como en
  PANS-OPS.
- Solo sobre un fix; esperar sobre la posición actual queda fuera de esta versión.
- Si el nivel autorizado (el que tiene la aeronave o el de una autorización pendiente) queda fuera de
  los niveles publicados de la espera, el piloto lo avisa en la colación y cumple. El pseudopiloto ve
  el aviso antes de ejecutar. radarsimchile, en cambio, rechaza la espera.
- La hora prevista de nueva autorización (EFC) y el tiempo de alejamiento dictado quedan fuera de
  esta versión: el tramo es el publicado o el estándar.

**Limitaciones conocidas.**

- El scope no lee el simulador: dibuja el circuito con el acercamiento dictado, el publicado o, sin
  ninguno de los dos, la derrota de la ruta hacia el fix. Una espera estándar en un fix que no está
  en la ruta del plan, sin acercamiento dictado, no se dibuja: el piloto la vuela por la derrota con
  que llega, que el controlador no conoce de antemano.

**Depende de.** Nada para la espera estándar y la dictada. La publicada usa ATCsimS N-27 y la
versión de core que trae su tipo; el radar ya lee los campos `inboundCourseDeg`, `turn`,
`legMinutes`, `legNm` y `maxIasKt` cuando estén en Firestore.

---

## Maybe

Corresponde a las Etapas 2 y 3 de REQUISITOS.md §11.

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

### M-13 · Separación automática de las etiquetas
Las etiquetas de dos aeronaves cercanas se enciman y hay que separarlas a mano arrastrándolas
(CU-06). El scope ya descarta los rótulos del mapa que se pisarían (`placeWithoutOverlap`), pero las
etiquetas de las pistas se dibujan en su posición y nada las acomoda. Se nota más con el texto
grande del tema claro (N-18) y en el momento en que más estorba: varias aeronaves juntas en la
final. Una posición real las coloca sola y deja que el controlador corrija.

### M-14 · Lo que el ejercicio importado ya dice y el radar no usa
Revisando los dos escenarios en Firestore el 2026-12-20 se ve que el documento de ATCsimS trae más de
lo que el radar lee: `sivigats` (true en los dos), `runwayInUse` («17L», explícita y no deducida),
`weather.lvp` (false), `weather.qnhHpa` (1013) y `weather.transitionLevel` («FL110»). El radar usa
solo el nombre, la configuración, la pista para mostrarla y los vuelos.

Eso corrige la premisa con la que se escribió este ítem: **un ejercicio importado sí sabe decir
SIVIGATS, LVP y pista en uso**, así que el STCA puede medir con la mínima de aproximación que cargó
el ATC sin esperar nada —`stcaMinimum` (`apps/radar/src/world/safety.ts`) ya elige la fila por pista,
SIVIGATS, LVP y salidas, de modo que ATCsimS N-21 tampoco hace falta—, y «con salidas» se deduce de
si el ejercicio tiene algún vuelo `DEPARTURE`. Con 17L, SIVIGATS y sin salidas la fila de la base son
5 NM; con salidas, 9; con LVP, 15 y 20.

Queda entonces: pasar esos campos del escenario a la definición del ejercicio y de ahí a
`exerciseSafety`; usar el QNH y el nivel de transición del ejercicio en vez de `DEFAULT_QNH_HPA`
(1013 fijo, que hoy coincide pero cambia cada nivel reportado si el ATC arma un ejercicio con otro
QNH); y, para el **tránsito generado**, que `detectOptions` deje de fijar `sivigats: false` y
`lvp: false`, que es lo que hoy mide mal la planilla. Aparte sigue abierta la pregunta al ATC de qué
pista está en uso en NORTE: `runwayInUse(nav, configuration)` devuelve la primera de la configuración,
que es 35L, y las mínimas y aproximaciones de la base son de 35R (CU-12.1, §13 punto 4).

### M-15 · Operadores con prefijo de más de tres letras
`sayCallsign` busca el designador radiotelefónico con las tres primeras letras del indicativo, como
manda el Doc 8585, y tres filas de `operators` tienen prefijos que no son de tres letras: `FACH` y
`DGAC`, de cuatro, y `EJERCITO C`, que parece un nombre cortado. Un indicativo militar o de Estado
escrito con esos prefijos nunca encuentra su designador y la voz lo deletrea entero. Hoy no afecta a
nada que se use —ningún vuelo de `sampleFlights` ni de los dos escenarios los nombra, y `MIL` y `EST`
sí son de tres letras y funcionan—, así que importa solo cuando el ATC arme un ejercicio con tránsito
militar. Se arregla en la base, en `/admin` de ATCsimS, o aceptando prefijos más largos en la
búsqueda; lo primero es más limpio (CU-14, §19.1).

Lo otro que tenía este ítem —designadores en mayúsculas que la voz deletreaba, «LAN CHILE» como
«ele-a-ene, chile»— **lo resolvió el ATC en la base el 2026-12-20**, con la convención de que la
mayúscula marca la sigla: «Lan Chile», «Sky», «Tam», «Dap», «Fach», «Lan-ex», «Rock-Smart»,
«Ejército» y KLM como única sigla. La tabla de pronunciación que el radar había puesto esa misma
tarde se quitó en cuanto se vio la base corregida: habría pisado esos valores.

### M-16 · La pantalla «Datos» llama imposibles a 35 coordenadas correctas
`impossibleReason` compara cada coordenada contra `PLAUSIBLE_REGION`, una caja pensada para Chile
continental (lat −60 a −15, lon −115 a −60), y marca como imposible todo lo que queda fuera. El
2026-12-20, con la base ya corregida, eso son 35 registros y **ninguno está mal**: 32 son aeródromos
de destino fuera de Chile (EGLL, EDDF, KJFK, SBGR, SAEZ…), cuyo hemisferio norte la caja lee como
error de signo, y los otros tres son del propio FIR chileno —IRJ y KRILL en la Antártida, a −62 de
latitud, y SAURI en el Pacífico, a −120 de longitud, camino a Isla de Pascua—. Mientras tanto, los
errores que la caja sí cazó cuando servía (DEP, TEGEB2 y TOY) ya están corregidos, así que hoy la
pantalla solo entrega ruido y entierra el único faltante real, el polígono del TMA. Hay que decidir
la caja nueva: el FIR chileno completo, incluidas la Antártida y la Polinesia, y para los aeródromos
de destino solo las comprobaciones que delatan un error de carga —coordenada nula, latitud y longitud
cambiadas— y no la pertenencia a la región (N-01 punto 5, §21).
