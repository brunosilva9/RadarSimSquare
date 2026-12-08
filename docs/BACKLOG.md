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
3. Dependencias fijas `@brunosilva9/atcsims-core@0.1.0` y `@brunosilva9/atcsims-navdata@0.1.0`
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

**Decisiones pendientes.**

- D-04: nombre visible del producto. El repositorio es `RadarSimSquare` y los paquetes internos,
  `@atcsims-radar/*`.

**Decisiones tomadas.**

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
   EL449), N-13 (datos de vigilancia), N-14 (tipos en `core`) y N-15 (designador
   radiotelefónico).
2. Mientras se cargan, el radar funciona con lo que haya y lo informa en `#/datos` (N-01).
3. Cuando ATCsimS publique una versión de `core` con los tipos de ATCsimS N-14, actualizar la versión fija y
   retirar los tipos locales de la capa de carga.

**Criterios de aceptación.**

- Los 3 radares, SCEL y sus umbrales tienen coordenadas y elevación en Firestore.
- Los fixes de las SID y STAR de la configuración SUR tienen posición en Firestore.

**Depende de.** ATCsimS N-03, N-13, N-14 y N-15.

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

- D-09: símbolos y formato de etiqueta de referencia. Adoptada en N-05 de forma provisional: formas
  genéricas (cruz, cuadrado, cuadrado con cruz y rombo en memoria) y etiqueta de tres líneas,
  descritas en la leyenda de la pantalla; se cambian cuando el ATC describa las de la dependencia.
- D-05: fondo con MapLibre o solo mapa de video. Adoptada en N-05 de forma provisional: solo mapa
  de video.

**Depende de.** Para ver los blancos de los sensores de Santiago: coordenadas y elevación de las
antenas (N-02). Sin ellas, los sensores no se crean y la pantalla lo dice (`sensorFromRadar`).

**Avance.** Hecha la pantalla `#/individual` con los puntos 1 a 6 del alcance: `packages/scope`
arma el cuadro, la etiqueta, la vista, la medición y los rótulos sin encimarse, y lo dibuja con
PixiJS cargado bajo demanda; la sesión corre en un Web Worker y manda solo lo observado y lo
autorizado. Con ella se hizo la parte de pantalla de N-06. Límites de hoy:

- La base no tiene antenas: la pantalla lo avisa y ofrece sensores de prueba en el centro del plano,
  declarados mientras se usan. El tránsito es de demostración, separado 5 NM, hasta N-08.
- El mapa dibuja los límites del TMA y las pistas cuando ATCsimS cargue el polígono y los umbrales
  (ATCsimS N-05 y N-13).

Criterios: las pruebas de la etiqueta están en verde. RNF-03 medido en Firefox sin GPU con 30
pistas, un mapa de 300 fixes y etiquetas (`npm run test:browser -w @atcsims-radar/scope`): 6 ms de
mediana por dibujo al hacer zoom y desplazar, sin perder cuadros. Falta medirlo a mano en el
portátil de 1366×768 y que un controlador verifique el criterio de CU-04.

### N-11 · Seguimiento de aeronaves cercanas

**Cubre.** CU-04, CU-05; EO-03.

**Contexto.** Al probar N-05 con aeronaves a menos de 1,5 NM entre sí y en distinto nivel, el
tracker de N-04 falló de dos maneras:

1. Asoció el eco primario de una aeronave sin transpondedor a la pista combinada de otra cercana.
   La aeronave solo primaria quedó sin pista propia y no apareció en pantalla.
2. Con ese eco ajeno, la pista combinada de otra aeronave (código 5115) perdió su velocidad, pasó a
   memoria y el modo A siguiente abrió una segunda pista con el mismo código. Las dos convivieron
   unos 15 s, hasta que la primera se dio de baja.

Es el caso normal de una espera o de dos tránsitos que se cruzan con separación vertical. Se
reproduce con el escenario de `apps/radar/test/session.browser.test.ts` si se quita la separación
del tránsito de demostración (`DEMO_SPACING_NM`): las aeronaves D04, D06 y D12 quedan a 1,2 NM.

**Alcance.**

1. Pruebas en `rdp` con dos y tres aeronaves a menos de 1 NM en distinto nivel, una sin
   transpondedor, durante varios barridos, con ruido y sin él.
2. Asociación del plot primario que no corrompa una pista combinada con el eco de otra aeronave, y
   que deje a la aeronave solo primaria con su propia pista.
3. Un plot secundario con el código o la dirección de modo S de una pista viva no abre una pista
   nueva con el mismo código.
4. Prueba de referencia actualizada si cambia el resumen, verificada también en Firefox.

**Criterios de aceptación.**

- Cada aeronave cercana conserva su pista y su símbolo durante toda la prueba.
- No aparecen pistas duplicadas por el eco primario de otra aeronave.

### N-07 · Instrucciones desde la etiqueta y comunicaciones con voz

**Cubre.** CU-09, CU-10, CU-14 (texto y colación por voz); §19 nivel 1; RNF-13.

**Contexto.** El controlador trabaja sobre la etiqueta y el piloto contesta con voz (PLAN.md §4.8).

**Alcance.**

1. Instrucciones de rumbo, viraje relativo, nivel, velocidad, directo, código, IDENT y contacto
   desde la etiqueta (clic y teclado) y por una línea de órdenes compacta con ayuda en pantalla.
2. `packages/comms`: plantillas de fraseología ES/EN como datos versionados, números dichos como en
   radio, indicativo con designador radiotelefónico cuando exista.
3. Colación del piloto con Web Speech API y efecto de radio (Web Audio API); idioma por ejercicio y
   por usuario.
4. Registro de instrucciones y colaciones como eventos.

**Criterios de aceptación.**

- Una instrucción de rumbo dada en la etiqueta se oye colacionada en español y, cambiando el idioma,
  en inglés.
- Pruebas del parser y de las plantillas en verde.
- Criterio 8 de REQUISITOS.md §10.

**Decisiones pendientes.**

- D-06: fraseología de referencia y quién la valida.
- D-08: dónde viven las plantillas (recomendación: en el repo durante la etapa 1).

**Depende de.** N-05.

### N-08 · Modo individual jugable

**Cubre.** CU-15 (piloto automático), CU-16 (básico), CU-17 (registro); §20.4; criterios 11 y 12
de §10.

**Contexto.** Es el primer entregable completo: un alumno controla un ejercicio en su navegador, sin
pseudopiloto ni instructor y sin escribir en la base hasta el final (PLAN.md §2 y §3, hito H6).

**Alcance.**

1. Ruta `#/individual`: elegir el tránsito (generado con `generateTraffic`, abierto desde un enlace
   o importado de `scenarios` si el usuario es instructor) y la semilla.
2. Conversión de cada `Flight` en plan de vuelo y posición inicial; los vuelos que no se pueden
   ubicar se listan con el motivo.
3. Pausa, reanudación y velocidad ×1, ×2 y ×4.
4. Al cerrar, `radarRuns` con escenario, base usada, semilla, versión del motor, eventos y resumen.
5. Reproducir el registro desde el inicio, con el mismo estado final (base para M-08).
6. Bloque de reglas de `radarRuns` (anexo B de PLAN.md) entregado al usuario.

**Criterios de aceptación.**

- Un ejercicio de 30 minutos con 12 aeronaves se juega de principio a fin sin escrituras intermedias.
- Repetir el registro da el mismo estado final que la sesión (criterio 12).

**Depende de.** N-05, N-07.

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
5. Bloque completo de reglas (anexo B de PLAN.md) y rol `pseudopiloto` ajustados para ATCsimS
   N-16, probados con el emulador de Firestore.

**Criterios de aceptación.**

- Tres navegadores (controlador, pseudopiloto e instructor) ven el mismo tránsito durante 30 minutos.
- Una sesión de una hora con 20 aeronaves queda bajo 500 escrituras en Firestore.
- El 95 % de los eventos llega a los demás puestos en menos de 1 s.

**Decisiones pendientes.**

- D-01 queda confirmada o se revisa según la latencia medida.

**Depende de.** N-08; ATCsimS N-16.

### N-10 · Dependencias con avisos de seguridad

**Cubre.** RNF-14; la decisión de N-01 de usar las mismas versiones mayores que ATCsimS.

**Contexto.** El 8 de diciembre de 2026, `npm audit` reporta 8 avisos. Cuatro vienen de vitest 3.2.7:
2 críticos por `tinypool` y dos moderados por `@vitest/mocker`, uno de ellos a través de
`@vitest/browser` (la prueba de referencia en Firefox). Se corrigen en vitest 4.1.12, pero vitest
solo corre las pruebas y no llega al sitio. Los otros cuatro son altos y vienen de
`@grpc/grpc-js`, que `@firebase/firestore` fija en `~1.9.0` hasta `firebase` 13.4.0, la última
versión. Esos no tienen arreglo, no entran en el bundle del navegador y los avisos son del lado
servidor. ATCsimS registró el mismo problema en ATCsimS N-17.

**Alcance.**

1. Subir vitest y `@vitest/browser` a la misma versión mayor que elija ATCsimS N-17.
2. Verificar `typecheck`, `test` y `build`.

**Criterios de aceptación.**

- `npm audit` solo reporta la cadena de `@grpc/grpc-js` que trae `firebase`.

**Depende de.** ATCsimS N-17, para mantener las mismas versiones mayores.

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
