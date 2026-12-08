/**
 * Reloj común y puestos de una sesión multipuesto (N-09, PLAN.md §5.3), sin Firestore: tres puestos
 * con relojes desfasados se pasan eventos y cambios del reloj por una red simulada con demoras, una
 * de ellas mayor que el margen. Todos tienen que terminar en el mismo estado, que además es el que
 * da repetir el registro de cualquiera de ellos.
 */

import { describe, expect, it } from 'vitest';
import { scenarioPlans, SSR_BLOCKS } from '../../fdp/test/harness.js';
import { farMssr, mssr, psr } from '../../rdp/test/harness.js';
import { scenario, scenarioSpecs, testBase } from '../../sim/test/fixtures.js';
import {
  advanceTo,
  canonicalJson,
  changeClock,
  clockOffset,
  clockStep,
  ENGINE_VERSION,
  eventStep,
  joinStation,
  openSession,
  replay,
  requestClock,
  rewindTo,
  runLog,
  SNAPSHOT_SETTLE_S,
  startClock,
  stateHash,
  stationClock,
  stationReceive,
  stationSend,
  stationSnapshot,
  stationTick,
  type OwnEvent,
  type SessionClock,
  type SessionEvent,
  type SessionSetup,
  type Station,
} from '../src/index.js';

const base = testBase({ qnhHpa: 1009 });
const setup: SessionSetup = {
  base,
  sensors: [psr(), mssr(), farMssr()],
  fdp: { qnhHpa: base.qnhHpa, ssrBlocks: SSR_BLOCKS },
  seed: 20261208,
  aircraft: scenarioSpecs(12),
  plans: scenarioPlans(scenario(base, 12)),
};

const T0 = 1_765_000_000_000;

describe('reloj común', () => {
  it('el paso sale del ancla, la velocidad y la hora del servidor', () => {
    const clock = startClock(100, T0);
    expect(clockStep(clock, T0)).toBe(100);
    expect(clockStep(clock, T0 + 1000)).toBe(104);
    expect(clockStep(clock, T0 + 1249)).toBe(104);
    expect(clockStep({ ...clock, speed: 2 }, T0 + 1000)).toBe(108);
    expect(clockStep({ ...clock, paused: true }, T0 + 60_000)).toBe(100);
    // Antes del ancla se extrapola hacia atrás, sin bajar de cero.
    expect(clockStep(clock, T0 - 1000)).toBe(96);
    expect(clockStep(clock, T0 - 1_000_000)).toBe(0);
  });

  it('un cambio rige un margen después, y todos se detienen en el mismo paso', () => {
    const clock = startClock(0, T0);
    const paused = changeClock(clock, T0 + 10_000, { paused: true });
    expect(paused).toEqual({ refStep: 44, refServerMs: T0 + 11_000, speed: 1, paused: true });
    expect(clockStep(paused, T0 + 10_500)).toBe(44);
    expect(clockStep(paused, T0 + 99_000)).toBe(44);
    const resumed = changeClock(paused, T0 + 20_000, { paused: false, speed: 4 });
    expect(clockStep(resumed, T0 + 21_000)).toBe(44);
    expect(clockStep(resumed, T0 + 22_000)).toBe(60);
  });

  it('el desfase sale de la medición con menos demora', () => {
    expect(clockOffset([])).toBeNull();
    const offset = clockOffset([
      { sentMs: 1000, serverMs: 5900, receivedMs: 1800 },
      { sentMs: 2000, serverMs: 6550, receivedMs: 2100 },
      { sentMs: 3000, serverMs: 7700, receivedMs: 3600 },
    ]);
    expect(offset).toBe(6550 - 2050);
  });

  it('un evento se programa un segundo después del paso actual', () => {
    expect(eventStep(100)).toBe(104);
    expect(eventStep(100, 2)).toBe(108);
  });
});

describe('volver a un paso ya simulado', () => {
  it('da el mismo estado y los mismos avisos que llegar a él de corrido', () => {
    const straight = openSession(setup);
    advanceTo(straight, 800);
    const back = openSession(setup);
    advanceTo(back, 1000);
    rewindTo(back, 800);
    expect(canonicalJson(back.state)).toBe(canonicalJson(straight.state));
    expect(back.notices).toEqual(straight.notices);
  });
});

/** Una red simulada: cada envío llega a cada uno de los demás puestos con su demora. */
interface Packet {
  readonly at: number;
  readonly order: number;
  readonly to: number;
  readonly event?: SessionEvent;
  readonly clock?: SessionClock;
}

/** Hora del servidor − hora local, de verdad, y lo que cada puesto estimó (con error). */
const TRUE_OFFSETS = [0, -420, 310];
const ESTIMATED_OFFSETS = [0, -455, 338];
const AUTHORS = ['ins', 'ctl', 'pil'];
/** Demoras de la red, en ms, en orden de envío. La de 1600 pasa del margen de 1 s. */
const LATENCIES = [180, 420, 260, 650, 90, 1600, 300, 510, 140, 380];

class Network {
  private packets: Packet[] = [];
  private sent = 0;

  publish(from: number, serverMs: number, payload: { event?: SessionEvent; clock?: SessionClock }, stations: number): void {
    for (let to = 0; to < stations; to++) {
      if (to === from) continue;
      const latency = LATENCIES[this.sent % LATENCIES.length] as number;
      this.packets.push({ at: serverMs + latency, order: this.sent++, to, ...payload });
    }
  }

  due(serverMs: number): Packet[] {
    const ready = this.packets.filter((p) => p.at <= serverMs).sort((a, b) => a.at - b.at || a.order - b.order);
    this.packets = this.packets.filter((p) => p.at > serverMs);
    return ready;
  }
}

function join(index: number, clock: SessionClock, serverMs: number, events: readonly SessionEvent[] = [], snapshotJson?: string): Station {
  const result = joinStation(
    setup,
    {
      author: AUTHORS[index] as string,
      engineVersion: ENGINE_VERSION,
      clock,
      offsetMs: ESTIMATED_OFFSETS[index] as number,
      ...(snapshotJson === undefined ? {} : { snapshot: snapshotJson }),
    },
    events,
    serverMs - (TRUE_OFFSETS[index] as number),
  );
  if (!result.ok) throw new Error('no entró');
  return result.station;
}

describe('puestos de una sesión', () => {
  it('no entra un puesto con otra versión del motor', () => {
    const result = joinStation(setup, { author: 'ctl', engineVersion: 'ref-00000000', clock: startClock(0, T0), offsetMs: 0 }, [], T0);
    expect(result).toEqual({ ok: false, reason: 'ENGINE_VERSION', session: 'ref-00000000', station: ENGINE_VERSION });
  });

  it('no hay snapshot que guardar hasta que un estado guardado queda atrás del margen', () => {
    const joined = joinStation(setup, { author: 'ins', engineVersion: ENGINE_VERSION, clock: startClock(0, T0), offsetMs: 0 }, [], T0);
    if (!joined.ok) throw new Error('no entró');
    const host = joined.station;
    expect(stationSnapshot(host)).toBeNull();
    stationTick(host, T0 + 30_000);
    const saved = stationSnapshot(host);
    expect(saved?.step).toBe(stepsAt(20));
    // Retomar desde él y avanzar da el mismo estado que el puesto.
    const resumed = joinStation(setup, { author: 'pil', engineVersion: ENGINE_VERSION, clock: startClock(0, T0), offsetMs: 0, snapshot: saved?.json ?? '' }, [], T0 + 30_000);
    if (!resumed.ok) throw new Error('no entró');
    expect(stateHash(resumed.station.session.state)).toBe(stateHash(host.session.state));
  });

  it('tres puestos con relojes desfasados y una red lenta terminan en el mismo estado', () => {
    const net = new Network();
    let clock = startClock(0, T0);
    const stations: (Station | null)[] = [join(0, clock, T0), join(1, clock, T0), null];
    const local = (i: number, serverMs: number) => serverMs - (TRUE_OFFSETS[i] as number);

    const send = (i: number, serverMs: number, event: OwnEvent) => {
      const station = stations[i];
      if (station === null || station === undefined) throw new Error('sin puesto');
      stationTick(station, local(i, serverMs));
      net.publish(i, serverMs, { event: stationSend(station, event) }, stations.length);
    };
    const changeAt = (serverMs: number, change: { speed?: number; paused?: boolean }) => {
      const host = stations[0] as Station;
      clock = requestClock(host, local(0, serverMs), change);
      stationClock(host, clock, local(0, serverMs));
      net.publish(0, serverMs, { clock }, stations.length);
    };

    const END = T0 + 260_000;
    for (let serverMs = T0; serverMs <= END; serverMs += 250) {
      for (const packet of net.due(serverMs)) {
        const station = stations[packet.to];
        if (station === null || station === undefined) continue;
        if (packet.event !== undefined) stationReceive(station, packet.event);
        if (packet.clock !== undefined) stationClock(station, packet.clock, local(packet.to, serverMs));
      }
      stations.forEach((s, i) => s && stationTick(s, local(i, serverMs)));

      const t = serverMs - T0;
      if (t === 20_000) send(1, serverMs, { kind: 'INSTRUCTION', aircraftId: 'AC00', instructionId: 'tx1/0', instruction: { kind: 'HEADING', headingDeg: 135, turn: 'LEFT' } });
      if (t === 30_000) send(1, serverMs, { kind: 'INSTRUCTION', aircraftId: 'AC03', instructionId: 'tx2/0', instruction: { kind: 'LEVEL_CHANGE', altitudeFt: 5000, reference: 'ALT' } });
      if (t === 45_000) send(0, serverMs, { kind: 'SENSOR', sensorId: 'mssr-test', enabled: false });
      if (t === 60_000) send(1, serverMs, { kind: 'INSTRUCTION', aircraftId: 'AC05', instructionId: 'tx3/0', instruction: { kind: 'SPEED_RESTRICTION', iasKt: 210 } });
      if (t === 75_000) send(0, serverMs, { kind: 'SENSOR', sensorId: 'mssr-test', enabled: true });
      if (t === 90_000) changeAt(serverMs, { paused: true });
      if (t === 100_000) changeAt(serverMs, { paused: false, speed: 2 });
      // El pseudopiloto llega tarde: entra con el último snapshot asentado del anfitrión y los eventos posteriores.
      if (t === 120_000) {
        const host = stations[0] as Station;
        const saved = stationSnapshot(host);
        if (saved === null) throw new Error('sin snapshot');
        expect(saved.step).toBeLessThanOrEqual(host.session.state.sim.step - stepsAt(SNAPSHOT_SETTLE_S));
        const late = join(2, clock, serverMs, host.session.events, saved.json);
        // La primera lectura de la base le entrega todos los eventos, también los que ya están en el snapshot.
        for (const event of host.session.events) stationReceive(late, event);
        stations[2] = late;
      }
      if (t === 150_000) send(2, serverMs, { kind: 'PILOT_SQUAWK', aircraftId: 'AC05', code: '7000' });
      if (t === 180_000) send(1, serverMs, { kind: 'INSTRUCTION', aircraftId: 'AC07', instructionId: 'tx4/0', instruction: { kind: 'DIRECT', fix: 'WEST' } });
      if (t === 240_000) changeAt(serverMs, { paused: true });
    }

    const all = stations as Station[];
    const steps = all.map((s) => s.session.state.sim.step);
    expect(new Set(steps).size).toBe(1);
    expect(steps[0]).toBeGreaterThan(stepsAt(200));
    const hashes = all.map((s) => stateHash(s.session.state));
    expect(new Set(hashes).size).toBe(1);
    // El que llegó tarde tiene solo los eventos posteriores a su snapshot.
    expect(all.map((s) => s.session.events.length)).toEqual([7, 7, 2]);
    // Alguno recibió un evento después de su paso y rehízo; el resultado es el mismo.
    expect(all.reduce((n, s) => n + s.late, 0)).toBeGreaterThan(0);
    // Cada uno cuenta los ajenos una vez, aunque la red se los entregue de nuevo, y los tardíos están entre ellos.
    expect(all.map((s) => s.received)).toEqual([5, 3, 1]);
    for (const s of all) expect(s.late).toBeLessThanOrEqual(s.received);

    // Repetir desde el comienzo el registro de un puesto que estuvo desde el comienzo da ese mismo estado.
    for (const station of all.slice(0, 2)) {
      const result = replay(JSON.parse(JSON.stringify(runLog(setup, station.session))) as ReturnType<typeof runLog>);
      expect(result.hash).toBe(hashes[0]);
    }
  }, 60_000);
});

function stepsAt(seconds: number): number {
  return seconds * 4;
}
