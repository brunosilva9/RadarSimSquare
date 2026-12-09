/**
 * Los ejercicios de ATCsimS en el radar (N-12): el enlace que abre un alumno en ATCsimS da en el
 * radar el mismo tránsito, con las mismas horas de entrada; una receta del banco se calcula igual
 * que en ATCsimS y nunca se modifica.
 */

import { describe, expect, it } from 'vitest';

import { encodePayload, PAYLOAD_VERSION, type Payload } from '@brunosilva9/atcsims-core';
import { stepsFor } from '@atcsims-radar/sim';

import { buildRecipe, linkCode, readFile, readLink, scenarioTraffic } from '../src/world/atcsims.js';
import { buildWorld } from '../src/world/build.js';
import { atcsimsDefinition } from '../src/world/definition.js';
import { exerciseBase, RECIPE } from './fixtures.js';

const nav = exerciseBase();

function world() {
  const built = buildWorld(nav).world;
  if (built === null) throw new Error('sin mundo');
  return built;
}

const link = (payload: Payload) => `https://ejemplo.github.io/ATCsimS/#/exercise?e=${encodePayload(payload)}`;

describe('ejercicios de ATCsimS', () => {
  it('el enlace da el mismo tránsito, con las mismas horas de entrada', () => {
    const { scenario } = buildRecipe(nav, RECIPE);
    expect(scenario.flights.map((f) => f.callsign)).toEqual(['LAN100', 'SKU200']);

    const read = readLink(link({ version: PAYLOAD_VERSION, scenario, instructions: [] }));
    if (!read.ok) throw new Error(read.message);
    expect(read.payload.scenario).toEqual(JSON.parse(JSON.stringify(scenario)));

    const traffic = scenarioTraffic(nav, world(), read.payload.scenario);
    expect(traffic.unplaced).toEqual([]);
    const definition = atcsimsDefinition({ kind: 'LINK', scenario: read.payload.scenario }, read.payload.scenario, traffic, 'es');
    expect(definition.startTime).toBe(scenario.startTime);
    expect(definition.source).toMatchObject({ kind: 'ATCSIMS', name: RECIPE.name, configuration: 'SUR', runway: '17L' });

    const expected = scenario.flights.map((f) => ({ callsign: f.callsign, step: stepsFor((f.entryTime - scenario.startTime) * 60) }));
    expect(definition.entries.map((e) => ({ callsign: e.spec.callsign, step: e.step }))).toEqual(expected);
    expect(traffic.placed.map((p) => p.flight.entryTime)).toEqual(scenario.flights.map((f) => f.entryTime));
    // Cada llegada entra por el primer fix de su STAR, al nivel con que la calculó ATCsimS.
    expect(traffic.placed.map((p) => p.flight.levelFt)).toEqual(scenario.flights.map((f) => f.legs[0]?.levelFt));
  });

  it('acepta el enlace entero, con otros parámetros, o solo el código', () => {
    expect(linkCode('https://x.io/ATCsimS/#/exercise?e=ABC-123')).toBe('ABC-123');
    expect(linkCode('  https://x.io/#/exercise?x=1&e=ABC&y=2  ')).toBe('ABC');
    expect(linkCode(' ABC ')).toBe('ABC');
  });

  it('un enlace cortado, un archivo que no es JSON o de otra versión se rechazan con el motivo', () => {
    const cut = readLink('https://x.io/#/exercise?e=N4Ig');
    expect(cut.ok).toBe(false);
    const notJson = readFile('no es json');
    expect(notJson).toMatchObject({ ok: false });
    const otherVersion = readFile(JSON.stringify({ version: PAYLOAD_VERSION + 1, scenario: { flights: [] }, instructions: [] }));
    expect(otherVersion.ok).toBe(false);
    if (!otherVersion.ok) expect(otherVersion.message).toContain(String(PAYLOAD_VERSION + 1));
  });

  it('el archivo que descarga ATCsimS, también una entrega, trae el mismo escenario', () => {
    const { scenario } = buildRecipe(nav, RECIPE);
    const read = readFile(JSON.stringify({ version: PAYLOAD_VERSION, scenario, instructions: [], student: 'Alumno', submittedAt: '2026-12-08T12:00:00Z' }));
    if (!read.ok) throw new Error(read.message);
    expect(read.payload.scenario.flights.map((f) => f.entryTime)).toEqual(scenario.flights.map((f) => f.entryTime));
  });

  it('la receta del banco se calcula sin tocarla, y lo que ATCsimS no puede calcular se informa', () => {
    const recipe = structuredClone(RECIPE);
    const built = buildRecipe(nav, recipe);
    expect(recipe).toEqual(RECIPE);
    expect(built.rejected).toEqual([expect.objectContaining({ callsign: 'LAN999', procedureIdent: 'NOEXISTE1A' })]);
    expect(built.scenario).not.toHaveProperty('updatedAt');
    expect(built.scenario).not.toHaveProperty('updatedBy');
    expect(built.scenario.id).toBe(RECIPE.id);
  });

  it('el mismo ejercicio por el banco o por su enlace usa la misma semilla del motor', () => {
    const { scenario } = buildRecipe(nav, RECIPE);
    const traffic = scenarioTraffic(nav, world(), scenario);
    const fromBank = atcsimsDefinition({ kind: 'BANK', recipeId: RECIPE.id, updatedAt: RECIPE.updatedAt ?? null }, scenario, traffic, 'es');
    const fromLink = atcsimsDefinition({ kind: 'LINK', scenario }, scenario, traffic, 'en');
    expect(fromBank.seed).toBe(fromLink.seed);
    expect(fromLink.language).toBe('en');
  });
});
