/**
 * Sensores PSR y SSR (PLAN.md §4.6, REQUISITOS §20.2).
 *
 * La antena gira de forma continua y en cada paso barre un sector. Una aeronave se detecta en el
 * paso en que la antena cruza su azimut: el plot lleva el instante del cruce y la posición de la
 * aeronave en ese instante, interpolada entre el comienzo y el final del paso. Así cada blanco se
 * actualiza a su ritmo, como en una pantalla real, y no todos a la vez.
 *
 * Es la única parte de `rdp` que lee la verdad de `sim`. Lo que sigue (tracker, asociación,
 * avisos) trabaja solo con plots.
 */

import {
  atan2Deg,
  cosDeg,
  DT_S,
  gaussian,
  sinDeg,
  streamSeed,
  tanDeg,
  toRadians,
  uniform,
  type AircraftState,
  type PlanePoint,
  type RngHolder,
} from '@atcsims-radar/sim';
import { PSR_DEFAULTS, SSR_DEFAULTS, type DetectionParams } from './provisional.js';

export type SensorKind = 'PSR' | 'SSR';

export interface SensorConfig {
  /** ID del documento de `radars`; deriva los flujos de ruido del sensor. */
  readonly id: string;
  readonly kind: SensorKind;
  /** MSSR: además del código y la altitud, contesta con la dirección y el FlightID de modo S. */
  readonly modeS: boolean;
  /** Antena en el plano local, en NM. */
  readonly x: number;
  readonly y: number;
  /** Elevación de la antena sobre el nivel del mar, en pies: define el horizonte radar. */
  readonly elevationFt: number;
  readonly rangeNm: number;
  /** Vueltas por minuto. */
  readonly rpm: number;
  readonly params: DetectionParams;
}

/** Lo que el radar necesita de un documento de `radars`, con la posición ya en el plano. */
export interface RadarSite {
  readonly id: string;
  /** `PSR`, `SSR` o `MSSR`, como en la base. */
  readonly type: string;
  readonly rangeNm: number;
  readonly rpm: number | null;
  readonly position: PlanePoint | null;
  readonly elevationFt: number | null;
}

export type SensorProblem = 'UNKNOWN_TYPE' | 'NO_POSITION' | 'NO_ELEVATION' | 'NO_RPM' | 'NO_RANGE';

export interface SensorOutcome {
  readonly sensor: SensorConfig | null;
  /** Por qué no se creó. Sin coordenadas de antena el sensor no existe: no se inventa su posición. */
  readonly problems: readonly SensorProblem[];
}

export function sensorFromRadar(site: RadarSite): SensorOutcome {
  const problems: SensorProblem[] = [];
  const kind: SensorKind | null = site.type === 'PSR' ? 'PSR' : site.type === 'SSR' || site.type === 'MSSR' ? 'SSR' : null;
  if (kind === null) problems.push('UNKNOWN_TYPE');
  if (site.position === null) problems.push('NO_POSITION');
  if (site.elevationFt === null) problems.push('NO_ELEVATION');
  if (site.rpm === null || !(site.rpm > 0)) problems.push('NO_RPM');
  if (!(site.rangeNm > 0)) problems.push('NO_RANGE');
  if (problems.length > 0 || kind === null || site.position === null || site.elevationFt === null || site.rpm === null) {
    return { sensor: null, problems };
  }
  return {
    sensor: {
      id: site.id,
      kind,
      modeS: site.type === 'MSSR',
      x: site.position.x,
      y: site.position.y,
      elevationFt: site.elevationFt,
      rangeNm: site.rangeNm,
      rpm: site.rpm,
      params: kind === 'PSR' ? PSR_DEFAULTS : SSR_DEFAULTS,
    },
    problems,
  };
}

/** Lo que la antena barre en un paso, en grados: 22,5° a 15 rpm y 18° a 12 rpm. */
export function sweepPerStepDeg(sensor: SensorConfig): number {
  return 6 * sensor.rpm * DT_S;
}

/** Período de barrido en segundos: 4 s a 15 rpm, 5 s a 12 rpm. */
export function scanPeriodS(sensor: SensorConfig): number {
  return 60 / sensor.rpm;
}

/**
 * Azimut de la antena al comenzar el paso. Se calcula siempre con la misma fórmula, sin acumular:
 * el final de un paso y el comienzo del siguiente son el mismo número, y ningún blanco se detecta
 * dos veces ni se salta en el borde.
 */
export function antennaAzimuthDeg(sensor: SensorConfig, step: number): number {
  return (step * sweepPerStepDeg(sensor)) % 360;
}

/** Horizonte radar con tierra de 4/3: d ≈ 1,23 (√h_antena + √h_blanco) NM, con alturas en pies. */
export const RADAR_HORIZON_FACTOR = 1.23;

const FT_PER_NM = 6076.12;

/** Un plot: lo que un sensor entrega de un blanco en un barrido. */
export interface Plot {
  readonly sensorId: string;
  readonly kind: SensorKind;
  /** Instante del cruce de la antena, en segundos de simulación. */
  readonly time: number;
  /** Posición medida en el plano, con el error del sensor. */
  readonly x: number;
  readonly y: number;
  /** Modo A. Null en un plot PSR. */
  readonly code: string | null;
  /** Modo C: altitud de presión de 100 en 100 ft. Null en un PSR o si el piloto apagó el modo C. */
  readonly modeCFt: number | null;
  readonly modeSAddress: string | null;
  readonly flightId: string | null;
  /** SPI: el piloto pulsó IDENT. */
  readonly spi: boolean;
}

/** Posición de una aeronave al final del paso anterior: con ella se interpola el cruce. */
export interface PreviousPosition {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly altFt: number;
}

/**
 * Plots de un sensor en el paso `step`. `aircraft` es el estado al final del paso y `previous`, al
 * comienzo; las dos listas vienen ordenadas por identificador.
 */
export function scan(
  sensor: SensorConfig,
  seed: number,
  step: number,
  aircraft: readonly AircraftState[],
  previous: readonly PreviousPosition[],
): Plot[] {
  const plots: Plot[] = [];
  const sweep = sweepPerStepDeg(sensor);
  const az0 = antennaAzimuthDeg(sensor, step);
  const az1 = antennaAzimuthDeg(sensor, step + 1);
  const b0x = sinDeg(az0);
  const b0y = cosDeg(az0);
  const b1x = sinDeg(az1);
  const b1y = cosDeg(az1);
  const coneTan = tanDeg(sensor.params.coneOfSilenceDeg);
  let p = 0;
  for (const ac of aircraft) {
    while (p < previous.length && (previous[p] as PreviousPosition).id < ac.id) p++;
    // Sin transpondedor no hay respuesta que el SSR pueda recibir.
    if (sensor.kind === 'SSR' && !ac.transponder.on) continue;
    const prev = p < previous.length && (previous[p] as PreviousPosition).id === ac.id ? (previous[p] as PreviousPosition) : null;
    const v1x = ac.x - sensor.x;
    const v1y = ac.y - sensor.y;
    const v0x = prev === null ? v1x : prev.x - sensor.x;
    const v0y = prev === null ? v1y : prev.y - sensor.y;
    // Cruce: al comenzar el paso la aeronave estaba por delante del haz (en sentido horario) y al
    // terminar ya quedó atrás. El borde de un paso es el mismo que el del siguiente, con la misma
    // posición: un blanco se detecta una sola vez por vuelta.
    const ahead = clockwise(b0x, b0y, v0x, v0y);
    const behind = clockwise(v1x, v1y, b1x, b1y);
    if (!(ahead > 0 && behind >= 0)) continue;

    const phi0 = atan2Deg(ahead, b0x * v0x + b0y * v0y);
    const phi1 = atan2Deg(-behind, b1x * v1x + b1y * v1y);
    const span = phi0 - phi1;
    const f = span > 0 ? Math.min(1, Math.max(0, phi0 / span)) : 1;
    const px = v0x + f * (v1x - v0x);
    const py = v0y + f * (v1y - v0y);
    const altFt = prev === null ? ac.pressureAltFt : prev.altFt + f * (ac.pressureAltFt - prev.altFt);
    const range = Math.sqrt(px * px + py * py);
    if (!covers(sensor, range, altFt, coneTan)) continue;

    const rng: RngHolder = { rng: streamSeed(seed, 'det', sensor.id, ac.id, step) };
    const pd = sensor.params.pdNear + ((sensor.params.pdFar - sensor.params.pdNear) * range) / sensor.rangeNm;
    if (uniform(rng) >= pd) continue;
    const rangeError = sensor.params.rangeSigmaNm * gaussian(rng);
    const crossError = range * toRadians(sensor.params.azimuthSigmaDeg * gaussian(rng));
    // Error en coordenadas polares llevado al plano: radial a lo largo de la visual, transversal
    // en el sentido de giro. A primer orden es exacto para errores de décimas de grado.
    const ux = px / range;
    const uy = py / range;
    const x = sensor.x + px + ux * rangeError + uy * crossError;
    const y = sensor.y + py + uy * rangeError - ux * crossError;
    const time = (step + f) * DT_S;
    if (sensor.kind === 'PSR') {
      plots.push({ sensorId: sensor.id, kind: 'PSR', time, x, y, code: null, modeCFt: null, modeSAddress: null, flightId: null, spi: false });
    } else {
      const t = ac.transponder;
      plots.push({
        sensorId: sensor.id,
        kind: 'SSR',
        time,
        x,
        y,
        code: t.code,
        modeCFt: t.modeC ? Math.round(altFt / 100) * 100 : null,
        modeSAddress: sensor.modeS ? t.modeSAddress : null,
        flightId: sensor.modeS ? t.flightId : null,
        spi: t.identUntilStep !== null && step < t.identUntilStep,
      });
    }
  }
  falsePlots(sensor, seed, step, az0, sweep, plots);
  return plots;
}

/** Positivo si `b` está a la derecha de `a` (sentido horario), con x al este e y al norte. */
function clockwise(ax: number, ay: number, bx: number, by: number): number {
  return ay * bx - ax * by;
}

/** Alcance, alcance mínimo, horizonte radar y cono de silencio. */
function covers(sensor: SensorConfig, range: number, altFt: number, coneTan: number): boolean {
  if (range > sensor.rangeNm || range < sensor.params.minRangeNm || range <= 0) return false;
  const horizon = RADAR_HORIZON_FACTOR * (Math.sqrt(Math.max(sensor.elevationFt, 0)) + Math.sqrt(Math.max(altFt, 0)));
  if (range > horizon) return false;
  return altFt - sensor.elevationFt <= range * FT_PER_NM * coneTan;
}

/**
 * Ecos falsos del paso, repartidos en el sector barrido y uniformes en superficie dentro de la
 * cobertura. Salen de un flujo propio del sensor y del paso: no dependen de las aeronaves.
 */
function falsePlots(sensor: SensorConfig, seed: number, step: number, az0: number, sweep: number, plots: Plot[]): void {
  const expected = (sensor.params.falsePlotsPerScan * sweep) / 360;
  if (!(expected > 0)) return;
  const rng: RngHolder = { rng: streamSeed(seed, 'false', sensor.id, step) };
  const whole = Math.floor(expected);
  const count = whole + (uniform(rng) < expected - whole ? 1 : 0);
  const min2 = sensor.params.minRangeNm * sensor.params.minRangeNm;
  const max2 = sensor.rangeNm * sensor.rangeNm;
  for (let i = 0; i < count; i++) {
    const f = uniform(rng);
    const range = Math.sqrt(min2 + (max2 - min2) * uniform(rng));
    const az = az0 + f * sweep;
    plots.push({
      sensorId: sensor.id,
      kind: sensor.kind,
      time: (step + f) * DT_S,
      x: sensor.x + range * sinDeg(az),
      y: sensor.y + range * cosDeg(az),
      code: null,
      modeCFt: null,
      modeSAddress: null,
      flightId: null,
      spi: false,
    });
  }
}
