/**
 * Contenido de la etiqueta de una pista (REQUISITOS.md CU-06, PLAN.md §4.9).
 *
 * Función pura: pista + plan + opciones → líneas de celdas, cada una con su origen (sensor o FDP)
 * y su énfasis. El dibujo decide colores y recuadros; aquí solo se decide qué se dice. Así el
 * contenido se prueba sin PixiJS y el formato se puede cambiar cuando el ATC describa el de
 * referencia (D-09).
 *
 * Formato provisional (D-09), tres líneas:
 *
 *   1. Identificación: indicativo del plan; sin plan, FlightID de modo S, código o número de
 *      pista. Detrás, el código observado cuando hace falta, `ID` con SPI, `DUP` con código
 *      duplicado y `STCA` mientras una alerta de separación involucra a la pista.
 *   2. Nivel reportado (modo C, centenas de pie, con flecha de tendencia) y nivel autorizado
 *      (`A` delante si es altitud).
 *   3. Velocidad sobre el suelo en decenas de nudo, destino y, si se pide, tipo de aeronave.
 */

import type { ScopePlan, ScopeTrack } from './frame.js';

export type LabelSource = 'SENSOR' | 'FDP';

/**
 * `WARN`: dato que el controlador tiene que mirar (discrepancia, código distinto o duplicado).
 * `ALERT`: una red de seguridad está alertando sobre esta pista; va en el color de alerta, por
 * encima de la selección y del origen del dato.
 */
export type LabelEmphasis = 'NORMAL' | 'WARN' | 'ALERT';

export type LabelField =
  | 'CALLSIGN'
  | 'FLIGHT_ID'
  | 'CODE'
  | 'TRACK_NUMBER'
  | 'ASSIGNED_CODE'
  | 'SPI'
  | 'DUPLICATE'
  | 'STCA'
  | 'REPORTED_LEVEL'
  | 'CLEARED_LEVEL'
  | 'GROUND_SPEED'
  | 'DESTINATION'
  | 'AIRCRAFT_TYPE';

export interface LabelCell {
  readonly field: LabelField;
  readonly text: string;
  readonly source: LabelSource;
  readonly emphasis: LabelEmphasis;
}

export type LabelLine = readonly LabelCell[];

export interface LabelOptions {
  /** `WHEN_NEEDED`: solo si identifica la pista o si no es el asignado. */
  readonly code: 'ALWAYS' | 'WHEN_NEEDED';
  readonly aircraftType: boolean;
}

export const DEFAULT_LABEL_OPTIONS: LabelOptions = { code: 'WHEN_NEEDED', aircraftType: false };

/** Sin nivel reportado: la pista es solo primaria o el transpondedor no tiene modo C. */
export const NO_LEVEL = '---';

const pad = (value: number, width: number) => String(value).padStart(width, '0');

/** Centenas de pie con tres cifras, como se lee un nivel de vuelo: 9 500 ft → «095». */
export function formatLevel(ft: number): string {
  const hundreds = Math.round(ft / 100);
  return hundreds < 0 ? `-${pad(-hundreds, 2)}` : pad(hundreds, 3);
}

/** Decenas de nudo con dos cifras: 250 kt → «25». */
export function formatGroundSpeed(kt: number): string {
  return pad(Math.round(kt / 10), 2);
}

const TREND_MARK = { CLIMB: '↑', DESCEND: '↓', LEVEL: '' } as const;

function cell(field: LabelField, text: string, source: LabelSource, emphasis: LabelEmphasis = 'NORMAL'): LabelCell {
  return { field, text, source, emphasis };
}

function identification(track: ScopeTrack, plan: ScopePlan | null, options: LabelOptions): LabelCell[] {
  const cells: LabelCell[] = [];
  let codeShown = false;
  if (plan !== null) cells.push(cell('CALLSIGN', plan.callsign, 'FDP'));
  else if (track.flightId !== null) cells.push(cell('FLIGHT_ID', track.flightId, 'SENSOR'));
  else if (track.code !== null) {
    cells.push(cell('CODE', `A${track.code}`, 'SENSOR'));
    codeShown = true;
  } else cells.push(cell('TRACK_NUMBER', `T${track.id}`, 'SENSOR'));

  if (track.code !== null && !codeShown) {
    if (track.codeMismatch && plan !== null) {
      // El observado y el asignado juntos: el controlador ve cuál tiene que pedir.
      cells.push(cell('CODE', `A${track.code}`, 'SENSOR', 'WARN'));
      cells.push(cell('ASSIGNED_CODE', plan.assignedCode, 'FDP'));
    } else if (options.code === 'ALWAYS' || plan === null) {
      cells.push(cell('CODE', `A${track.code}`, 'SENSOR'));
    }
  }
  if (track.spi) cells.push(cell('SPI', 'ID', 'SENSOR'));
  if (track.duplicateCode) cells.push(cell('DUPLICATE', 'DUP', 'SENSOR', 'WARN'));
  // Último de la línea: es lo más urgente, y así no corre de lugar al resto cuando aparece.
  if (track.stca) cells.push(cell('STCA', 'STCA', 'SENSOR', 'ALERT'));
  return cells;
}

function levels(track: ScopeTrack, plan: ScopePlan | null): LabelCell[] {
  const cleared = plan?.clearedLevelFt ?? null;
  if (track.modeCFt === null && cleared === null) return [];
  const discrepancy: LabelEmphasis = track.levelDiscrepancy === null ? 'NORMAL' : 'WARN';
  const reported =
    track.modeCFt === null ? NO_LEVEL : `${formatLevel(track.modeCFt)}${track.trend === null ? '' : TREND_MARK[track.trend]}`;
  const cells = [cell('REPORTED_LEVEL', reported, 'SENSOR', discrepancy)];
  if (plan !== null && cleared !== null) {
    const prefix = plan.clearedReference === 'ALT' ? 'A' : '';
    cells.push(cell('CLEARED_LEVEL', `${prefix}${formatLevel(cleared)}`, 'FDP', discrepancy));
  }
  return cells;
}

function movement(track: ScopeTrack, plan: ScopePlan | null, options: LabelOptions): LabelCell[] {
  const cells = [cell('GROUND_SPEED', formatGroundSpeed(track.groundSpeedKt), 'SENSOR')];
  if (plan !== null) {
    cells.push(cell('DESTINATION', plan.ades, 'FDP'));
    if (options.aircraftType) cells.push(cell('AIRCRAFT_TYPE', plan.icaoType, 'FDP'));
  }
  return cells;
}

export function labelLines(track: ScopeTrack, plan: ScopePlan | null, options: LabelOptions = DEFAULT_LABEL_OPTIONS): LabelLine[] {
  return [identification(track, plan, options), levels(track, plan), movement(track, plan, options)].filter((line) => line.length > 0);
}

/** Texto plano de una línea, con un espacio entre celdas: el que mide el dibujo. */
export function lineText(line: LabelLine): string {
  return line.map((c) => c.text).join(' ');
}
