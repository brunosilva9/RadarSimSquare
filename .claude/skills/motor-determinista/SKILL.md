---
name: motor-determinista
description: Reglas del motor de simulación (packages/sim, rdp, fdp y session) del simulador radar. Usar en cualquier cambio del modelo de vuelo, del piloto, de sensores PSR/SSR, seguimiento de pistas, correlación, safety nets, eventos de sesión, snapshots o repetición de ejercicios.
---

# Motor determinista

El simulador no transmite ni guarda posiciones: cada puesto (controlador, pseudopiloto,
instructor) corre su propia copia del motor y todos tienen que ver exactamente el mismo tráfico. La
repetición de un ejercicio también es volver a simularlo. Las dos cosas funcionan solo si el motor
es determinista: **mismo escenario + misma semilla + mismos eventos ⇒ mismo estado**.
Fundamento en `docs/REQUISITOS.md` §20.

## Reglas

1. **Paso de tiempo fijo.** El motor avanza en pasos constantes de tiempo de simulación (valor
   definido en `sim`, por ejemplo 0,25 s). La velocidad de simulación (pausa, x2, x4) cambia
   cuántos pasos se ejecutan por segundo real, nunca el tamaño del paso.
2. **Sin reloj del equipo.** Prohibido `Date.now()`, `performance.now()` y `new Date()` dentro de
   `packages/sim` y `packages/rdp`. El tiempo es el contador de pasos.
3. **Sin azar global.** Prohibido `Math.random()`. Todo lo aleatorio (ruido de posición, pérdida de
   detección, ecos falsos, fallas) sale del PRNG con semilla del ejercicio, con un flujo derivado
   por sensor y por aeronave, para que agregar un avión no cambie el ruido de los demás.
4. **Sin funciones trascendentes de `Math`.** `Math.sin`, `cos`, `tan`, `asin`, `acos`, `atan`,
   `atan2`, `exp`, `log`, `pow` y `hypot` pueden dar un último bit distinto en Chrome y en Firefox.
   Se usan las de `sim/detmath`, hechas con `+ − × ÷` y `Math.sqrt`. Incluye la conversión de
   coordenadas al plano local: también es parte del estado.
5. **Orden estable.** Nunca iterar un `Map`, `Set` u objeto cuyo orden dependa de cuándo se
   insertó algo que llegó por la red. Ordenar por identificador antes de procesar.
6. **Eventos con instante.** Cada evento (instrucción, cambio de squawk, falla de radar, pausa)
   lleva el número de paso en que se aplica. Se aplica en ese paso, no cuando llega. Si llega tarde,
   el puesto vuelve al último *snapshot* y rehace los pasos.
7. **Estado serializable.** Todo el estado del motor se puede convertir a JSON y restaurar (eso es
   un *snapshot*). Sin funciones, clases con estado oculto ni referencias circulares en el estado.
8. **Sin interfaz ni red.** `sim`, `rdp`, `fdp` y `session` no importan React, PixiJS, Firebase ni APIs del
   navegador. Corren igual en Node (pruebas, servidor futuro) y en el navegador.
9. **Tres verdades.** `sim` tiene el estado real; `rdp` produce lo observado a partir de él;
   `fdp` guarda lo autorizado. Ninguna capa escribe en otra.

## Modelo de vuelo

- Nada cambia instantáneamente: viraje con régimen (3°/s estándar, configurable), ascenso y
  descenso con régimen por tipo y nivel, aceleración y desaceleración.
- Performance desde las tablas de `@brunosilva9/atcsims-core` (`performance`,
  `categoryPerformance`, `aircraftTypes`), para no dar números distintos de ATCsimS. Si falta un
  dato del tipo, se declara el supuesto (como en ATCsimS) y la interfaz lo muestra.
- Nivel autorizado, nivel reportado (Modo C/S, con su resolución de 100 ft) y nivel real son tres
  valores distintos.

## Sensores y seguimiento

- Cada sensor (PSR, SSR, y ADS-B en el futuro) implementa la misma interfaz y se configura desde
  la colección `radars` (posición, alcance, RPM). Sin coordenadas de antena, el sensor no se crea y
  se informa.
- Los plots se generan por barrido según el período del sensor, no en cada paso.
- El tracker (filtro α-β) trabaja solo con plots: nunca lee la posición real.

## Redes de seguridad

- El STCA y la alerta de nivel (`rdp/safety.ts`) trabajan sobre las pistas del sistema, nunca sobre
  la posición real. El nivel autorizado no se lee del FDP: la sesión se lo pasa como entrada
  (`clearedLevels`), como el FDP alimenta a las redes de un sistema real.
- La geometría es cuadrática, con `Math.sqrt` y nada más: ninguna trascendente de `Math`.
- Se miran una vez por segundo (`SAFETY_PERIOD_STEPS`), no en cada paso: las pistas solo cambian
  cuando pasa una antena, y comparar todos los pares cuatro veces por segundo no adelanta ninguna
  alerta (RNF-02). El paso es absoluto, así que todos los puestos miran en los mismos.
- Las alertas son estado del motor: viajan en el *snapshot* y entran en el resumen. **No** se
  guardan como eventos del registro: al repetir la corrida se vuelven a producir en los mismos
  pasos. Cada encendido y cada resolución sale por el canal de avisos de la sesión.
- Sus parámetros (anticipación, umbrales, tolerancias) son entrada del motor y viajan en
  `SessionSetup`: cambiarlos cambia el estado, así que un registro los lleva consigo.

## Pruebas obligatorias

Todo cambio en `sim` o `rdp` mantiene en verde estas pruebas (créalas si aún no existen):

- **Reproducibilidad:** correr el mismo escenario dos veces con la misma semilla y eventos da un
  estado final idéntico (comparación profunda del JSON).
- **Snapshot:** simular N pasos de corrido es igual a simular K pasos, serializar, restaurar y
  simular N−K.
- **Evento tardío:** aplicar un evento en su paso o recibirlo tarde y rehacer desde el *snapshot*
  da el mismo estado.
- **Independencia de flujos:** agregar una aeronave no cambia el ruido de los plots de las demás.

Si un cambio rompe la reproducibilidad, no se arregla ajustando la prueba: se busca la fuente de no
determinismo.
