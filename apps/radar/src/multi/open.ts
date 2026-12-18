/**
 * Abrir una sesión multipuesto (N-09): con qué se arma y cómo se llega a cada puesto. Sin Firebase,
 * para probarlo en Node; la escritura está en `firestore.ts`.
 */

import type { SafetyParams } from '@atcsims-radar/rdp';
import { startClock, type SessionClock, type SessionSetup } from '@atcsims-radar/session';
import type { PilotMode } from '@atcsims-radar/sim';

import type { RadarWorld } from '../world/build.js';
import type { ExerciseDefinition } from '../world/definition.js';
import { exerciseSafety, runwayOf } from '../world/safety.js';
import { testSensors } from '../world/testSensors.js';
import type { StationRole } from './documents.js';

/**
 * El setup de la sesión: los sensores de la base o, si no tiene, los de prueba (la pantalla lo
 * dice antes de abrir); quién pilota; y las redes de seguridad, con los parámetros del instructor o
 * los del ejercicio (N-13).
 */
export function sessionSetup(world: RadarWorld, definition: ExerciseDefinition, pilotMode: PilotMode, safety?: SafetyParams): SessionSetup {
  return {
    base: world.base,
    sensors: world.sensors.length > 0 ? world.sensors : testSensors(),
    fdp: world.fdp,
    seed: definition.seed,
    aircraft: definition.aircraft,
    plans: definition.plans,
    safety: safety ?? exerciseSafety(world.separation, runwayOf(definition)),
    // El modo automático no se escribe: el estado queda igual al del modo individual.
    ...(pilotMode === 'PSEUDOPILOT' ? { pilotMode } : {}),
  };
}

/** La sesión abre en pausa en el paso 0: el instructor la comienza cuando estén todos. */
export function openingClock(nowMs: number): SessionClock {
  return { ...startClock(0, nowMs), paused: true };
}

/** El enlace de un puesto, en esta misma aplicación. */
export function stationLink(role: Exclude<StationRole, 'instructor'>, sessionId: string, location: Pick<Location, 'origin' | 'pathname'>): string {
  const path = role === 'alumno' ? 'controlador' : 'pseudopiloto';
  return `${location.origin}${location.pathname}#/${path}?s=${encodeURIComponent(sessionId)}`;
}
