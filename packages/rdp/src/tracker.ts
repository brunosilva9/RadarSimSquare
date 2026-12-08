/**
 * Seguimiento de pistas (PLAN.md §4.6, CU-04 y CU-05).
 *
 * Una pista de sistema por blanco, alimentada por todos los sensores en orden de tiempo, con un
 * filtro α-β de `dt` variable porque los sensores giran a ritmos distintos. Un plot PSR y uno SSR
 * del mismo avión actualizan la misma pista: eso es la pista combinada, y por eso la pérdida de un
 * sensor no la duplica ni la borra. El tracker no conoce la posición verdadera: solo plots.
 */

import { compareText } from '@atcsims-radar/sim';
import { TRACKER } from './provisional.js';
import { scanPeriodS, type Plot, type SensorConfig, type SensorKind } from './sensor.js';

export type TrackStatus = 'TENTATIVE' | 'CONFIRMED' | 'COASTING';

/** Último plot de un sensor en la pista. */
export interface SensorHit {
  readonly sensorId: string;
  time: number;
}

export interface TrackPoint {
  readonly x: number;
  readonly y: number;
}

export interface ModeCSample {
  readonly ft: number;
  readonly time: number;
}

export interface Track {
  /** Estable mientras la pista vive; cada puesto asigna el mismo porque procesa lo mismo. */
  readonly id: number;
  status: TrackStatus;
  /** Posición filtrada en el instante `time`, en NM. */
  x: number;
  y: number;
  /** Velocidad sobre el suelo en nudos, componentes este y norte. */
  vxKt: number;
  vyKt: number;
  /** Instante del último plot, en segundos. */
  time: number;
  /** Barridos con plot. Dos plots de sensores distintos en el mismo barrido cuentan uno. */
  scans: number;
  /** Último plot de cada sensor, ordenado por sensor. */
  hits: SensorHit[];
  code: string | null;
  /** Nivel reportado: el último modo C. */
  modeCFt: number | null;
  /** Modos C de los últimos `verticalTrendWindowS` segundos, uno por barrido, para la tendencia vertical. */
  modeC: ModeCSample[];
  modeSAddress: string | null;
  flightId: string | null;
  spi: boolean;
  /** Posiciones de los barridos anteriores, la más vieja primero (historia de 1 a 5). */
  history: TrackPoint[];
  /** Tras una desasociación manual, el tipo de plot que esta pista ya no acepta. */
  refuses: SensorKind | null;
}

export const HISTORY_LENGTH = 5;

/** Sensores de la sesión, por identificador. */
export type SensorIndex = ReadonlyMap<string, SensorConfig>;

export function indexSensors(sensors: readonly SensorConfig[]): SensorIndex {
  return new Map(sensors.map((s) => [s.id, s]));
}

/** El estado del tracker es parte del estado de `rdp`. */
export interface TrackerState {
  tracks: Track[];
  nextTrackId: number;
}

/** Pone un plot en una pista existente o abre una tentativa. Los plots llegan en orden de tiempo. */
export function trackPlot(tracker: TrackerState, sensors: SensorIndex, plot: Plot): void {
  const track = associate(tracker.tracks, sensors, plot);
  if (track === null) {
    tracker.tracks.push(newTrack(tracker.nextTrackId++, plot));
    return;
  }
  update(track, plot);
}

/**
 * Al final del paso: una pista sin plot por más de barrido y medio pasa a memoria (la tentativa
 * se borra) y una en memoria por más de `coastScans` barridos se da de baja. Devuelve las pistas
 * confirmadas que se dieron de baja; las tentativas, casi siempre ecos falsos, no se informan.
 */
export function ageTracks(tracker: TrackerState, sensors: SensorIndex, now: number): number[] {
  const dropped: number[] = [];
  tracker.tracks = tracker.tracks.filter((track) => {
    const period = expectedPeriod(track, sensors);
    const silent = now - track.time;
    if (track.status === 'TENTATIVE') return silent <= 1.5 * period;
    if (silent > (TRACKER.coastScans + 0.5) * period) {
      dropped.push(track.id);
      return false;
    }
    if (silent > 1.5 * period) track.status = 'COASTING';
    return true;
  });
  return dropped;
}

/** Posición prevista de la pista en un instante: en memoria, la pantalla la sigue moviendo. */
export function trackPositionAt(track: Track, time: number): TrackPoint {
  const dt = time - track.time;
  return { x: track.x + (track.vxKt * dt) / 3600, y: track.y + (track.vyKt * dt) / 3600 };
}

/** Qué sensores ven hoy la pista: ambos es la pista combinada de CU-04. */
export interface TrackSources {
  readonly psr: boolean;
  readonly ssr: boolean;
}

export function trackSources(track: Track, sensors: SensorIndex, now: number): TrackSources {
  let psr = false;
  let ssr = false;
  for (const hit of track.hits) {
    const sensor = sensors.get(hit.sensorId);
    if (sensor === undefined || now - hit.time > 1.5 * scanPeriodS(sensor)) continue;
    if (sensor.kind === 'PSR') psr = true;
    else ssr = true;
  }
  return { psr, ssr };
}

export type VerticalTrend = 'CLIMB' | 'DESCEND' | 'LEVEL';

/** Tendencia del modo C en los últimos barridos. Null si todavía no hay dos. */
export function verticalTrend(track: Track): VerticalTrend | null {
  const first = track.modeC[0];
  const last = track.modeC[track.modeC.length - 1];
  if (first === undefined || last === undefined || last.time <= first.time) return null;
  const fpm = ((last.ft - first.ft) * 60) / (last.time - first.time);
  if (fpm >= TRACKER.verticalTrendFpm) return 'CLIMB';
  if (fpm <= -TRACKER.verticalTrendFpm) return 'DESCEND';
  return 'LEVEL';
}

export type ManualProblem = 'UNKNOWN_TRACK' | 'NOT_COMBINED' | 'NOT_ASSOCIABLE';

/**
 * Desasociación manual: la pista combinada se parte en una SSR, que conserva el identificador y
 * la identidad, y una PSR nueva. Ninguna de las dos vuelve a tomar los plots de la otra hasta que
 * el controlador las asocie.
 */
export function dissociate(tracker: TrackerState, sensors: SensorIndex, trackId: number, now: number): ManualProblem | null {
  const track = tracker.tracks.find((t) => t.id === trackId);
  if (track === undefined) return 'UNKNOWN_TRACK';
  const sources = trackSources(track, sensors, now);
  if (!sources.psr || !sources.ssr) return 'NOT_COMBINED';
  const psrHits = track.hits.filter((h) => sensors.get(h.sensorId)?.kind === 'PSR');
  const psr: Track = {
    ...track,
    id: tracker.nextTrackId++,
    hits: psrHits.map((h) => ({ ...h })),
    code: null,
    modeCFt: null,
    modeC: [],
    modeSAddress: null,
    flightId: null,
    spi: false,
    history: [...track.history],
    refuses: 'SSR',
  };
  track.hits = track.hits.filter((h) => sensors.get(h.sensorId)?.kind !== 'PSR');
  track.refuses = 'PSR';
  tracker.tracks.push(psr);
  return null;
}

/**
 * Asociación manual de una pista PSR con una SSR: queda la SSR, con su identificador e identidad,
 * y vuelve a aceptar plots de los dos tipos.
 */
export function associateManually(
  tracker: TrackerState,
  sensors: SensorIndex,
  first: number,
  second: number,
  now: number,
): ManualProblem | null {
  const a = tracker.tracks.find((t) => t.id === first);
  const b = tracker.tracks.find((t) => t.id === second);
  if (a === undefined || b === undefined || a === b) return 'UNKNOWN_TRACK';
  const sa = trackSources(a, sensors, now);
  const sb = trackSources(b, sensors, now);
  const ssrTrack = sa.ssr && !sb.ssr ? a : sb.ssr && !sa.ssr ? b : null;
  if (ssrTrack === null) return 'NOT_ASSOCIABLE';
  const psrTrack = ssrTrack === a ? b : a;
  for (const hit of psrTrack.hits) setHit(ssrTrack, hit.sensorId, hit.time);
  ssrTrack.refuses = null;
  tracker.tracks = tracker.tracks.filter((t) => t !== psrTrack);
  return null;
}

/** Grupos de pistas con el mismo código de modo A (aviso de código duplicado). */
export interface DuplicateCode {
  readonly code: string;
  readonly trackIds: readonly number[];
}

export function duplicateCodes(tracks: readonly Track[]): DuplicateCode[] {
  const byCode = new Map<string, number[]>();
  for (const track of tracks) {
    if (track.status === 'TENTATIVE' || track.code === null) continue;
    const ids = byCode.get(track.code);
    if (ids === undefined) byCode.set(track.code, [track.id]);
    else ids.push(track.id);
  }
  return [...byCode.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([code, ids]) => ({ code, trackIds: [...ids].sort((x, y) => x - y) }))
    .sort((x, y) => compareText(x.code, y.code));
}

function newTrack(id: number, plot: Plot): Track {
  const track: Track = {
    id,
    status: 'TENTATIVE',
    x: plot.x,
    y: plot.y,
    vxKt: 0,
    vyKt: 0,
    time: plot.time,
    scans: 1,
    hits: [{ sensorId: plot.sensorId, time: plot.time }],
    code: null,
    modeCFt: null,
    modeC: [],
    modeSAddress: null,
    flightId: null,
    spi: false,
    history: [],
    refuses: null,
  };
  takeIdentity(track, plot);
  return track;
}

/**
 * Elige la pista del plot. Un plot SSR prefiere la pista con su dirección de modo S y después la
 * de su código; si no hay, la más cercana, que es como sigue la pista cuando el piloto cambia el
 * código. Un plot PSR va a la más cercana. Ninguna pista toma dos plots del mismo sensor en un
 * barrido. Empates por identificador.
 */
function associate(tracks: readonly Track[], sensors: SensorIndex, plot: Plot): Track | null {
  const sensor = sensors.get(plot.sensorId);
  if (sensor === undefined) return null;
  const sameScan = 0.5 * scanPeriodS(sensor);
  let byAddress: Track | null = null;
  let byAddressD = Infinity;
  let byCode: Track | null = null;
  let byCodeD = Infinity;
  let nearest: Track | null = null;
  let nearestD = Infinity;
  for (const track of tracks) {
    if (track.refuses === plot.kind) continue;
    const hit = track.hits.find((h) => h.sensorId === plot.sensorId);
    if (hit !== undefined && plot.time - hit.time < sameScan) continue;
    const d = distanceToPrediction(track, plot);
    const gate = gateNm(track, plot.time - track.time);
    if (plot.modeSAddress !== null && track.modeSAddress === plot.modeSAddress && d <= 2 * gate) {
      if (d < byAddressD) [byAddress, byAddressD] = [track, d];
      continue;
    }
    if (d > gate) continue;
    // Otra dirección de modo S es otra aeronave, por cerca que esté.
    if (plot.modeSAddress !== null && track.modeSAddress !== null) continue;
    // Un modo C imposible de alcanzar en ese tiempo también: dos aeronaves que se cruzan con
    // separación vertical no intercambian sus pistas.
    if (plot.modeCFt !== null && track.modeCFt !== null && Math.abs(plot.modeCFt - track.modeCFt) > verticalGateFt(plot.time - track.time)) {
      continue;
    }
    if (plot.code !== null && track.code === plot.code && d < byCodeD) [byCode, byCodeD] = [track, d];
    if (d < nearestD) [nearest, nearestD] = [track, d];
  }
  return byAddress ?? byCode ?? nearest;
}

function distanceToPrediction(track: Track, plot: Plot): number {
  const p = trackPositionAt(track, plot.time);
  const dx = plot.x - p.x;
  const dy = plot.y - p.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Con un solo barrido la velocidad es desconocida y la ventana cubre la máxima supuesta. */
function gateNm(track: Track, dt: number): number {
  if (track.scans < 2) return TRACKER.gateNm + (TRACKER.maxSpeedKt * dt) / 3600;
  return TRACKER.gateNm + TRACKER.gateGrowthNmPerS * dt;
}

function verticalGateFt(dt: number): number {
  return TRACKER.verticalGateFt + TRACKER.maxVerticalFtPerS * dt;
}

function update(track: Track, plot: Plot): void {
  const dt = plot.time - track.time;
  const newScan = dt >= TRACKER.sameScanS;
  if (newScan) {
    track.history.push({ x: track.x, y: track.y });
    if (track.history.length > HISTORY_LENGTH) track.history.shift();
  }
  if (newScan && track.scans === 1) {
    // Segundo barrido: la velocidad sale de los dos plots.
    track.vxKt = ((plot.x - track.x) * 3600) / dt;
    track.vyKt = ((plot.y - track.y) * 3600) / dt;
    track.x = plot.x;
    track.y = plot.y;
  } else {
    const p = trackPositionAt(track, plot.time);
    const rx = plot.x - p.x;
    const ry = plot.y - p.y;
    track.x = p.x + TRACKER.alpha * rx;
    track.y = p.y + TRACKER.alpha * ry;
    // En el mismo barrido el intervalo es casi nulo: la velocidad no se toca.
    if (newScan) {
      track.vxKt += (TRACKER.beta * rx * 3600) / dt;
      track.vyKt += (TRACKER.beta * ry * 3600) / dt;
    }
  }
  track.time = plot.time;
  if (newScan) track.scans++;
  if (track.scans >= TRACKER.confirmScans) track.status = 'CONFIRMED';
  setHit(track, plot.sensorId, plot.time);
  takeIdentity(track, plot);
}

function takeIdentity(track: Track, plot: Plot): void {
  if (plot.kind !== 'SSR') return;
  track.code = plot.code;
  track.modeCFt = plot.modeCFt;
  track.spi = plot.spi;
  if (plot.modeSAddress !== null) track.modeSAddress = plot.modeSAddress;
  if (plot.flightId !== null) track.flightId = plot.flightId;
  if (plot.modeCFt === null) {
    track.modeC = [];
    return;
  }
  const last = track.modeC[track.modeC.length - 1];
  if (last !== undefined && plot.time - last.time < TRACKER.sameScanS) return;
  track.modeC.push({ ft: plot.modeCFt, time: plot.time });
  // Se conserva la muestra justo anterior a la ventana, para que la ventana quede cubierta entera.
  const from = plot.time - TRACKER.verticalTrendWindowS;
  while (track.modeC.length > 2 && (track.modeC[1] as ModeCSample).time <= from) track.modeC.shift();
}

function setHit(track: Track, sensorId: string, time: number): void {
  const hit = track.hits.find((h) => h.sensorId === sensorId);
  if (hit !== undefined) {
    hit.time = Math.max(hit.time, time);
    return;
  }
  track.hits.push({ sensorId, time });
  track.hits.sort((a, b) => compareText(a.sensorId, b.sensorId));
}

/**
 * Período esperado entre plots: el del sensor más rápido que la vio. Toda pista nace de un plot de
 * un sensor de la sesión, así que siempre hay uno; si no, se la da de baja en el paso.
 */
function expectedPeriod(track: Track, sensors: SensorIndex): number {
  let period = Infinity;
  for (const hit of track.hits) {
    const sensor = sensors.get(hit.sensorId);
    if (sensor !== undefined) period = Math.min(period, scanPeriodS(sensor));
  }
  return Number.isFinite(period) ? period : 0;
}
