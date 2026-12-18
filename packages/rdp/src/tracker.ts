/**
 * Seguimiento de pistas (PLAN.md §4.6, CU-04 y CU-05).
 *
 * Una pista de sistema por blanco, alimentada por todos los sensores en orden de tiempo, con un
 * filtro α-β de `dt` variable porque los sensores giran a ritmos distintos. Un plot PSR y uno SSR
 * del mismo avión actualizan la misma pista: eso es la pista combinada, y por eso la pérdida de un
 * sensor no la duplica ni la borra. El tracker no conoce la posición verdadera: solo plots.
 *
 * La asociación no decide plot por plot (N-11). Con aeronaves cercanas, el primer plot que llega
 * se quedaría con la pista más cercana aunque fuera de otra aeronave, y el plot propio llegaría
 * después sin lugar. Por eso los plots de un paso se asignan juntos, mirando también los del paso
 * siguiente, y cada pista toma el plot que mejor le corresponde. Los plots de sensores distintos
 * en un mismo barrido tienen que coincidir entre sí, como en la combinación PSR/SSR de una
 * estación radar: el eco primario de otra aeronave no se mezcla con la pista combinada.
 */

import { compareText, toRadians } from '@atcsims-radar/sim';
import { TRACKER } from './provisional.js';
import { scanPeriodS, type Plot, type SensorConfig, type SensorKind } from './sensor.js';

export type TrackStatus = 'TENTATIVE' | 'CONFIRMED' | 'COASTING';

/** Último plot de un sensor en la pista: con su posición, para combinarlo con los de otro sensor. */
export interface SensorHit {
  readonly sensorId: string;
  time: number;
  x: number;
  y: number;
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

/**
 * Asocia los plots de un paso, ordenados por tiempo, y abre pistas tentativas con los que sobran.
 * `lookahead` son los plots del paso siguiente: compiten por las pistas, pero no se aplican; se
 * aplican en el paso siguiente, cuando les toque ser `plots`. Así un plot que llega primero no le
 * quita la pista a otro que llega una fracción de segundo después y le corresponde mejor.
 */
export function trackPlots(
  tracker: TrackerState,
  sensors: SensorIndex,
  plots: readonly Plot[],
  lookahead: readonly Plot[],
): void {
  const assigned = assign(tracker.tracks, sensors, plots, lookahead);
  const created: Track[] = [];
  plots.forEach((plot, i) => {
    const choice = assigned[i] ?? bestCandidate(created, sensors, plot);
    if (choice === null) {
      const track = newTrack(tracker.nextTrackId++, plot);
      tracker.tracks.push(track);
      created.push(track);
      return;
    }
    update(choice.track, plot, choice.reacquire);
  });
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

/**
 * Régimen del modo C en los últimos barridos, en ft/min. Null si todavía no hay dos.
 *
 * Es lo medido, con la resolución de 100 ft del modo C y el período del sensor: no es el régimen
 * real de la aeronave. El STCA extrapola con él (N-13).
 */
export function verticalRateFpm(track: Track): number | null {
  const first = track.modeC[0];
  const last = track.modeC[track.modeC.length - 1];
  if (first === undefined || last === undefined || last.time <= first.time) return null;
  return ((last.ft - first.ft) * 60) / (last.time - first.time);
}

/** Tendencia del modo C en los últimos barridos. Null si todavía no hay dos. */
export function verticalTrend(track: Track): VerticalTrend | null {
  const fpm = verticalRateFpm(track);
  if (fpm === null) return null;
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
  for (const hit of psrTrack.hits) setHit(ssrTrack, hit);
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
    hits: [{ sensorId: plot.sensorId, time: plot.time, x: plot.x, y: plot.y }],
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

/** Una pista posible para un plot. */
interface Candidate {
  readonly track: Track;
  /** 0: misma dirección de modo S; 1: mismo código; 2: sin identidad que lo confirme. */
  readonly rank: number;
  /** Distancia del plot a lo que se esperaba de la pista, en NM. */
  readonly d: number;
  /**
   * La pista estaba en memoria con una velocidad que ya no explica dónde está la aeronave, y la
   * recupera la identidad del plot: la velocidad se vuelve a medir en lugar de corregirse.
   */
  readonly reacquire: boolean;
}

/**
 * Lo que la evaluación de un plot necesita y no depende de la pista. Los errores típicos se
 * calculan la primera vez que hacen falta: casi ningún par plot-pista pasa del descarte barato.
 */
interface PlotInfo {
  readonly plot: Plot;
  /** Posición del plot en la ventana. */
  readonly index: number;
  readonly sensor: SensorConfig;
  readonly sensors: SensorIndex;
  /** Error típico del plot, en NM. */
  sigma: number | null;
  /**
   * Cota de la ventana de una pista de un solo barrido, sin el movimiento: la del sensor más
   * impreciso en ese punto.
   */
  slackMax: number | null;
}

function plotInfo(sensors: SensorIndex, plot: Plot, index: number): PlotInfo | null {
  const sensor = sensors.get(plot.sensorId);
  return sensor === undefined ? null : { plot, index, sensor, sensors, sigma: null, slackMax: null };
}

function plotSigma(info: PlotInfo): number {
  info.sigma ??= sigmaNm(info.sensor, info.plot.x, info.plot.y);
  return info.sigma;
}

function plotSlackMax(info: PlotInfo): number {
  if (info.slackMax === null) {
    const sigma = plotSigma(info);
    let worst = 0;
    for (const other of info.sensors.values()) worst = Math.max(worst, sigmaNm(other, info.plot.x, info.plot.y));
    info.slackMax = TRACKER.combineNm + TRACKER.gateSigmas * Math.sqrt(sigma * sigma + worst * worst);
  }
  return info.slackMax;
}

/** Plots de la ventana ya asignados, por pista: referencias para combinar. */
type WindowHits = Map<number, Plot[]>;

/**
 * Asignación de una ventana de plots: los del paso y, de los del paso siguiente, los que compiten
 * por alguna pista que podría tomar un plot del paso; los demás no cambiarían nada. Primero los
 * secundarios, que traen identidad, y después los primarios, que se combinan con ellos. Dentro de
 * cada grupo, vecino más cercano global: se ordenan todos los pares plot-pista posibles por
 * identidad y distancia y se toman en ese orden, sin dar a una pista dos plots del mismo sensor.
 * Empates por orden del plot y por identificador de pista. Devuelve la pista de cada plot del paso.
 */
function assign(tracks: readonly Track[], sensors: SensorIndex, plots: readonly Plot[], lookahead: readonly Plot[]): (Candidate | null)[] {
  const result: (Candidate | null)[] = new Array<Candidate | null>(plots.length).fill(null);
  if (tracks.length === 0 || plots.length === 0) return result;
  // Las pistas a alcance de cada plot, con el descarte barato: casi siempre una o ninguna.
  const window: { readonly info: PlotInfo; readonly near: readonly Track[] }[] = [];
  const wanted: Track[] = [];
  for (let i = 0; i < plots.length; i++) {
    const info = plotInfo(sensors, plots[i] as Plot, i);
    if (info === null) continue;
    const near = reachableTracks(tracks, info);
    if (near.length === 0) continue;
    for (const t of near) if (!wanted.includes(t)) wanted.push(t);
    window.push({ info, near });
  }
  if (wanted.length === 0) return result;
  for (let i = 0; i < lookahead.length; i++) {
    const info = plotInfo(sensors, lookahead[i] as Plot, plots.length + i);
    if (info === null || reachableTracks(wanted, info).length === 0) continue;
    window.push({ info, near: reachableTracks(tracks, info) });
  }

  const chosen = new Map<number, Candidate>();
  const windowHits: WindowHits = new Map();
  const taken = new Set<string>();
  for (const kind of ['SSR', 'PSR'] as const) {
    const pairs: { readonly info: PlotInfo; readonly candidate: Candidate }[] = [];
    // Las referencias de combinación de los primarios son los secundarios ya asignados.
    for (const { info, near } of window) {
      if (info.plot.kind !== kind) continue;
      for (const track of near) {
        const candidate = evaluate(track, sensors, info, windowHits);
        if (candidate !== null) pairs.push({ info, candidate });
      }
    }
    pairs.sort(
      (a, b) =>
        a.candidate.rank - b.candidate.rank ||
        a.candidate.d - b.candidate.d ||
        a.info.index - b.info.index ||
        a.candidate.track.id - b.candidate.track.id,
    );
    for (const { info, candidate } of pairs) {
      const slot = `${candidate.track.id}|${info.plot.sensorId}`;
      if (chosen.has(info.index) || taken.has(slot)) continue;
      chosen.set(info.index, candidate);
      taken.add(slot);
      const hits = windowHits.get(candidate.track.id);
      if (hits === undefined) windowHits.set(candidate.track.id, [info.plot]);
      else hits.push(info.plot);
    }
  }
  for (let i = 0; i < plots.length; i++) result[i] = chosen.get(i) ?? null;
  return result;
}

function reachableTracks(tracks: readonly Track[], info: PlotInfo): Track[] {
  const near: Track[] = [];
  for (const track of tracks) if (reachable(track, info)) near.push(track);
  return near;
}

/**
 * Para un plot que sobró: la mejor de las pistas abiertas en este mismo paso, que es como el PSR y
 * el SSR de una aeronave nueva quedan en una sola pista.
 */
function bestCandidate(tracks: readonly Track[], sensors: SensorIndex, plot: Plot): Candidate | null {
  const info = tracks.length === 0 ? null : plotInfo(sensors, plot, 0);
  if (info === null) return null;
  let best: Candidate | null = null;
  for (const track of tracks) {
    if (!reachable(track, info)) continue;
    const c = evaluate(track, sensors, info, null);
    if (c !== null && (best === null || c.rank < best.rank || (c.rank === best.rank && c.d < best.d))) best = c;
  }
  return best;
}

/**
 * Si el plot puede ser de la pista, y con qué prioridad. Un plot SSR prefiere la pista con su
 * dirección de modo S y después la de su código; si no hay, la más cercana, que es como sigue la
 * pista cuando el piloto cambia el código. Ninguna pista toma dos plots del mismo sensor en un
 * barrido.
 */
function evaluate(track: Track, sensors: SensorIndex, info: PlotInfo, references: WindowHits | null): Candidate | null {
  const plot = info.plot;
  const dt = plot.time - track.time;
  const px = plot.x - (track.x + (track.vxKt * dt) / 3600);
  const py = plot.y - (track.y + (track.vyKt * dt) / 3600);
  const d = Math.sqrt(px * px + py * py);
  const reach = withinReach(track, plot, dt);
  const own = track.hits.find((h) => h.sensorId === plot.sensorId);
  if (own !== undefined && plot.time - own.time < 0.5 * scanPeriodS(info.sensor)) return null;
  const gate = gateNm(track, sensors, info, dt);

  if (plot.modeSAddress !== null && track.modeSAddress === plot.modeSAddress) {
    if (d <= gate) return { track, rank: 0, d, reacquire: false };
    return d <= 2 * gate || reach ? { track, rank: 0, d, reacquire: true } : null;
  }
  // Otra dirección de modo S es otra aeronave, por cerca que esté.
  if (plot.modeSAddress !== null && track.modeSAddress !== null) return null;
  // Un modo C imposible de alcanzar en ese tiempo también: dos aeronaves que se cruzan con
  // separación vertical no intercambian sus pistas.
  if (plot.modeCFt !== null && track.modeCFt !== null && Math.abs(plot.modeCFt - track.modeCFt) > verticalGateFt(dt)) {
    return null;
  }
  if (plot.code !== null && track.code === plot.code) {
    if (d <= gate) return { track, rank: 1, d, reacquire: false };
    return reach ? { track, rank: 1, d, reacquire: true } : null;
  }
  if (d > gate) return null;
  // Sin identidad que lo confirme, el plot tiene que coincidir con los de otros sensores que la
  // pista recibió en este mismo barrido, ya aplicados o asignados en esta ventana.
  let nearest = Infinity;
  for (const hit of track.hits) {
    const c = combination(track, sensors, info, hit.sensorId, hit.time, hit.x, hit.y);
    if (c < 0) return null;
    nearest = Math.min(nearest, c);
  }
  for (const ref of references?.get(track.id) ?? []) {
    const c = combination(track, sensors, info, ref.sensorId, ref.time, ref.x, ref.y);
    if (c < 0) return null;
    nearest = Math.min(nearest, c);
  }
  return { track, rank: 2, d: Number.isFinite(nearest) ? nearest : d, reacquire: false };
}

/**
 * Descarte barato, antes de evaluar: más allá del doble de la ventana más ancha posible y fuera de
 * lo que la aeronave pudo volar, ninguna regla de `evaluate` acepta el plot. La mayoría de los
 * pares termina aquí; el resultado es el mismo que evaluarlos todos.
 */
function reachable(track: Track, info: PlotInfo): boolean {
  const plot = info.plot;
  if (track.refuses === plot.kind) return false;
  const dt = plot.time - track.time;
  if (withinReach(track, plot, dt)) return true;
  const px = plot.x - (track.x + (track.vxKt * dt) / 3600);
  const py = plot.y - (track.y + (track.vyKt * dt) / 3600);
  // El margen de 1e-6 NM cubre el redondeo de comparar cuadrados en lugar de distancias.
  const outer =
    2 *
      (track.scans >= 2
        ? TRACKER.gateNm + TRACKER.gateGrowthNmPerS * dt
        : plotSlackMax(info) + (TRACKER.maxSpeedKt * Math.max(dt, 0)) / 3600) +
    1e-6;
  return px * px + py * py <= outer * outer;
}

/**
 * Si la aeronave pudo llegar al plot desde el último de la pista, a la velocidad máxima: con la
 * identidad del plot, la pista en memoria se recupera ahí aunque su velocidad estuviera mal.
 */
function withinReach(track: Track, plot: Plot, dt: number): boolean {
  const dx = plot.x - track.x;
  const dy = plot.y - track.y;
  const reach = TRACKER.gateNm + (TRACKER.maxSpeedKt * dt) / 3600;
  return dx * dx + dy * dy <= reach * reach;
}

/**
 * Distancia del plot a otro de la misma pista, de otro sensor y del mismo barrido, llevado al
 * mismo instante con la velocidad de la pista. Infinito si no es del mismo barrido o es del mismo
 * sensor; −1 si queda fuera de la ventana de combinación, porque entonces el plot es de otra
 * aeronave.
 */
function combination(track: Track, sensors: SensorIndex, info: PlotInfo, sensorId: string, time: number, x: number, y: number): number {
  const plot = info.plot;
  const other = sensors.get(sensorId);
  const dt = plot.time - time;
  if (sensorId === plot.sensorId || other === undefined || Math.abs(dt) >= TRACKER.sameScanS) return Infinity;
  const known = track.scans >= 2;
  const dx = plot.x - (known ? x + (track.vxKt * dt) / 3600 : x);
  const dy = plot.y - (known ? y + (track.vyKt * dt) / 3600 : y);
  const d = Math.sqrt(dx * dx + dy * dy);
  const s = sigmaNm(other, x, y);
  const motion = known ? TRACKER.gateGrowthNmPerS * Math.abs(dt) : (TRACKER.maxSpeedKt * Math.abs(dt)) / 3600;
  const sigma = plotSigma(info);
  const window = TRACKER.combineNm + TRACKER.gateSigmas * Math.sqrt(sigma * sigma + s * s) + motion;
  return d > window ? -1 : d;
}

/**
 * Ventana de asociación. Con velocidad conocida, la fija más lo que crece sin plots. Con un solo
 * barrido la velocidad es desconocida: la ventana es el error de los dos plots más lo que la
 * aeronave pudo volar a la velocidad máxima supuesta. Así, en el mismo barrido, la pista recién
 * abierta no toma el plot de una aeronave a media milla.
 */
function gateNm(track: Track, sensors: SensorIndex, info: PlotInfo, dt: number): number {
  if (track.scans >= 2) return TRACKER.gateNm + TRACKER.gateGrowthNmPerS * dt;
  const plot = info.plot;
  const sigma = plotSigma(info);
  let trackSigma = 0;
  for (const hit of track.hits) {
    const other = sensors.get(hit.sensorId);
    if (other !== undefined) trackSigma = Math.max(trackSigma, sigmaNm(other, plot.x, plot.y));
  }
  return (
    TRACKER.combineNm +
    TRACKER.gateSigmas * Math.sqrt(sigma * sigma + trackSigma * trackSigma) +
    (TRACKER.maxSpeedKt * Math.max(dt, 0)) / 3600
  );
}

/** Error típico de un plot del sensor en ese punto: el de distancia y el de azimut a esa distancia. */
function sigmaNm(sensor: SensorConfig, x: number, y: number): number {
  const dx = x - sensor.x;
  const dy = y - sensor.y;
  const cross = Math.sqrt(dx * dx + dy * dy) * toRadians(sensor.params.azimuthSigmaDeg);
  const along = sensor.params.rangeSigmaNm;
  return Math.sqrt(along * along + cross * cross);
}

function verticalGateFt(dt: number): number {
  return TRACKER.verticalGateFt + TRACKER.maxVerticalFtPerS * dt;
}

function update(track: Track, plot: Plot, reacquire: boolean): void {
  const dt = plot.time - track.time;
  const newScan = dt >= TRACKER.sameScanS;
  if (newScan) {
    track.history.push({ x: track.x, y: track.y });
    if (track.history.length > HISTORY_LENGTH) track.history.shift();
  }
  if (newScan && (track.scans === 1 || reacquire)) {
    // Segundo barrido, o pista recuperada por su identidad: la velocidad sale de los dos plots.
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
  setHit(track, plot);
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

function setHit(track: Track, from: { readonly sensorId: string; readonly time: number; readonly x: number; readonly y: number }): void {
  const hit = track.hits.find((h) => h.sensorId === from.sensorId);
  if (hit !== undefined) {
    if (from.time >= hit.time) [hit.time, hit.x, hit.y] = [from.time, from.x, from.y];
    return;
  }
  track.hits.push({ sensorId: from.sensorId, time: from.time, x: from.x, y: from.y });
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
