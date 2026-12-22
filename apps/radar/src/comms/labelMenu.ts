/**
 * Menús de la etiqueta (N-07, CU-06 y CU-09): qué se abre al tocar cada campo, con qué valores
 * de partida y qué orden sale.
 *
 * El menú no tiene un camino propio hasta el piloto: arma la misma línea que escribiría el
 * controlador y la manda por la línea de órdenes. Así valida igual, queda igual en el registro, y
 * el menú le muestra al alumno la orden equivalente para que aprenda la sintaxis.
 *
 * Los valores de partida salen de lo que muestra el scope (vector de la pista, plan del FDP),
 * nunca de la verdad del simulador.
 */

import type { LabelField, ScopeFrame } from '@atcsims-radar/scope';
import type { LevelReference, TurnDirection } from '@atcsims-radar/sim';

export const MENU_TABS = ['HEADING', 'LEVEL', 'SPEED', 'ROUTE', 'HOLD', 'CODE', 'FREQUENCY'] as const;
export type MenuTab = (typeof MENU_TABS)[number];

/** El menú que abre cada campo: el que cambia lo que ese campo muestra. */
export function tabForField(field: LabelField): MenuTab {
  switch (field) {
    case 'REPORTED_LEVEL':
    case 'CLEARED_LEVEL':
      return 'LEVEL';
    case 'GROUND_SPEED':
      return 'SPEED';
    case 'DESTINATION':
    case 'AIRCRAFT_TYPE':
      return 'ROUTE';
    case 'CODE':
    case 'ASSIGNED_CODE':
    case 'SPI':
    case 'DUPLICATE':
      return 'CODE';
    case 'CALLSIGN':
    case 'FLIGHT_ID':
    case 'TRACK_NUMBER':
    // Tocar el rótulo de la alerta abre el rumbo: lo primero que se hace con un STCA es vectorizar.
    case 'STCA':
      return 'HEADING';
  }
}

/** Rumbo fijo, o virar unos grados desde el rumbo que tenga. */
export type HeadingMode = 'HEADING' | 'TURN';

/** Lo que el controlador va armando en el menú, como texto, igual que en la línea de órdenes. */
export interface MenuDraft {
  readonly headingMode: HeadingMode;
  /** Rumbo en grados, magnético si la base tiene variación. */
  readonly heading: string;
  readonly turnDegrees: string;
  /** null: por el lado más corto. Virar unos grados exige sentido. */
  readonly turn: TurnDirection | null;
  readonly reference: LevelReference;
  /** En centenas de pie, para nivel y para altitud: «120» es FL120; «45», 4 500 ft. */
  readonly level: string;
  readonly speed: string;
  readonly fix: string;
  /** Espera (N-21): el fix, el viraje dictado (null = lo publicado o lo estándar) y el acercamiento, opcional. */
  readonly holdFix: string;
  readonly holdTurn: TurnDirection | null;
  readonly holdInbound: string;
  readonly code: string;
  readonly frequency: string;
}

export interface MenuContext {
  readonly draft: MenuDraft;
  /** Fixes de la ruta del plan, para el directo. Vacío sin plan. */
  readonly routeFixes: readonly string[];
  /** Para la espera: los fixes de la ruta, primero los que tienen espera en la base. */
  readonly holdFixes: readonly HoldFixChoice[];
}

export interface HoldFixChoice {
  readonly fix: string;
  /** Tiene espera en la base: niveles y, cuando ATCsimS N-27 la cargue, su forma. */
  readonly published: boolean;
}

const pad3 = (n: number) => String(n).padStart(3, '0');

/** Rumbo de la pista redondeado a 5°, como se asigna: 0 se dice 360. */
export function roundedHeading(vxKt: number, vyKt: number, variationDeg: number | null): number | null {
  if (Math.hypot(vxKt, vyKt) < 1) return null;
  const trueDeg = (Math.atan2(vxKt, vyKt) * 180) / Math.PI;
  const deg = (((trueDeg - (variationDeg ?? 0)) % 360) + 360) % 360;
  const rounded = Math.round(deg / 5) * 5;
  return rounded === 0 || rounded === 360 ? 360 : rounded;
}

/** `holdings`: fixes con espera en la base (ATCsimS `holdings`). */
export function menuContext(frame: ScopeFrame | null, trackId: number, variationDeg: number | null, holdings: readonly string[] = []): MenuContext {
  const track = frame?.tracks.find((t) => t.id === trackId) ?? null;
  const plan = track === null || track.planId === null ? null : (frame?.plans.find((p) => p.id === track.planId) ?? null);
  const heading = track === null ? null : roundedHeading(track.vxKt, track.vyKt, variationDeg);
  // El nivel de partida es el autorizado; sin él, el reportado redondeado a mil pies.
  const levelFt = plan?.clearedLevelFt ?? (track?.modeCFt == null ? null : Math.round(track.modeCFt / 1000) * 1000);
  return {
    draft: {
      headingMode: 'HEADING',
      heading: heading === null ? '' : pad3(heading),
      turnDegrees: '20',
      turn: null,
      reference: plan?.clearedReference ?? 'FL',
      level: levelFt === null ? '' : pad3(Math.round(levelFt / 100)),
      speed: plan?.clearedIasKt == null ? '' : String(plan.clearedIasKt),
      fix: '',
      holdFix: plan?.clearedHold?.fix ?? '',
      holdTurn: null,
      holdInbound: '',
      code: plan?.assignedCode ?? track?.code ?? '',
      frequency: '',
    },
    routeFixes: plan?.route ?? [],
    holdFixes: holdFixesOf(plan?.route ?? [], holdings),
  };
}

/** Los fixes de la ruta, sin repetir: primero los que tienen espera en la base, en el orden de la ruta. */
export function holdFixesOf(route: readonly string[], holdings: readonly string[]): HoldFixChoice[] {
  const unique = [...new Set(route)];
  const withHold = new Set(holdings);
  return [
    ...unique.filter((fix) => withHold.has(fix)).map((fix) => ({ fix, published: true })),
    ...unique.filter((fix) => !withHold.has(fix)).map((fix) => ({ fix, published: false })),
  ];
}

/** Cuánto cambia el valor cada flecha del teclado. */
export const STEPS = { heading: 5, turnDegrees: 5, level: 10, speed: 10, holdInbound: 5 } as const;

/** Sube o baja un valor numérico del menú. El rumbo da la vuelta; el resto se queda en sus límites. */
export function stepValue(kind: keyof typeof STEPS, value: string, direction: 1 | -1, fallback: number): string {
  const current = /^\d+$/.test(value.trim()) ? Number(value) : fallback;
  const next = current + direction * STEPS[kind];
  switch (kind) {
    case 'heading':
    case 'holdInbound': {
      const wrapped = ((next % 360) + 360) % 360;
      return pad3(wrapped === 0 ? 360 : wrapped);
    }
    case 'turnDegrees':
      return String(Math.min(Math.max(next, 5), 355));
    case 'level':
      return pad3(Math.min(Math.max(next, 10), 600));
    case 'speed':
      return String(Math.min(Math.max(next, 60), 400));
  }
}

/** Una acción del menú: el valor que se arma en la pestaña, o un botón que sale de inmediato. */
export type MenuAction =
  | { readonly kind: 'TAB'; readonly tab: MenuTab }
  | { readonly kind: 'SPEED_RESUME' }
  | { readonly kind: 'DIRECT'; readonly fix: string }
  | { readonly kind: 'RESUME_OWN_NAVIGATION' }
  | { readonly kind: 'IDENT' };

/** Las órdenes de la línea, sin el indicativo. Un campo vacío deja la orden sin valor: la línea lo dirá. */
export function commandFor(draft: MenuDraft, action: MenuAction): string {
  if (action.kind === 'SPEED_RESUME') return 'vn';
  if (action.kind === 'DIRECT') return `d ${action.fix.trim().toUpperCase()}`;
  if (action.kind === 'RESUME_OWN_NAVIGATION') return 'rn';
  if (action.kind === 'IDENT') return 'id';
  switch (action.tab) {
    case 'HEADING':
      if (draft.headingMode === 'TURN') return `${draft.turn === 'RIGHT' ? 'vd' : 'vi'}${draft.turnDegrees.trim()}`;
      return `${draft.turn === 'LEFT' ? 'ri' : draft.turn === 'RIGHT' ? 'rd' : 'r'}${draft.heading.trim()}`;
    case 'LEVEL':
      return `${draft.reference === 'ALT' ? 'a' : 'n'}${draft.level.trim()}`;
    case 'SPEED':
      return `v${draft.speed.trim()}`;
    case 'ROUTE':
      return `d ${draft.fix.trim().toUpperCase()}`;
    case 'HOLD': {
      // «es UGOLA», «esi KADAK» o «esd LOSAN/177»: el viraje en la orden y el acercamiento tras la barra.
      const keyword = draft.holdTurn === 'LEFT' ? 'esi' : draft.holdTurn === 'RIGHT' ? 'esd' : 'es';
      const inbound = draft.holdInbound.trim();
      return `${keyword} ${draft.holdFix.trim().toUpperCase()}${inbound === '' ? '' : `/${inbound}`}`;
    }
    case 'CODE':
      return `sq${draft.code.trim()}`;
    case 'FREQUENCY':
      return `c${draft.frequency.trim()}`;
  }
}

/** La línea completa: el indicativo va siempre, porque el menú es de una pista y no de la elegida. */
export function lineFor(callsign: string, draft: MenuDraft, action: MenuAction): string {
  return `${callsign} ${commandFor(draft, action)}`;
}

export interface MenuBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Separación entre el campo tocado y el menú, en píxeles. */
const MENU_GAP_PX = 4;

/**
 * Dónde va el menú: bajo el campo tocado y alineado con él; si no cabe abajo, arriba; y siempre
 * dentro del scope, aunque tape algo del campo.
 */
export function placeMenu(anchor: MenuBox, size: { readonly w: number; readonly h: number }, bounds: { readonly w: number; readonly h: number }): { readonly left: number; readonly top: number } {
  const below = anchor.y + anchor.h + MENU_GAP_PX;
  const above = anchor.y - MENU_GAP_PX - size.h;
  const top = below + size.h <= bounds.h || above < 0 ? below : above;
  const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
  return { left: clamp(anchor.x, bounds.w - size.w), top: clamp(top, bounds.h - size.h) };
}
