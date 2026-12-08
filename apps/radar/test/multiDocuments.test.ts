/**
 * Los documentos de la multipuesto (N-09): un evento va y vuelve de Firestore igual, con las claves
 * que piden las reglas, y su id ordena por paso.
 */

import { describe, expect, it } from 'vitest';

import type { SessionEvent, SessionSetup } from '@atcsims-radar/session';

import { definitionOf, eventDocId, fromEventDoc, snapshotDocId, toEventDoc, worldPayload } from '../src/multi/documents.js';
import type { ExerciseDefinition } from '../src/world/definition.js';

const instruction: SessionEvent = {
  kind: 'INSTRUCTION',
  step: 1204,
  author: 'uid-ctl',
  seq: 7,
  aircraftId: 'F03',
  instructionId: 'uid-ctl-tx4/0',
  instruction: { kind: 'HEADING', headingDeg: 270, turn: null },
};

describe('documentos de la multipuesto', () => {
  it('un evento va y vuelve igual', () => {
    const doc = toEventDoc(instruction, 'alumno', 1_765_000_000_000);
    expect(Object.keys(doc).sort()).toEqual(['authorUid', 'kind', 'payload', 'role', 'seq', 'step', 'updatedAt']);
    expect(doc).toMatchObject({ step: 1204, seq: 7, kind: 'INSTRUCTION', authorUid: 'uid-ctl', role: 'alumno' });
    expect(doc.payload).toEqual({ aircraftId: 'F03', instructionId: 'uid-ctl-tx4/0', instruction: { kind: 'HEADING', headingDeg: 270, turn: null } });
    expect(fromEventDoc(JSON.parse(JSON.stringify(doc)) as typeof doc)).toEqual(instruction);
  });

  it('el id ordena por paso y distingue autor y secuencia', () => {
    expect(eventDocId(instruction)).toBe('000001204-uid-ctl-7');
    const ids = [eventDocId({ ...instruction, step: 99 }), eventDocId(instruction), eventDocId({ ...instruction, step: 10_000 })];
    expect([...ids].sort()).toEqual(ids);
    expect(snapshotDocId(240)).toBe('000000240');
  });

  it('la definición del ejercicio se rehace desde la base de la sesión', () => {
    const definition: ExerciseDefinition = {
      source: { kind: 'DEMO', count: 2 },
      startTime: 600,
      seed: 42,
      aircraft: [],
      entries: [],
      plans: [],
      traffic: null,
      language: 'en',
    };
    const setup = { seed: 42, aircraft: [], plans: [] } as unknown as SessionSetup;
    const payload = JSON.parse(JSON.stringify(worldPayload(setup, definition))) as ReturnType<typeof worldPayload>;
    expect(definitionOf(payload)).toEqual(definition);
  });
});
