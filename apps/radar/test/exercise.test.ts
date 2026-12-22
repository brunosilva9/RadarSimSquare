/**
 * El tránsito de un ejercicio en el motor (N-08): los vuelos de ATCsimS entran a su hora, por su
 * procedimiento, con su plan; lo que no se puede ubicar se lista con el motivo y lo supuesto se
 * declara.
 */

import { describe, expect, it } from 'vitest';

import { generateTraffic, type Flight, type GeneratedFlight, type Procedure } from '@brunosilva9/atcsims-core';

import { DEFAULT_SAFETY, rdpConfig } from '@atcsims-radar/rdp';
import { buildFrame } from '@atcsims-radar/scope';
import { addEvent, advanceTo, createSession, initialState } from '@atcsims-radar/session';
import { createSimState, findFix, planeBearingDeg, stepsFor } from '@atcsims-radar/sim';

import { AIRCRAFT_TYPES, CATEGORY_PERFORMANCE, PERFORMANCE } from '../../../packages/sim/test/fixtures.js';
import type { NavBase } from '../src/navdata/types.js';
import { buildWorld, type RadarWorld } from '../src/world/build.js';
import { entryEvents, EXERCISE_AUTHOR, fromGenerated, fromScenario, placeFlights, type ExerciseFlight } from '../src/world/exercise.js';
import { testSensors } from '../src/world/testSensors.js';
import { base, fix } from './fixtures.js';

/** Un procedimiento con las distancias que el generador necesita para calcular las horas. */
function procedureWith(ident: string, type: 'STAR' | 'SID', fixes: readonly string[]): Procedure {
  const n = fixes.length;
  return {
    ident,
    type,
    runway: '17L',
    configuration: 'SUR',
    requiresSivigats: false,
    entryFix: type === 'STAR' ? (fixes[0] ?? null) : null,
    exitFix: fixes[n - 1] ?? '',
    totalDistNm: (n - 1) * 15,
    legs: fixes.map((f, i) => ({ seq: i + 1, fix: f, distToEndNm: (n - 1 - i) * 15, legDistNm: i === 0 ? null : 15 })),
  };
}

const SCEL = { icao: 'SCEL', name: 'Santiago', lat: -33.393, lon: -70.786 };

function nav(overrides: Partial<NavBase> = {}): NavBase {
  return base({
    fixes: [
      fix('ALFA', 'WAYPOINT', -33.0, -70.3),
      fix('BRAVO', 'WAYPOINT', -33.2, -70.6),
      fix('CHARLY', 'WAYPOINT', -33.35, -70.75),
      fix('NOPOS', 'WAYPOINT', null, null),
      fix('DELTA', 'WAYPOINT', -33.6, -70.9),
    ],
    procedures: [
      procedureWith('ALFA1A', 'STAR', ['ALFA', 'BRAVO', 'CHARLY']),
      procedureWith('NOPOS1A', 'STAR', ['NOPOS', 'BRAVO', 'CHARLY']),
      procedureWith('DELTA1', 'SID', ['DELTA']),
    ],
    aerodromes: [SCEL],
    performance: PERFORMANCE,
    categoryPerformance: CATEGORY_PERFORMANCE,
    aircraftTypes: AIRCRAFT_TYPES,
    ssrBlocks: [{ base: '5110', series: '51', codes: ['5110', '5111', '5112', '5113'] }],
    ...overrides,
  });
}

function worldOf(n: NavBase): RadarWorld {
  const outcome = buildWorld(n);
  if (outcome.world === null) throw new Error(`sin mundo: ${outcome.problem}`);
  return outcome.world;
}

const START = 12 * 60;

function flight(overrides: Partial<ExerciseFlight> & Pick<ExerciseFlight, 'id'>): ExerciseFlight {
  return {
    callsign: `LAN${overrides.id}`,
    ssr: '5110',
    icaoType: 'A320',
    tasKt: 450,
    adep: 'SPJC',
    ades: 'SCEL',
    kind: 'ARRIVAL',
    procedureIdent: 'ALFA1A',
    route: null,
    entryTime: START + 5,
    levelFt: 18_000,
    profileEntry: null,
    ...overrides,
  };
}

describe('de ATCsimS al ejercicio', () => {
  it('los vuelos generados se numeran y su nivel pasa a pies', () => {
    const generated: GeneratedFlight[] = [
      { callsign: 'LAN100', ssr: '5110', icaoType: 'A320', tasKt: 450, adep: 'SPJC', ades: 'SCEL', registration: null, kind: 'ARRIVAL', procedureIdent: 'ALFA1A', entryTime: 725, levelFl: 180 },
    ];
    expect(fromGenerated(generated)).toEqual([
      { id: 'F01', callsign: 'LAN100', ssr: '5110', icaoType: 'A320', tasKt: 450, adep: 'SPJC', ades: 'SCEL', kind: 'ARRIVAL', procedureIdent: 'ALFA1A', route: null, entryTime: 725, levelFt: 18_000, profileEntry: null },
    ]);
  });

  it('los de un escenario traen la ruta de sus tramos y entran a su nivel de crucero (N-16)', () => {
    const leg = (seq: number, fixIdent: string, levelFt: number) => ({ seq, fix: fixIdent, levelFt, eto: 725 + seq, revisedEto: null, ato: null, gsKt: 300, sourceGsKt: null, legDistNm: 15, legTimeMin: 3, delayMin: 0, assignedSpeedKt: null, restriction: null });
    const scenarioFlight = {
      id: 'abc',
      callsign: 'SKU10',
      ssr: '5111',
      icaoType: 'A320',
      registration: null,
      tasKt: 440,
      adep: 'SCFA',
      ades: 'SCEL',
      operator: 'SKU',
      kind: 'ARRIVAL',
      procedureIdent: 'ALFA1A',
      airway: null,
      cruiseLevelFt: 21_000,
      entryTime: 725,
      transferFix: null,
      legs: [leg(1, 'ALFA', 19_000), leg(2, 'BRAVO', 15_000)],
    } as unknown as Flight;
    const [converted] = fromScenario([scenarioFlight]);
    // El perfil de ATCsimS cruza ALFA a 19000 ft: queda anotado, pero entra a su crucero.
    expect(converted).toMatchObject({ id: 'abc', route: ['ALFA', 'BRAVO'], levelFt: 21_000, profileEntry: { fix: 'ALFA', levelFt: 19_000 } });

    const atCruise = { ...scenarioFlight, legs: [leg(1, 'ALFA', 21_000), leg(2, 'BRAVO', 15_000)] } as unknown as Flight;
    const departure = { ...scenarioFlight, kind: 'DEPARTURE', legs: [leg(1, 'DELTA', 6_000)] } as unknown as Flight;
    const [same, out] = fromScenario([atCruise, { ...departure, id: 'dep' } as Flight]);
    expect(same).toMatchObject({ levelFt: 21_000, profileEntry: null });
    // Una salida sube a su crucero, como hasta ahora: su primer tramo no es un nivel de entrada.
    expect(out).toMatchObject({ levelFt: 21_000, profileEntry: null });
  });
});

describe('ubicar los vuelos', () => {
  const n = nav();
  const world = worldOf(n);

  it('una llegada entra sobre el primer fix de su STAR, a su hora y nivel, rumbo al siguiente', () => {
    const { placed, unplaced } = placeFlights(n, world, [flight({ id: 'A' })], START);
    expect(unplaced).toEqual([]);
    const [arrival] = placed;
    if (arrival === undefined) throw new Error('no entró');
    const alfa = findFix(world.base, 'ALFA');
    const bravo = findFix(world.base, 'BRAVO');
    if (alfa === undefined || bravo === undefined) throw new Error('sin fixes');
    expect(arrival.entryStep).toBe(stepsFor(5 * 60));
    expect(arrival.spec).toMatchObject({ position: alfa, pressureAltFt: 18_000, route: ['BRAVO', 'CHARLY'], squawk: '5110', transponderOn: true });
    expect(arrival.spec.headingDeg).toBeCloseTo(planeBearingDeg(alfa, bravo), 9);
    expect(arrival.spec.targetAltFt).toBeUndefined();
    expect(arrival.plan).toMatchObject({ id: 'A', route: ['ALFA', 'BRAVO', 'CHARLY'], procedure: 'ALFA1A', assignedCode: '5110', clearedLevelFt: 18_000 });
    expect(arrival.assumptions).toEqual([]);
  });

  it('si el perfil de ATCsimS la bajaba en el primer fix, entra a su crucero, autorizada ahí, y lo declara una vez (N-16)', () => {
    // El caso que informó el ATC: FL240 de crucero y 10000 ft en el primer fix por el techo de la STAR.
    const reported = flight({ id: 'A', levelFt: 24_000, profileEntry: { fix: 'ALFA', levelFt: 10_000 } });
    // Y el contrario, ASIMO7D: la ventana del primer fix por encima del crucero.
    const above = flight({ id: 'B', ssr: '5111', levelFt: 24_000, profileEntry: { fix: 'ALFA', levelFt: 25_000 } });
    const { placed } = placeFlights(n, world, [reported, above], START);
    const [a, b] = placed;
    if (a === undefined || b === undefined) throw new Error('no entraron');
    expect(a.spec.pressureAltFt).toBe(24_000);
    expect(a.spec.targetAltFt).toBeUndefined();
    expect(a.plan).toMatchObject({ requestedLevelFt: 24_000, clearedLevelFt: 24_000 });
    // Pies hasta la altitud de transición de la base y nivel de vuelo encima, como en la etiqueta.
    expect(a.assumptions).toEqual([{ code: 'ENTERS_AT_CRUISE_LEVEL', detail: 'ALFA 10000 ft' }]);
    expect(b.spec.pressureAltFt).toBe(24_000);
    expect(b.assumptions).toEqual([{ code: 'ENTERS_AT_CRUISE_LEVEL', detail: 'ALFA FL250' }]);
  });

  it('si el primer fix no tiene coordenadas, entra por el siguiente que sí y lo declara', () => {
    const { placed } = placeFlights(n, world, [flight({ id: 'A', procedureIdent: 'NOPOS1A' })], START);
    expect(placed[0]?.spec.position).toEqual(findFix(world.base, 'BRAVO'));
    expect(placed[0]?.assumptions).toEqual([{ code: 'ENTRY_FIX_WITHOUT_POSITION', detail: 'NOPOS→BRAVO' }]);
  });

  it('una salida aparece en el aeródromo y sube sola a su crucero, declarado', () => {
    const { placed, unplaced } = placeFlights(n, world, [flight({ id: 'S', kind: 'DEPARTURE', adep: 'SCEL', ades: 'SAEZ', procedureIdent: 'DELTA1', levelFt: 21_000 })], START);
    expect(unplaced).toEqual([]);
    const departure = placed[0];
    expect(departure?.spec.position).toEqual({ x: 0, y: 0 });
    expect(departure?.spec.targetAltFt).toBe(21_000);
    expect(departure?.spec.route).toEqual(['DELTA']);
    expect(departure?.assumptions.map((a) => a.code)).toEqual(['DEPARTS_FROM_AERODROME_POINT', 'DEPARTURE_START_ALTITUDE', 'CLIMBS_TO_REQUESTED_LEVEL']);
    // Sin elevación de SCEL arranca en el nivel más bajo de la tabla, como ATCsimS.
    const lowest = world.base.tables.jet[world.base.tables.jet.length - 1]?.altFt;
    expect(departure?.spec.pressureAltFt).toBe(lowest);
  });

  it('con la elevación del aeródromo, la salida arranca a esa altitud', () => {
    const withElevation = nav({ aerodromes: [{ ...SCEL, elevationFt: 1555 }] });
    const { placed } = placeFlights(withElevation, worldOf(withElevation), [flight({ id: 'S', kind: 'DEPARTURE', adep: 'SCEL', procedureIdent: 'DELTA1' })], START);
    expect(placed[0]?.assumptions.map((a) => a.code)).not.toContain('DEPARTURE_START_ALTITUDE');
    expect(placed[0]?.spec.pressureAltFt).toBeGreaterThan(1400);
  });

  it('la ruta sigue el orden guardado de los tramos, aunque uno no tenga secuencia, como en ATCsimS', () => {
    // Como DONTI5B en Firestore: el último tramo sin `seq`.
    const alfa = n.procedures.find((p) => p.ident === 'ALFA1A');
    if (alfa === undefined) throw new Error('sin ALFA1A');
    const last = alfa.legs.length - 1;
    const withoutSeq: Procedure = { ...alfa, ident: 'ALFA1B', legs: alfa.legs.map((l, i) => (i === last ? { ...l, seq: null as unknown as number } : l)) };
    const withNullSeq = nav({ procedures: [...n.procedures, withoutSeq] });
    const { placed } = placeFlights(withNullSeq, worldOf(withNullSeq), [flight({ id: 'A', procedureIdent: 'ALFA1B' })], START);
    expect(placed[0]?.plan.route).toEqual(['ALFA', 'BRAVO', 'CHARLY']);
  });

  it('lo que no se puede ubicar queda listado con el motivo', () => {
    const withoutScelPosition = nav({ aerodromes: [{ icao: 'SCEL', name: 'Santiago' }], fixes: [...nav().fixes, fix('ORIGEN', 'WAYPOINT', -33.4, -70.8)] });
    const { placed, unplaced } = placeFlights(
      withoutScelPosition,
      worldOf(withoutScelPosition),
      [
        flight({ id: 'U1', procedureIdent: 'NADA1A' }),
        flight({ id: 'U2', procedureIdent: null }),
        flight({ id: 'U3', procedureIdent: null, route: ['NOPOS'] }),
        flight({ id: 'U4', entryTime: START - 1 }),
        flight({ id: 'U5', ssr: '0000' }),
        flight({ id: 'U6', kind: 'DEPARTURE', adep: 'SCEL', procedureIdent: 'DELTA1' }),
        flight({ id: 'OK' }),
      ],
      START,
    );
    expect(unplaced.map((u) => [u.flight.id, u.problem, u.detail])).toEqual([
      ['U1', 'UNKNOWN_PROCEDURE', 'NADA1A'],
      ['U2', 'NO_ROUTE', null],
      ['U3', 'NO_FIX_WITH_POSITION', 'NOPOS'],
      ['U4', 'BEFORE_START', null],
      ['U5', 'NO_SSR_CODE', null],
      ['U6', 'NO_DEPARTURE_POSITION', 'SCEL'],
    ]);
    expect(placed.map((p) => p.flight.id)).toEqual(['OK']);
  });

  it('quedan en el orden en que entran, y cada uno entra con un evento en su paso', () => {
    const traffic = placeFlights(n, world, [flight({ id: 'B', entryTime: START + 9 }), flight({ id: 'A', entryTime: START + 2 }), flight({ id: 'C', entryTime: START + 2 })], START);
    expect(traffic.placed.map((p) => p.flight.id)).toEqual(['A', 'C', 'B']);
    expect(entryEvents(traffic).map((e) => [e.step, e.author, e.seq, e.aircraftId])).toEqual([
      [stepsFor(120), EXERCISE_AUTHOR, 0, 'A'],
      [stepsFor(120), EXERCISE_AUTHOR, 1, 'C'],
      [stepsFor(540), EXERCISE_AUTHOR, 2, 'B'],
    ]);
  });
});

describe('el ejercicio en la sesión', () => {
  it('del generador de ATCsimS a la pantalla: el plan espera y se correlaciona cuando su vuelo entra', () => {
    const n = nav({
      // El generador reparte las plantillas según su origen y destino.
      procedures: [procedureWith('ALFA1A', 'STAR', ['ALFA', 'BRAVO', 'CHARLY'])],
    });
    const world = worldOf(n);
    const outcome = generateTraffic(
      { seed: 'n08', arrivals: 3, departures: 0, targetEncounters: 0, startTime: START, spreadMin: 6, focusFix: null, geometry: null },
      {
        stars: n.procedures,
        sids: [],
        templates: [
          { callsign: 'LAN100', icaoType: 'A320', tasKt: 450, adep: 'SPJC', ades: 'SCEL' },
          { callsign: 'SKU200', icaoType: 'A320', tasKt: 450, adep: 'SCFA', ades: 'SCEL' },
          { callsign: 'JAT300', icaoType: 'A320', tasKt: 450, adep: 'SCDA', ades: 'SCEL' },
        ],
        ssrCodes: ['5110', '5111', '5112'],
        performance: PERFORMANCE,
        holdings: [],
        aircraftTypes: AIRCRAFT_TYPES,
        categoryPerformance: CATEGORY_PERFORMANCE,
      },
      { separation: [], approachFixes: [], tmaFixes: [], runwayInUse: '17L', sivigats: false, lvp: false },
    );
    if (!outcome.ok) throw new Error(outcome.message);
    const traffic = placeFlights(n, world, fromGenerated(outcome.flights), START);
    expect(traffic.unplaced).toEqual([]);
    expect(traffic.placed).toHaveLength(3);

    const session = createSession(
      { base: world.base, rdp: rdpConfig(testSensors()), fdp: world.fdp, safety: DEFAULT_SAFETY },
      initialState({ base: world.base, rdp: rdpConfig(testSensors()), fdp: world.fdp, safety: DEFAULT_SAFETY }, createSimState(1), traffic.placed.map((p) => p.plan)),
    );
    for (const event of entryEvents(traffic)) addEvent(session, event);
    const last = traffic.placed[traffic.placed.length - 1];
    if (last === undefined) throw new Error('sin vuelos');

    // Antes de entrar, el último vuelo es un plan sin pista.
    advanceTo(session, Math.max(0, last.entryStep - 1));
    const before = buildFrame(session.world, session.state, session.state.sim.step);
    expect(before.plansWithoutTrack).toContain(last.plan.id);
    expect(session.state.sim.aircraft.some((a) => a.id === last.spec.id)).toBe(false);

    // Dos barridos después de entrar, su plan tiene pista.
    advanceTo(session, last.entryStep + stepsFor(20));
    const after = buildFrame(session.world, session.state, session.state.sim.step);
    expect(after.plans.find((p) => p.id === last.plan.id)?.trackId).not.toBeNull();
    expect(after.plansWithoutTrack).not.toContain(last.plan.id);
  });
});
