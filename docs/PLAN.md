# Plan de desarrollo

**Versión:** 0.1 — 2026-12-08\
**Complementa a:** [REQUISITOS.md](REQUISITOS.md) (qué se construye) con el cómo y el orden. Lo
comprometido, con sus criterios de aceptación, está en [BACKLOG.md](BACKLOG.md); si este plan y el
backlog difieren, manda el backlog.

---

## 1. Punto de partida

Verificado el 2026-12-08 en el código de ATCsimS y en Firestore de producción (solo lectura).

**Repositorio.** Solo documentación y configuración del agente; sin commits, sin `packages/` ni
`apps/`.

**Paquetes de ATCsimS.** `@brunosilva9/atcsims-core` y `@brunosilva9/atcsims-navdata` 0.1.0 están
publicados en GitHub Packages y son públicos. De `core` el radar aprovecha:

| Sirve | No sirve o no existe |
|---|---|
| Tipos `Fix`, `Procedure`, `Runway`, `HoldingPattern`, `AircraftType`, `Flight`, `Scenario`, `Weather` | Tipos de radares, aeródromos, operadores, dependencias, aproximaciones y `tma` |
| Performance: `groundSpeedAt`, `verticalRateAt`, `profileFor`, `speedRangeOf`, `aircraftSpeedCap` | Aceleración, régimen de viraje |
| `transitionLevelFor(qnh)` | Variación magnética |
| Mínimas radar provisionales (5 NM, 1000 ft; pendientes de P-03) | Mínimas reales de la dependencia |
| `generateTraffic` para crear tránsito | `eto`, `conflicts`, `exam` (son del ejercicio de fichas) |
| `distanceNm` para mostrar distancias | Geometría determinista para el motor (rumbo, proyección, intersecciones) |

**Base de navegación.** Hay suficiente para empezar el motor y el mapa de video, no para ver blancos
reales:

- 58 de 112 fixes tienen coordenadas; en los procedimientos SUR faltan 18 de 51.
- Ninguno de los 3 radares tiene coordenadas de antena: **sin ese dato no se genera ningún blanco
  en la aplicación**.
- Ningún aeródromo tiene coordenadas, tampoco SCEL; las 4 pistas no tienen umbrales.
- Las esperas no tienen rumbo ni sentido de viraje y las aproximaciones no tienen curso final.

El detalle por colección está en REQUISITOS.md §17.1 y la lista priorizada de faltantes en §21.

**Conclusión.** El motor de vuelo, el RDP y el FDP se pueden construir y probar desde el primer día
con datos de prueba que solo existen en las pruebas. Lo que el usuario ve en la aplicación depende
de que ATCsimS cargue, como mínimo, las coordenadas de una antena y el punto de referencia de SCEL.
Ese pedido ya está en el backlog de ATCsimS (N-13; anexo A).

---

## 2. Principios del plan

1. **Primero algo jugable.** El primer entregable completo es el modo individual (un alumno, piloto
   automático, sin red): es lo que permite que el ATC valide el realismo pronto. El multipuesto
   viene después y reutiliza el mismo motor.
2. **El motor se prueba sin interfaz.** Los criterios de REQUISITOS.md §10 son pruebas de Vitest
   contra `sim`, `rdp`, `fdp` y `session`.
3. **Determinismo desde el primer commit.** Paso fijo, PRNG con semilla, matemática propia y estado
   serializable no se agregan después: cuestan poco al empezar y muchísimo al final.
4. **No inventar datos.** Lo que falta se muestra; los valores que no vienen del ATC se aíslan como
   provisionales (RNF-10, RNF-11).
5. **Lo que es de ATCsimS se pide allá.** Datos, tipos compartidos y reglas se redactan como ítems
   para ATCsimS (anexos A y B), no se parchean aquí.
6. **Referencia de género, no copia.** Del simulador de referencia se toma el tipo de experiencia,
   no su nombre, gráficos, sonidos ni textos.

---

## 3. Hitos

| Hito | Resultado que se puede mostrar | Ítems | Depende de |
|---|---|---|---|
| H0 · Datos | ATCsimS carga antenas, SCEL, umbrales y fixes SUR; el radar los lista como completos | N-02 (y ATCsimS N-03, N-13, N-14 y N-15) | ATC |
| H1 · Esqueleto | Login con la cuenta de ATCsimS y pantalla «Datos» con lo cargado y lo que falta | N-01 | — |
| H2 · Motor de vuelo | Pruebas: una aeronave vira, asciende, desciende y va directo a un fix con su performance; mismo resultado en cada repetición | N-03 | H1 |
| H3 · Vigilancia | Pruebas: plots PSR y SSR por barrido, pistas que nacen, siguen, se pierden y se recuperan; pista combinada; mismo resultado en Node y Firefox | N-04 | H2 |
| H4 · Scope | Pantalla radar con mapa de video, blancos, estela, vector, etiquetas y medición | N-05 | H3; H0 para blancos reales |
| H5 · Control | Planes de vuelo correlacionados; instrucciones desde la etiqueta y por texto; colación con voz | N-06, N-07 | H3, H4 |
| H6 · Modo individual | Un alumno controla un ejercicio completo en su navegador y guarda la corrida | N-08 | H5 |
| H7 · Multipuesto | Controlador, pseudopiloto e instructor en tres equipos ven el mismo tránsito | N-09 | H6 |

Etapas 2 y 3 de REQUISITOS.md §11 (handover, procedimientos completos, safety nets, voces
neuronales, micrófono, repetición y evaluación) quedan en Maybe hasta cerrar H6.

```
N-01 ─► N-03 ─► N-04 ─► N-05 ─┬─► N-07 ─┐
                  │           │         ├─► N-08 ─► N-09
                  └─► N-06 ───┴─────────┘
N-02 (ATCsimS) ──────────────► N-05 (blancos reales en la aplicación)
```

El camino crítico es N-01 → N-03 → N-04 → N-05 → N-07 → N-08. N-06 corre en paralelo a N-05. N-02
corre en ATCsimS desde el primer día; si las antenas no están cargadas al terminar N-04, N-05 sigue
con el mapa de video y la pantalla muestra «sin sensores: faltan coordenadas de antena».

**Primera revisión con el ATC:** al cerrar N-05. Temas: símbolos y formato de etiqueta (D-09),
ritmo de barrido, ruido de los blancos y lo que falta en el mapa.

---

## 4. Arquitectura

### 4.1. Paquetes y dependencias

```
apps/radar ──► scope ──► (tipos de vista de rdp y fdp)
     │
     ├──► comms ──► (tipo RadarInstruction de sim)
     │
     └──► session ──► fdp ──► rdp ──► sim ──► @brunosilva9/atcsims-core
```

- Las flechas son importaciones y no forman ciclos: `sim` no conoce a ningún otro paquete del
  radar, y la aplicación es la única que conoce a todos.
- `rdp` lee la verdad de `sim` a través de una vista mínima (posición, altitud de presión y
  transpondedor), solo para generar plots. El tracker y todo lo que sigue trabajan con plots.
- `scope` recibe modelos de vista ya calculados (pistas, etiquetas, alertas): no importa `sim`.
- `session` ejecuta en un Web Worker del navegador; la interfaz recibe un modelo de vista por
  barrido y nunca bloquea el hilo principal con un rehecho.

### 4.2. El paso de simulación

`dt = 0,25 s` de simulación, fijo. El instante es `paso × dt`. En cada paso, `session` hace, en este
orden:

1. Aplica los eventos de ese paso, ordenados por `(paso, autor, secuencia)`.
2. **Piloto:** cada aeronave revisa sus instrucciones pendientes; si llegó el paso de ejecutar una,
   cambia sus objetivos (rumbo, nivel, velocidad, directo, código).
3. **Dinámica:** rumbo, altitud y velocidad avanzan hacia sus objetivos con sus límites; la posición
   avanza.
4. **Sensores:** cada sensor barre su sector de este paso y genera plots de las aeronaves cuyo
   azimut cruzó (§4.6).
5. **Tracker:** actualiza las pistas con los plots de este paso, en orden de tiempo.
6. **FDP:** correlación de pistas con planes, estados y discrepancias.
7. **Avisos:** discrepancia de nivel (etapa 1); safety nets completas en la etapa 2.
8. Si algo cambió para la pantalla, publica el modelo de vista.

La velocidad de simulación (pausa, ×2, ×4) cambia cuántos pasos se ejecutan por segundo real, no el
tamaño del paso.

### 4.3. Matemática y aleatoriedad deterministas

- **`sim/detmath`:** `sin`, `cos`, `atan2`, `asin` y lo que haga falta, implementadas con reducción
  de argumento y polinomios, usando solo `+ − × ÷` y `Math.sqrt`. La precisión objetivo es 1e-12,
  más que suficiente para millas y pies. Se prueban contra `Math` en una grilla (exactitud); el
  determinismo viene de construcción.
- **PRNG:** generador de 32 bits con `Math.imul` (mulberry32 o sfc32), que es aritmética entera
  exacta. Los flujos se derivan por clave con un hash: `flujo(semilla, 'sensor', idSensor,
  idAeronave)`. Agregar una aeronave no altera los números de las demás (prueba de independencia).
- **Ruido gaussiano** con suma de uniformes (Irwin–Hall): no necesita `log` ni `cos`.
- **Una prueba revisa el código fuente** de `sim`, `rdp`, `fdp` y `session` y falla si encuentra
  `Math.random`, `Date.now`, `performance.now`, `new Date` o una función trascendente de `Math`.
- **Prueba de referencia:** un escenario fijo de 10 minutos con 3 sensores y 12 aeronaves produce un
  resumen numérico (hash FNV-1a del JSON canónico del estado) que se guarda en el repo
  (`packages/session/test/reference.test.ts`). Corre en Node en CI y en Firefox con
  `npm run test:firefox -w @atcsims-radar/session` (Vitest en modo navegador con Playwright); desde
  N-04 los dos dan el mismo valor. Un cambio del motor que mueve el resumen lo actualiza en el
  mismo commit y lo explica.

### 4.4. Geometría: plano local

- Todo el motor trabaja en un plano local en millas náuticas (x este, y norte), con proyección
  azimutal equidistante centrada en el punto de referencia de SCEL. Mientras ese punto no esté
  cargado, el centro es el promedio de los fixes del TMA con coordenadas y la pantalla «Datos» lo
  advierte.
- La proyección conserva distancias y rumbos desde el centro; entre dos puntos a 100 NM del centro
  el error es del orden de 0,1 %, irrelevante para instrucción.
- La conversión de coordenadas al plano usa `detmath` y se hace una vez, al construir el mundo de
  la sesión: también es parte del estado.
- **Rumbos:** el motor usa rumbos verdaderos. La interfaz y las instrucciones usan magnéticos con la
  variación de SCEL; sin ella, muestra verdaderos con un aviso permanente.

### 4.5. Modelo de vuelo y piloto (`sim`)

**Estado de una aeronave** (serializable, sin clases). La definición vigente está en
`packages/sim/src/aircraft.ts`; en resumen:

```ts
interface AircraftState {
  readonly id: string;                 // id del Flight o generado
  readonly callsign: string;
  readonly icaoType: string;
  readonly category: AircraftCategory;  // jet si el tipo no existe o no tiene categoría (declarado)
  readonly table: TableKey;            // tabla de performance que usa
  readonly speedCapKt: number | null;  // tope de aircraftSpeedCap
  x: number; y: number;                // NM en el plano local
  pressureAltFt: number;               // nivel real: altitud de presión (ISA)
  headingDeg: number;                  // rumbo verdadero
  tasKt: number;                       // = GS mientras no haya viento
  verticalFpm: number;
  lateral: LateralTarget;              // rumbo y sentido de viraje, directo o ruta
  readonly route: readonly string[];   // fixes con coordenadas, en orden
  routeIndex: number;
  targetAltFt: number;                 // nivel seleccionado por el piloto, no el autorizado
  speed: SpeedTarget;                  // perfil o IAS asignada
  transponder: Transponder;            // modo A, C activado, dirección y FlightID de modo S, IDENT hasta el paso n
  pilot: PilotState;                   // flujo PRNG propio e instrucciones pendientes
  assumptions: Assumption[];           // supuestos declarados, con código y detalle
}
```

El nivel autorizado vive en `fdp` (N-06) y el reportado sale del modo C en `rdp` (N-04): `sim` solo
conoce el nivel real y el que el piloto seleccionó.

**Viraje.** Régimen igual al menor entre 3°/s y el de 25° de alabeo, el criterio de PANS-OPS
(Doc 8168): `ROT = min(3, 1091 · tan 25° / TAS)` °/s. Una aeronave a 250 kt TAS vira a unos 2,0°/s
(un viraje de 90° tarda unos 44 s); por debajo de unos 170 kt TAS, a 3°/s. Sentido: el indicado o el
más corto.

**Vertical.** Régimen de la tabla de su categoría (`verticalRateAt` en jet; `climbFtPerMin` en
turbohélice y pistón). El descenso usa la misma columna mientras ATCsimS N-07 no aclare si es de
ascenso o de descenso, y se declara. La nivelación es progresiva en los últimos segundos para no
pasarse del nivel.

**Velocidad.** Sin instrucción, la aeronave vuela la GS del perfil de su nivel, limitada por su tope
(`aircraftSpeedCap`): los mismos números de ATCsimS. Una velocidad asignada es IAS y se convierte
con la razón GS/IAS de la tabla en ese nivel (D-07). Las tablas de turbohélice y pistón no traen
IAS: ahí la velocidad asignada se toma como GS y se declara. La aceleración es un valor provisional
por categoría (RNF-11).

**Altitud y QNH.** La verdad es altitud de presión. Bajo la altitud de transición (10000 ft en
`tma`), una autorización en altitud se convierte con el QNH del ejercicio (unos 27 ft por hPa,
aproximación lineal declarada). El modo C informa la altitud de presión redondeada a 100 ft; el RDP
la corrige por QNH para mostrarla bajo el nivel de transición.

**Navegación lateral, etapa 1.** Mantener rumbo, directo a un fix y seguir una ruta fix a fix (la del
plan o la del procedimiento), solo con fixes que tienen coordenadas. Un punto DME o un punto de
altitud de la ruta se salta y se declara. Las ventanas de altitud, las velocidades máximas por fix,
los tramos que terminan en una altitud, las esperas y la intercepción del ILS son de la etapa 2
(M-02).

**Piloto.** Toda instrucción del controlador pasa por el piloto, que es lo que separa el nivel
autorizado del nivel que mantiene la aeronave (CU-10):

- **Piloto automático** (modo individual o sin pseudopiloto): colaciona tras una demora y ejecuta
  tras otra, ambas sacadas del flujo PRNG de la aeronave (valores provisionales). Como todo puesto
  calcula lo mismo, la ejecución no viaja por la red: solo viaja la instrucción.
- **Pseudopiloto:** ve la instrucción y decide; su acción (ejecutar, ejecutar otra cosa, no
  ejecutar, cambiar el código) es un evento propio. Así quedó en N-09: con `pilotMode:
  'PSEUDOPILOT'` en el estado, la instrucción espera (`awaiting`) hasta un `PILOT_ANSWER`; si la
  acata, la aeronave colaciona y ejecuta en ese paso, y si no, se avisa como `UNABLE` con el
  problema `REFUSED`. `PILOT_ACTION` ejecuta algo que nadie pidió, sin colación, y `PILOT_SQUAWK`
  cambia el código. Sin el campo, el piloto es el automático: el estado de siempre no cambia, y la
  prueba de referencia tampoco.
- **Incumplimiento:** el instructor puede marcar una aeronave para que no cumpla o cumpla mal (por
  ejemplo, pasarse del nivel). Es un evento del instructor.

### 4.6. Vigilancia (`rdp`)

**Sensores.** Una interfaz común para PSR, SSR y, en el futuro, ADS-B, configurada desde `radars`:
posición y elevación de la antena, alcance y rotación (el campo se llama `rpn` en Firestore). Sin
coordenadas de antena el sensor no se crea y se informa.

**Barrido.** La antena gira de forma continua. Con 15 rpm barre 90°/s, es decir 22,5° por paso.
Una aeronave se detecta en el paso en que la antena cruza su azimut; el plot lleva el instante
exacto del cruce y la posición interpolada a ese instante. Así cada blanco se actualiza a su propio
ritmo, como en una pantalla real: cada 4 s con 15 rpm y cada 5 s con 12 rpm.

**Cobertura** (etapa 1):

- alcance del sensor (80 NM el PSR, 250 NM los MSSR);
- horizonte radar con tierra de 4/3: `d ≈ 1,23 (√h_antena + √h_blanco)` NM, con alturas en pies;
- cono de silencio sobre la antena;
- alcance mínimo y clutter cercano en el PSR.

El enmascaramiento por la cordillera queda para la etapa 2, con el mismo modelo de elevación que el
MSAW (M-04), y se declara como limitación.

**Detección y ruido.**

- **PSR:** probabilidad de detección que cae con la distancia, ruido en distancia y azimut, y ecos
  falsos por barrido.
- **SSR:** respuestas en modo A (código), modo C (altitud de presión de 100 en 100 ft, ausente si el
  piloto lo apaga) y modo S (dirección de 24 bits y FlightID), además de SPI/IDENT. Dos aeronaves
  con el mismo código generan un aviso de código duplicado.
- Los parámetros de detección y ruido son provisionales y configurables por el instructor.

**Combinación en el tracker.** Un plot PSR y uno SSR del mismo avión actualizan la misma pista de
sistema: esa es la pista combinada de CU-04, compartan antena o no. El PSR y el MSSR de Cerro
Colorado giran a la misma velocidad (15 rpm en `radars`) y sus plots llegan en el mismo instante;
dos plots a menos de 1 s cuentan como un barrido. Como la pista es una sola, la pérdida de un
sensor no la duplica ni la borra (EO-05, EO-06). Los plots de sensores distintos en un mismo
barrido tienen que coincidir entre sí, dentro de una ventana de combinación (una parte fija más
cuatro veces su error típico combinado, unos 0,3 NM a 20 NM del radar): así el eco primario de una
aeronave sin transpondedor no se mezcla con la pista combinada de otra que vuela al lado.

**Simplificaciones de la etapa 1**, declaradas: el plot usa la distancia sobre el suelo y no la
oblicua; el horizonte radar toma la elevación de la antena y la altitud de presión del blanco sobre
el nivel del mar; el modo S informa la altitud de 100 en 100 ft, como el modo C. Los parámetros de
detección, ruido y seguimiento están en `packages/rdp/src/provisional.ts` (RNF-11). Dos aeronaves
más cerca que la ventana de combinación no se distinguen por el eco primario, como dos blancos que
la resolución de un radar real no separa: ahí el seguimiento depende de la predicción y del modo C.
Tres detecciones primarias perdidas seguidas dan de baja la pista de una aeronave sin
transpondedor; con las probabilidades provisionales pasa alrededor de una vez cada 3000 barridos.

**Tracker.** Pistas de sistema alimentadas por todos los sensores, en orden de tiempo:

- filtro α-β con `dt` variable, porque los sensores tienen períodos distintos;
- ventana de asociación según la calidad de la pista: con un solo barrido, el error de los plots
  más lo que la aeronave pudo volar a 600 kt;
- vecino más cercano global (N-11): los plots de un paso se asignan juntos, primero los SSR y después
  los PSR, mirando también los del paso siguiente, y cada pista toma el plot que mejor le
  corresponde, con desempate por identificador. La pantalla ve el plot un paso (0,25 s) después;
- un plot SSR prefiere la pista con su misma dirección modo S y después la de su mismo código. Con
  esa identidad recupera la pista en memoria aunque su velocidad ya no la explique, si la aeronave
  pudo llegar ahí desde el último plot, y la velocidad se vuelve a medir: no se abre una segunda
  pista con el mismo código;
- confirmación con M de N barridos; pista en memoria (*coasting*) durante algunos barridos sin
  plot; baja al superar el límite;
- identificador de pista estable; calidad visible; historia de 1 a 5 posiciones; vector de velocidad
  de longitud configurable en minutos.

### 4.7. Planes y autorizaciones (`fdp`)

- **Plan de vuelo:** indicativo, tipo, estela, reglas, origen, destino, ruta (fixes o
  procedimiento), nivel solicitado, TAS y código SSR asignado. Nace de un `Flight` importado, del
  generador o del editor del instructor. Si no tiene código asignado, se toma uno libre de
  `ssrBlocks`.
- **Estados:** pendiente → activo (correlacionado) → transferido → finalizado (CU-07).
- **Autorizaciones:** nivel autorizado, rumbo, velocidad, directo y procedimiento, cada una con su
  historial, que es lo que pide CU-07 al hablar de «registrar los cambios». Se registran en el paso
  en que el controlador da la instrucción, no cuando el piloto la ejecuta. El plan y la aeronave
  comparten identificador porque nacen del mismo vuelo del ejercicio.
- **Correlación** automática por FlightID de modo S o por código modo A que tengan una sola pista y
  un solo plan; manual cuando no la hay. Pistas sin plan y planes sin pista quedan listados (CU-08).
  Un código duplicado no se correlaciona solo, y una pista con el FlightID de otro vuelo tampoco,
  aunque traiga el código del plan. Desasociar a mano apaga la correlación automática de ese plan
  hasta una nueva correlación manual. Si la pista se da de baja, el plan sigue activo y vuelve a
  correlacionarse cuando aparece otra.
- **Código:** el código asignado cambia con la instrucción del controlador; el de la pista, cuando
  el piloto lo pone. Mientras difieren, la pista y el plan muestran la diferencia (EO-04). El
  pseudopiloto también puede cambiar el código por su cuenta (`PILOT_SQUAWK`).
- **Discrepancia de nivel:** el modo C se aparta del nivel autorizado en más de 300 ft (PANS-ATM,
  fuera de RVSM; a confirmar). Se distingue la aeronave que se quedó en otro nivel de la que se aleja
  del autorizado; la que va hacia él no avisa, y tampoco en los 30 s siguientes a la autorización.
  La tendencia sale del modo C en una ventana de 20 s. En la etapa 1 resalta la etiqueta; la alerta
  configurable es de la etapa 2 (M-03).

### 4.8. Comunicaciones (`comms`)

- **`RadarInstruction`** (D-02), definida en `sim` porque es el piloto quien la ejecuta; `comms`
  la produce y la dice. Usa los nombres de `InstructionKind` de `core` donde coinciden. Tipos desde
  N-03: `HEADING` (rumbo y sentido), `TURN_BY` (grados y sentido), `LEVEL_CHANGE` (nivel o
  altitud), `SPEED_RESTRICTION` (IAS o sin restricción), `DIRECT` (fix), `RESUME_OWN_NAVIGATION`
  (volver a la ruta), `SQUAWK` e `IDENT`. N-07 suma `CONTACT` (frecuencia); en la etapa 2 se suman
  las de procedimientos y aproximación.
- **Entrada:** clic en la etiqueta con menús, y una línea de órdenes compacta (indicativo y órdenes
  abreviadas) con ayuda en pantalla. La sintaxis se define en N-07; sirve de referencia la de
  openScope (MIT), adaptada al español.
- **Salida:** la colación se arma con plantillas por idioma (D-08) y números dichos como en radio.
  La voz usa Web Speech API con efecto de radio en Web Audio. El indicativo usa el designador
  radiotelefónico cuando `operators` lo tenga; si no, se deletrea el código.
- **Registro:** cada instrucción y colación queda como evento con su paso.

**Cómo quedó en N-07.**

- `@atcsims-radar/comms` es pura y se prueba en Node: la línea de órdenes (`parseCommand` y la
  tabla `COMMANDS`, que arma también la ayuda en pantalla), la fraseología ES/EN como datos en
  `phraseology.ts` (D-08), los números dichos como en radio y el indicativo con designador
  radiotelefónico.
- Sintaxis: el indicativo, que se omite si hay una pista elegida, y las órdenes separadas por
  espacios, con el valor junto o tras un espacio: `r270` rumbo por el lado más corto, `ri`/`rd`
  rumbo virando a la izquierda o a la derecha, `vi20`/`vd30` virar grados, `n120` nivel de vuelo,
  `a45` altitud (cientos de pie con menos de cuatro cifras), `v250` IAS, `vn` velocidad normal,
  `d ASIMO` directo, `rn` retomar navegación propia, `sq4521` código, `id` IDENT y `c119.7`
  contactar otra frecuencia. Una línea con un error no sale a medias.
- Los rumbos se dan en magnético y se pasan a verdadero con la variación de la base antes de
  llegar al simulador; sin variación se toman como verdaderos y la pantalla lo avisa.
- Cada campo de la etiqueta abre el menú que lo cambia: la identificación, el rumbo; los niveles,
  el nivel; la velocidad, la velocidad; el destino, la ruta; el código, el código. Los valores de
  partida salen del cuadro (vector de la pista, plan del FDP). El menú arma la misma línea que la
  línea de órdenes y la muestra, para que el alumno aprenda la sintaxis. Con teclado: las flechas
  cambian el valor, Intro transmite y Escape cierra.
- La radio está en el Web Worker: cada instrucción entra como evento `INSTRUCTION` en el paso
  actual, y la colación (avisos `READBACK` y `UNABLE` de `sim/pilot`) vuelve una vez por
  transmisión, con «imposible» y el motivo si algo no se puede cumplir. A un indicativo que no
  vuela no contesta nadie.
- Voz con Web Speech API. `speechSynthesis` no entrega el audio, así que el filtro pasa-banda de
  REQUISITOS.md §19.3 no se puede aplicar a la voz: el efecto se arma alrededor (clic de squelch y
  soplido en la banda de la radio). El filtro sobre la voz llega con Piper (M-06). Cada aeronave
  tiene voz, tono y velocidad propios, derivados de su indicativo.
- El idioma de la fraseología y la voz se guardan por usuario en el navegador, y cada ejercicio
  fija el suyo al prepararlo (N-08); el controlador lo puede cambiar durante el ejercicio. La
  fraseología es provisional (D-06) hasta que la valide un controlador del TMA Santiago.
- RNF-13 pide que la fraseología pase por i18next. Pasa por las plantillas tipadas de `comms`
  (D-08), porque su idioma se elige aparte del de la interfaz (un alumno puede practicar la
  fraseología en inglés con la pantalla en español) y porque `comms` no depende de React. Lo que
  RNF-13 protege se cumple igual: ningún texto escrito en un componente, español por defecto e
  inglés opcional, y la paridad de claves la comprueba el tipo de las plantillas.

### 4.9. Presentación (`scope`)

- PixiJS v8 con capas separadas: mapa de video (estático, se redibuja solo al hacer zoom), blancos e
  historia, vectores, etiquetas con su línea guía, herramientas (medición de rumbo y distancia) y
  avisos.
- **Se redibuja por barrido y al interactuar**, no a 60 cuadros por segundo fijos: los blancos
  cambian cada 4 o 5 s. Los 60 cuadros por segundo se exigen al hacer zoom, desplazar y arrastrar
  (RNF-03).
- Texto con `BitmapText` para que decenas de etiquetas no cuesten. Colores leídos de los tokens CSS
  al iniciar (skill `interfaz-radar`).
- El contenido de la etiqueta lo arma una función pura (pista + plan + configuración → líneas de
  texto con su origen: sensor o FDP), que se prueba sin PixiJS.

**Cómo quedó en N-05.**

- `@atcsims-radar/scope` es pura y se prueba en Node: el cuadro (`buildFrame`: pistas confirmadas y
  en memoria con su símbolo, planes, sensores, pistas sin plan y planes sin pista), la etiqueta, la
  vista, la medición, las cajas y los rótulos que no se enciman. El dibujo está en
  `@atcsims-radar/scope/render`, que la aplicación carga con `import()`.
- La sesión corre en un Web Worker (`apps/radar/src/session/worker.ts`). La pantalla le manda el
  ejercicio (base, sensores, aeronaves y planes) y recibe un cuadro cada 250 ms: nunca el estado de
  `sim`. El reloj del equipo solo decide cuántos pasos simular.
- Todo se dibuja en coordenadas de pantalla, cuando llega un cuadro o el controlador interactúa,
  juntando los pedidos en un `requestAnimationFrame`. La interacción usa las mismas cajas del
  dibujo: clic en blanco o etiqueta para elegir, arrastre de etiqueta, arrastre del fondo, rueda y
  teclado para la escala, botón derecho (o la herramienta «Medir») para rumbo y distancia, que se
  ancla a una pista si empieza o termina sobre ella.
- Símbolos y etiqueta provisionales (D-09): cruz para el primario, cuadrado para el secundario,
  los dos juntos para la combinada y rombo en memoria; tres líneas de etiqueta con los datos del
  FDP en otro color y lo que hay que mirar en ámbar y con recuadro. La leyenda de la pantalla lo
  describe.
- Sin antenas en la base, la pantalla lo avisa y ofrece sensores de prueba en el centro del plano,
  declarados mientras se usan. El tránsito de demostración (llegadas por las STAR, separadas 5 NM,
  con una aeronave solo primaria, una sin plan y una con otro código cada diez) queda como opción
  de la preparación del ejercicio, para revisar los símbolos.

### 4.10. Aplicación (`apps/radar`)

- Mismo stack y configuración de ATCsimS: Vite con `base: './'`, `HashRouter`, CSS Modules y tokens,
  zustand solo para el estado de la interfaz (selección, capas, filtros, posición de etiquetas),
  nunca para el estado del motor.
- **Rutas:** `#/` (entrada), `#/datos` (lo cargado y lo que falta), `#/individual`, `#/controlador`,
  `#/pseudopiloto`, `#/instructor` y, en la etapa 3, `#/repeticion`.
- **Carga de la base:** lectura única de las colecciones de navegación, como
  `apps/web/src/state/navdata.ts` de ATCsimS; validación (faltantes y coordenadas imposibles);
  construcción del mundo (plano local, sensores, procedimientos utilizables).
- **Mismo origen que ATCsimS** (`brunosilva9.github.io`): la sesión de Firebase Auth se comparte, y
  todas las claves locales del radar llevan el prefijo `radar.`.
- **Sin conexión** (etapa 2, RNF-07): caché persistente de Firestore para la base y un service
  worker para la aplicación.

**Cómo quedó el modo individual en N-08.** `#/individual` alterna tres pantallas: preparar,
controlar y cerrar.

- **Preparar** (`ExerciseSetup`). El tránsito sale del generador de `core` con el mismo catálogo que
  arma ATCsimS (vuelos de muestra, separaciones, aproximaciones y esperas de la base), así que la
  misma semilla da el mismo tránsito en las dos aplicaciones. Una diferencia deliberada: los
  procedimientos se filtran por la configuración elegida, para que un vuelo no entre por una STAR
  de la pista que no está en uso. La vista previa muestra los vuelos que entran, con lo supuesto, y
  los que no, con el motivo. La demostración sigue como segunda opción.
- **Ubicar** (`world/exercise.ts`). Una llegada aparece sobre el primer fix de su STAR a su hora y
  a su nivel de entrada, como en ATCsimS; una salida, en el punto del aeródromo, a su elevación (o,
  si falta, al nivel más bajo de la tabla de performance, como supuesto declarado), y sube sola a
  su crucero. Cada vuelo entra al
  motor como evento `ENTER` en su paso, así que entra igual al repetir. La semilla del motor se
  deriva de la del generador.
- **Controlar.** Reloj UTC desde la hora de comienzo; pausa y velocidad ×1, ×2 y ×4, que cambian
  cuántos pasos se simulan por segundo real y no el paso del motor.
- **Cerrar.** El motor entrega el registro y la pantalla de cierre ofrece guardarlo (§5.4). Es la
  única escritura del modo individual; una prueba lo verifica en el código.
- Los ejercicios que arma el instructor en ATCsimS (enlace, archivo y banco) llegan con N-12,
  cuando `core` exporte su formato (ATCsimS N-18).

---

## 5. Sesiones multipuesto (N-09)

### 5.1. Qué se guarda

| Documento | Contenido | Escribe | Cuándo |
|---|---|---|---|
| `radarSessions/{id}` | Anfitrión, participantes y su puesto, semilla, `dtMs`, versión del motor, reloj (paso de referencia, hora del servidor de referencia, velocidad, en pausa) | Anfitrión; cada participante solo para sumarse | Al abrir, al sumarse alguien, al pausar o cambiar la velocidad |
| `radarSessions/{id}/world/base` | Porción de la base usada y las entradas de la preparación, en gzip como `Bytes` | Anfitrión | Al abrir |
| `radarSessions/{id}/pings/{uid}` | Hora del servidor, para medir el desfase del reloj | Cada participante, solo el suyo | Al sumarse, tres veces |
| `radarSessions/{id}/events/{paso-uid-n}` | `step`, `seq`, `kind`, `payload`, `authorUid`, `role` | Cada participante, solo los suyos | Cada instrucción o acción |
| `radarSessions/{id}/snapshots/{paso}` | Estado completo en gzip como `Bytes`, y su hash | Anfitrión | Cada 60 s |
| `radarRuns/{id}` | Escenario, base usada, semilla, versión del motor, eventos y resumen calculado | Quien cierra | Al cerrar |

### 5.2. Presupuesto de escrituras

Una hora, 20 aeronaves y tres puestos (controlador, pseudopiloto e instructor):

| Concepto | Escrituras |
|---|---|
| Apertura (sesión, base, participantes) | ~5 |
| Instrucciones del controlador (unas 6 por aeronave) | ~120 |
| Acciones del pseudopiloto (una por instrucción) | ~120 |
| Acciones del instructor | ~10 |
| *Snapshots* cada 60 s | 60 |
| Cierre y registro | ~2 |
| **Total** | **~320** |

Queda bajo el límite de 500 de RNF-05. En modo individual el piloto es automático, así que las
acciones del pseudopiloto desaparecen y nada se escribe hasta el registro final.

### 5.3. Reloj y eventos

- **Reloj común.** Cada puesto estima el desfase de su reloj con la hora del servidor de Firestore al
  sumarse, y calcula el paso objetivo como `pasoRef + (horaServidor − horaRef) × velocidad / dt`.
  Corre pasos hasta alcanzarlo; si se atrasa mucho, se pone al día simulando sin dibujar.
- **Eventos con margen.** Todo evento se programa para el paso actual más un margen (provisional,
  1 s), así llega a los demás antes de su paso. La interfaz muestra al instante lo que se acaba de
  dar, como «enviado».
- **Rehecho.** Cada puesto guarda en memoria el estado cada 4 s. Si un evento llega para un paso ya
  pasado, vuelve al estado guardado anterior y rehace hasta el presente (RNF-02).
- **Puesto que llega tarde:** lee la sesión, la base guardada, el último *snapshot* y los eventos
  posteriores.
- **Versión distinta:** si la versión del motor del puesto no coincide con la de la sesión, el
  puesto no entra y pide recargar.

**Cómo va en N-09.** El reloj y el puesto están en `packages/session` (`clock.ts` y `station.ts`),
sin red: quien los usa publica los eventos y los cambios del reloj y entrega los que llegan.

- El reloj es un ancla (paso y hora del servidor), la velocidad y la pausa. Un cambio rige un
  margen después de pedirse, como un evento, así todos los puestos se detienen en el mismo paso;
  si a un puesto le llega tarde y ya lo pasó, vuelve a ese paso con `rewindTo`.
- El desfase con el servidor se toma de la medición con menos demora (error de a lo sumo la mitad
  de esa demora).
- El modo individual usa el mismo reloj, con la hora del equipo y sin margen.
- Los documentos y su lectura y escritura están en `apps/radar/src/multi` y se prueban contra el
  emulador de Firestore (`test:emulator`, proyecto `demo-radarsim`). La base usada y los
  *snapshots* van en gzip como `Bytes`, igual que el registro de `radarRuns`, en lugar de lz-string.
  Las entradas de la preparación viajan con la base y no como eventos: no son de nadie y ahorran
  una escritura por aeronave.
- Cada puesto corre el motor en un Web Worker (`session/stationWorker.ts`): la pantalla habla con
  Firestore y le pasa al worker los eventos y los cambios del reloj; el worker devuelve el cuadro,
  los eventos propios por publicar, las colaciones y, al pseudopiloto y al instructor, la lista de
  aeronaves con las instrucciones que esperan respuesta. La entrada por la radio es la misma del
  modo individual; solo cambia quién publica el evento.
- El *snapshot* que guarda el anfitrión no es el estado del momento sino el último estado guardado
  con al menos 10 s de antigüedad (`stationSnapshot`): un evento que llegue más tarde que eso ya
  obligó a rehacer en todos. El puesto que entra con él ignora los eventos anteriores, que la
  primera lectura de la base le entrega igual.
- Las pantallas: `#/instructor` prepara el ejercicio como el modo individual, elige pilotos con
  pseudopiloto o automáticos y abre la sesión en pausa; comparte los enlaces, la comienza, maneja la
  velocidad, ve la lista del pseudopiloto (y puede contestar) y cierra con el registro de N-08.
  `#/controlador?s=` es la posición del modo individual sin pausa ni velocidad; `#/pseudopiloto?s=`
  tiene el scope y la lista de aeronaves para ejecutar o no cada instrucción y cambiar el código.
  La base de la sesión guarda también el origen del ejercicio, su hora y su fraseología, así el
  registro se arma aunque el instructor recargue la página.
- La medición para los criterios: como cada evento se programa 1 s adelante, uno que llega después
  de su paso tardó más de un segundo. Cada puesto cuenta los eventos ajenos y los tardíos, y el
  panel del instructor muestra el porcentaje que llegó a tiempo y las escrituras de la sesión
  (las suyas, cada evento ajeno y la entrada de cada participante). La sesión de 30 minutos con
  tres navegadores deja ahí las dos cifras para confirmar D-01.

### 5.4. Repetición

Reproducir es volver a simular con la base, la semilla y los eventos guardados. Un registro hecho
con una versión anterior del motor puede no reproducirse igual. Por eso el resumen calculado
(alertas, pérdidas de separación, transferencias) se guarda al cerrar, y la repetición avisa cuando
la versión no coincide.

**Cómo quedó en N-08.** `packages/session/src/run.ts` define el registro (`RunLog`): la preparación
de la sesión (`SessionSetup`: base del motor, sensores, configuración del FDP, semilla, aeronaves
iniciales y planes), todos los eventos, el paso del cierre y el resumen del estado final.
`ENGINE_VERSION` lleva el resumen de la prueba de referencia, que obliga a cambiarla cuando cambia
el comportamiento del motor. Al terminar, el worker repite el registro desde el comienzo antes de
entregarlo, y la pantalla de cierre dice si llega al mismo estado.

- **Guardar es una acción del alumno**, con un botón en la pantalla de cierre: un ejercicio de
  prueba no deja un documento en `radarRuns`. El mismo contenido se puede descargar como JSON.
- **El documento** lleva en campos lo que sirve para listar (escenario, resumen, versión del motor,
  resúmenes del estado, quién cerró) y el registro en gzip como `Bytes`: así queda lejos del límite
  de 1 MiB y la base no indexa cada campo de la base usada.
- **Posiciones.** Las únicas que contiene el registro son las de partida de cada aeronave (y la de
  entrada de las que entran después), que son parte del escenario. Las de la corrida no se guardan.
- **Resumen.** Duración, aeronaves, instrucciones, colaciones, instrucciones no cumplidas y pistas
  perdidas. Las alertas y las transferencias se suman con M-03 y M-01.

---

## 6. Pruebas

| Nivel | Qué | Dónde |
|---|---|---|
| Determinismo | Reproducibilidad, *snapshot*, evento tardío, independencia de flujos, código fuente sin APIs prohibidas, prueba de referencia | `sim`, `rdp`, `session` |
| Modelo | Viraje (90° a 250 kt TAS en 44 ± 1 s), ascenso y descenso con el régimen de la tabla, nivelación sin pasarse, conversión de velocidad (D-07) | `sim` |
| Vigilancia | Barrido (cada blanco cada 4 s con 15 rpm), cobertura, PSR solo, SSR solo, combinada, pérdida y recuperación, sin pistas duplicadas; aeronaves a menos de 1 NM en distinto nivel, una sin transpondedor, con y sin ruido, y recuperación de la pista por su código o su dirección de modo S | `rdp` |
| Correlación | Por modo S, por código, manual, duplicado | `fdp` |
| Interfaz | Contenido de etiquetas y sus campos, cuadro del scope, vista y medición, mundo a partir de la base, panel de planes; parser de órdenes, plantillas de colación, menús de la etiqueta, radio y voz (N-07) | `scope`, `apps/radar`, `comms` |
| Navegador | Dibujo del scope con 30 pistas y su tiempo por cuadro; sesión en el Web Worker con la colación; menú de la etiqueta con teclado y ratón. Fuera de CI: `npm run test:browser -w @atcsims-radar/scope` y `-w @atcsims-radar/app` | `scope`, `apps/radar` |
| Rendimiento | RNF-02 en Vitest; RNF-03 medido en Firefox sin GPU y, a mano, en el portátil | `session`, `scope` |

Criterios de aceptación de REQUISITOS.md §10:

| # | Criterio | Ítem | Prueba |
|---|---|---|---|
| 1 | Aparece con PSR sin SSR | N-04 | `rdp`: aeronave con transpondedor apagado |
| 2 | Aparece con SSR sin PSR | N-04 | `rdp`: aeronave fuera del alcance del PSR (80 NM) y dentro del MSSR |
| 3 | Pista combinada única | N-04 | `rdp`: PSR y MSSR de Cerro Colorado, una sola pista |
| 4 | Cambio de código observado | N-06 | `session`: el piloto cambia el código, la pista y la etiqueta lo muestran en el barrido siguiente |
| 5 | Rumbo por guía vectorial | N-03 | `sim`: viraje progresivo al régimen calculado |
| 6 | Ascenso y descenso | N-03 | `sim`: llega al nivel con el régimen de su tipo |
| 7 | Correlación de planes | N-06 | `fdp` |
| 8 | Ver y modificar etiquetas | N-05, N-07 | `apps/radar`: nivel, código e IDENT dados por radio se ven en la etiqueta; `scope`: contenido y campos de la etiqueta; manual: arrastre y formato |
| 9 | Transferencia | M-01 | Etapa 2 |
| 10 | Safety nets | M-03 | Etapa 2 (en la etapa 1, discrepancia de nivel) |
| 11 | El instructor genera y modifica escenarios | N-08, N-12, N-09 | `session`: eventos del instructor |
| 12 | Registro y repetición | N-08 | `session`: repetir el registro da el mismo estado final que la sesión |

---

## 7. Riesgos técnicos

Los de producto están en REQUISITOS.md §24. Estos son los de la construcción:

| Riesgo | Señal temprana | Mitigación |
|---|---|---|
| El motor no da lo mismo en Chrome y Firefox | La prueba de referencia difiere en Firefox | `detmath` desde N-03; prueba en Firefox antes de cerrar N-04 |
| La latencia de Firestore se nota | Rehechos frecuentes en la medición de N-09 | Margen de eventos mayor; RTDB como alternativa (D-01) |
| La pantalla no llega a 60 cuadros por segundo en un portátil | Medición en N-05 | Redibujo por barrido, `BitmapText`, mapa estático en caché |
| El ATC no reconoce los símbolos o la etiqueta | Revisión al cerrar N-05 | D-09 antes de N-05; formato configurable |
| Sin datos de antenas al terminar N-04 | Pantalla «Datos» | ATCsimS N-13, registrado desde el primer día |
| Voces de Web Speech distintas por equipo | Pruebas en la sala | Selección de voz configurable; Piper en M-06 |
| Las reglas nuevas rompen ATCsimS | — | Se prueban con el emulador de Firestore antes de pegarlas en la consola |

---

## 8. Decisiones

Las decisiones abiertas y su recomendación están en REQUISITOS.md §23. Las que conviene cerrar
antes de cada ítem:

| Antes de | Decisión |
|---|---|
| N-01 | D-04: nombre visible del producto (el repositorio ya es `RadarSimSquare`) |
| N-03 | D-02 (tipo de instrucción) y D-07 (velocidad asignada): adoptadas en N-03 con la recomendación de REQUISITOS.md §23, revisables |
| N-05 | D-09 (símbolos y etiqueta de referencia) y D-05 (fondo): adoptadas en N-05 de forma provisional, revisables |
| N-07 | D-06 (fraseología de referencia) y D-08 (dónde viven las plantillas): adoptadas en N-07 de forma provisional, revisables |
| N-09 | D-01 (confirmar eventos por Firestore con la latencia medida) |

---

## 9. Próximos pasos

1. **Usuario:** revisar este plan y REQUISITOS.md v0.4; decidir D-04 y confirmar o cambiar D-02 y
   D-07, que N-03 adoptó con la recomendación.
2. **Usuario y ATC:** cargar en ATCsimS las coordenadas y elevación de las antenas y de SCEL
   (ATCsimS N-13), que son el primer bloqueo.
3. **Agente:** N-01, que no depende de ningún dato.

---

## Anexo A · Ítems pedidos a ATCsimS

Los datos y cambios que el radar necesita de ATCsimS se redactaron aquí y el 2026-12-08 pasaron al
[backlog de ATCsimS](https://github.com/brunosilva9/ATCsimS/blob/main/docs/BACKLOG.md), que es la
referencia de su alcance y su estado. Este repositorio no los edita.

| Borrador | Ítem en ATCsimS | Qué pide | Lo necesita el radar en |
|---|---|---|---|
| A-1 | N-03 (dos filas) | Corregir la longitud de TOY y el tipo y alcance de EL449 | N-05 |
| A-2 | N-13 | Coordenadas y elevación de las antenas, SCEL y sus umbrales; variación magnética; los 18 fixes SUR sin posición; `rpn` → `rpm` | N-04 (sin antenas no hay blancos) |
| A-3 | N-14 | Tipos de `radars`, `aerodromes`, `operators`, `units`, `approaches` y `tma` en `core` | N-02 (retira los tipos locales) |
| A-4 | N-16 | Rol `pseudopiloto` y reglas de las colecciones `radar*` (borrador en el anexo B) | N-08 y N-09 |
| A-5 | N-15 | Designador radiotelefónico (`telephony`) en `operators` | N-07 |
| A-6 | M-11 | Geometría de esperas y aproximaciones | M-02 |
| A-7 | M-12 | Sectores, áreas restringidas y altitudes mínimas de vigilancia | M-01, M-04 y M-05 |
| A-8 | N-18 | Formato del enlace y del archivo del ejercicio, y receta del banco, en `core` | N-12 |

---

## Anexo B · Borrador de reglas para `firestore.rules` de ATCsimS

Borrador para publicar con ATCsimS N-16. Reutiliza `isAdmin()` e `isInstructor()`, que ya existen.
`apps/radar/test/rules.emulator.test.ts` lo lee de aquí y lo prueba contra el emulador con las
escrituras reales de la aplicación (`test:emulator`): un cambio en este bloque se prueba ahí antes
de pasarlo a ATCsimS. El bloque de `radarRuns` ya sigue el documento que
escribe N-08; hasta que se publique, la base rechaza el guardado y la pantalla de cierre ofrece
descargar el registro.

```
    function isPseudopilot() {
      return request.auth != null &&
        get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'pseudopiloto';
    }
    function radarSession(sessionId) {
      return get(/databases/$(database)/documents/radarSessions/$(sessionId)).data;
    }
    function isParticipant(sessionId) {
      return request.auth != null && request.auth.uid in radarSession(sessionId).participants;
    }
    function isHost(sessionId) {
      return request.auth != null && request.auth.uid == radarSession(sessionId).hostUid;
    }

    match /radarScenarios/{doc} { allow read, write: if isInstructor(); }
    match /radarSafetyNetProfiles/{doc} { allow read, write: if isInstructor(); }

    match /radarSessions/{sessionId} {
      // Se entra con el enlace: quien conoce el id puede leer el documento, nadie puede listarlas.
      allow get: if request.auth != null;
      allow list: if isInstructor();
      allow create: if isInstructor() && request.resource.data.hostUid == request.auth.uid;
      // El anfitrión cambia el reloj y los participantes; los demás solo pueden sumarse ellos mismos.
      allow update: if request.auth.uid == resource.data.hostUid
        || (request.resource.data.diff(resource.data).affectedKeys().hasOnly(['participants', 'updatedAt'])
            && request.resource.data.participants.diff(resource.data.participants)
                 .affectedKeys().hasOnly([request.auth.uid])
            && request.resource.data.participants[request.auth.uid] in ['alumno', 'pseudopiloto']
            && (request.resource.data.participants[request.auth.uid] == 'alumno' || isPseudopilot() || isInstructor()));
      allow delete: if false;

      match /world/{doc} {
        allow read: if isParticipant(sessionId);
        allow create: if isHost(sessionId);
        allow update, delete: if false;
      }
      match /events/{eventId} {
        allow read: if isParticipant(sessionId);
        allow create: if isParticipant(sessionId)
          && request.resource.data.authorUid == request.auth.uid
          && request.resource.data.role == radarSession(sessionId).participants[request.auth.uid]
          && request.resource.data.keys().hasOnly(['step', 'seq', 'kind', 'payload', 'authorUid', 'role', 'updatedAt']);
        allow update, delete: if false;
      }
      // Cada puesto mide el desfase de su reloj escribiendo la hora del servidor en su documento (§5.3).
      match /pings/{uid} {
        allow read: if request.auth != null && request.auth.uid == uid;
        allow write: if request.auth != null && request.auth.uid == uid && isParticipant(sessionId)
          && request.resource.data.at == request.time;
      }
      match /snapshots/{snapshotId} {
        allow read: if isParticipant(sessionId);
        allow create: if isHost(sessionId);
        allow update, delete: if false;
      }
    }

    // Registro de un ejercicio terminado (N-08, §5.4). Un registro no se corrige: se repite.
    match /radarRuns/{runId} {
      allow read: if isInstructor()
        || (request.auth != null && request.auth.uid in resource.data.studentUids);
      allow create: if request.auth != null
        && request.resource.data.closedBy == request.auth.uid
        && (request.auth.uid in request.resource.data.studentUids || isInstructor())
        && request.resource.data.log is bytes
        && request.resource.data.keys().hasOnly(['schema', 'mode', 'scenario', 'startTime', 'language',
             'summary', 'replayMatches', 'engineVersion', 'finalStep', 'finalHash', 'closedBy',
             'studentUids', 'log', 'logBytes', 'createdAt', 'updatedAt']);
      allow update, delete: if false;
    }
```
