/**
 * Línea de órdenes compacta (PLAN.md §4.8): el indicativo, si no hay una pista seleccionada, y
 * una o más órdenes abreviadas. Toma como referencia la de openScope, adaptada al español:
 *
 *     LAN345 ri270 n120 v250
 *
 * La orden y su valor pueden ir juntos o separados por un espacio («r270» o «r 270»). La tabla
 * `COMMANDS` es la que arma la ayuda en pantalla. La espera (N-21) se escribe con espacio: «esd
 * DABIT» es esperar en DABIT con virajes a la derecha, y junto se leería «esd» + «ABIT» solo si el
 * fix empezara con D; la ayuda la muestra separada. Los rumbos salen en magnético, como los dijo el
 * controlador: la conversión a verdadero es de quien arma el evento.
 */

import type { RadarInstruction } from '@atcsims-radar/sim';

/** Qué valor lleva una orden. */
export type CommandValue = 'HEADING' | 'DEGREES' | 'FLIGHT_LEVEL' | 'ALTITUDE' | 'SPEED' | 'FIX' | 'HOLD_FIX' | 'CODE' | 'FREQUENCY';

export type CommandId =
  | 'HEADING'
  | 'HEADING_LEFT'
  | 'HEADING_RIGHT'
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'FLIGHT_LEVEL'
  | 'ALTITUDE'
  | 'SPEED'
  | 'SPEED_RESUME'
  | 'DIRECT'
  | 'RESUME_OWN_NAVIGATION'
  | 'HOLD'
  | 'HOLD_LEFT'
  | 'HOLD_RIGHT'
  | 'SQUAWK'
  | 'IDENT'
  | 'CONTACT';

export interface CommandSyntax {
  readonly id: CommandId;
  readonly keyword: string;
  readonly value: CommandValue | null;
  /** Ejemplo para la ayuda. */
  readonly example: string;
}

export const COMMANDS: readonly CommandSyntax[] = [
  { id: 'HEADING', keyword: 'r', value: 'HEADING', example: 'r270' },
  { id: 'HEADING_LEFT', keyword: 'ri', value: 'HEADING', example: 'ri270' },
  { id: 'HEADING_RIGHT', keyword: 'rd', value: 'HEADING', example: 'rd090' },
  { id: 'TURN_LEFT', keyword: 'vi', value: 'DEGREES', example: 'vi20' },
  { id: 'TURN_RIGHT', keyword: 'vd', value: 'DEGREES', example: 'vd30' },
  { id: 'FLIGHT_LEVEL', keyword: 'n', value: 'FLIGHT_LEVEL', example: 'n120' },
  { id: 'ALTITUDE', keyword: 'a', value: 'ALTITUDE', example: 'a45' },
  { id: 'SPEED', keyword: 'v', value: 'SPEED', example: 'v250' },
  { id: 'SPEED_RESUME', keyword: 'vn', value: null, example: 'vn' },
  { id: 'DIRECT', keyword: 'd', value: 'FIX', example: 'd ASIMO' },
  { id: 'RESUME_OWN_NAVIGATION', keyword: 'rn', value: null, example: 'rn' },
  { id: 'HOLD', keyword: 'es', value: 'HOLD_FIX', example: 'es UGOLA' },
  { id: 'HOLD_LEFT', keyword: 'esi', value: 'HOLD_FIX', example: 'esi KADAK' },
  { id: 'HOLD_RIGHT', keyword: 'esd', value: 'HOLD_FIX', example: 'esd LOSAN/177' },
  { id: 'SQUAWK', keyword: 'sq', value: 'CODE', example: 'sq4521' },
  { id: 'IDENT', keyword: 'id', value: null, example: 'id' },
  { id: 'CONTACT', keyword: 'c', value: 'FREQUENCY', example: 'c119.7' },
];

/** Las palabras clave más largas primero: «ri270» es rumbo por la izquierda, no rumbo «i270». */
const BY_LENGTH = [...COMMANDS].sort((a, b) => b.keyword.length - a.keyword.length);

export type CommandProblem = 'NO_COMMANDS' | 'UNKNOWN_COMMAND' | 'MISSING_VALUE' | 'INVALID_VALUE';

export interface CommandError {
  /** Lo que se escribió, para señalarlo en pantalla. */
  readonly token: string;
  readonly problem: CommandProblem;
  readonly command: CommandId | null;
}

export interface ParsedCommand {
  /** El indicativo escrito, en mayúsculas, o null si la línea empieza con una orden. */
  readonly callsign: string | null;
  readonly instructions: readonly RadarInstruction[];
  readonly errors: readonly CommandError[];
}

export interface ParseOptions {
  /**
   * Indicativos en pantalla. Si la primera palabra es uno de ellos, es el indicativo aunque también
   * se pueda leer como orden («DAN123» no es «directo a AN123»).
   */
  readonly knownCallsigns?: readonly string[];
}

export function parseCommand(input: string, options: ParseOptions = {}): ParsedCommand {
  const tokens = input.trim().split(/\s+/).filter((t) => t !== '');
  const known = new Set((options.knownCallsigns ?? []).map((c) => c.toUpperCase()));
  let callsign: string | null = null;
  let i = 0;
  const first = tokens[0];
  if (first !== undefined && (known.has(first.toUpperCase()) || !readsAsCommand(first, tokens[1]))) {
    callsign = first.toUpperCase();
    i = 1;
  }

  const instructions: RadarInstruction[] = [];
  const errors: CommandError[] = [];
  while (i < tokens.length) {
    const token = tokens[i] as string;
    const command = match(token);
    if (command === null) {
      errors.push({ token, problem: 'UNKNOWN_COMMAND', command: null });
      i++;
      continue;
    }
    let raw = token.slice(command.keyword.length);
    let written = token;
    if (command.value !== null && raw === '') {
      const next = tokens[i + 1];
      if (next === undefined || match(next) !== null && valueOf(command, next) === null) {
        errors.push({ token, problem: 'MISSING_VALUE', command: command.id });
        i++;
        continue;
      }
      raw = next;
      written = `${token} ${next}`;
      i++;
    } else if (command.value === null && raw !== '') {
      errors.push({ token, problem: 'UNKNOWN_COMMAND', command: null });
      i++;
      continue;
    }
    i++;
    const instruction = command.value === null ? build(command, null) : valueOf(command, raw);
    if (instruction === null) errors.push({ token: written, problem: 'INVALID_VALUE', command: command.id });
    else instructions.push(instruction);
  }
  if (instructions.length === 0 && errors.length === 0) errors.push({ token: '', problem: 'NO_COMMANDS', command: null });
  return { callsign, instructions, errors };
}

/** Si la palabra es una orden válida por sí sola o con la siguiente como valor. */
function readsAsCommand(token: string, next: string | undefined): boolean {
  const command = match(token);
  if (command === null) return false;
  const raw = token.slice(command.keyword.length);
  if (command.value === null) return raw === '';
  if (raw !== '') return valueOf(command, raw) !== null;
  return next !== undefined && valueOf(command, next) !== null;
}

function match(token: string): CommandSyntax | null {
  const lower = token.toLowerCase();
  for (const command of BY_LENGTH) {
    if (command.value === null ? lower === command.keyword : lower.startsWith(command.keyword)) return command;
  }
  return null;
}

function valueOf(command: CommandSyntax, raw: string): RadarInstruction | null {
  switch (command.value) {
    case 'HEADING': {
      const n = integer(raw, 3);
      return n === null || n > 360 ? null : build(command, n === 0 ? 360 : n);
    }
    case 'DEGREES': {
      const n = integer(raw, 3);
      return n === null || n < 1 || n > 359 ? null : build(command, n);
    }
    case 'FLIGHT_LEVEL': {
      const n = integer(raw, 3);
      return n === null || n > 600 ? null : build(command, n * 100);
    }
    case 'ALTITUDE': {
      // En cientos de pies si tiene menos de cuatro cifras, como el nivel: «a45» son 4500 ft.
      const n = integer(raw, 5);
      if (n === null || n === 0) return null;
      const ft = n < 1000 ? n * 100 : n;
      return ft > 60000 ? null : build(command, ft);
    }
    case 'SPEED': {
      const n = integer(raw, 3);
      return n === null || n < 60 || n > 400 ? null : build(command, n);
    }
    case 'FIX':
      return /^[A-Z][A-Z0-9]{1,6}$/i.test(raw) ? build(command, raw.toUpperCase()) : null;
    case 'HOLD_FIX': {
      // El fix, y después de una barra el acercamiento magnético: «LOSAN/177».
      const m = /^([A-Z][A-Z0-9]{1,6})(?:\/(\d{1,3}))?$/i.exec(raw);
      if (m === null) return null;
      const inbound = m[2] === undefined ? null : Number(m[2]);
      if (inbound !== null && inbound > 360) return null;
      return hold(command, (m[1] as string).toUpperCase(), inbound === 0 ? 360 : inbound);
    }
    case 'CODE':
      return /^[0-7]{4}$/.test(raw) ? build(command, raw) : null;
    case 'FREQUENCY': {
      const m = /^(\d{3})(?:[.,](\d{1,3}))?$/.exec(raw);
      if (m === null) return null;
      const khz = Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
      return khz < 118000 || khz > 136990 ? null : build(command, khz);
    }
    case null:
      return build(command, null);
  }
}

function integer(raw: string, maxDigits: number): number | null {
  return new RegExp(`^\\d{1,${maxDigits}}$`).test(raw) ? Number(raw) : null;
}

/**
 * La espera: sin viraje dictado queda a lo publicado o a lo estándar; con acercamiento y sin
 * viraje, los virajes son a la derecha, que es lo estándar de OACI.
 */
function hold(command: CommandSyntax, fix: string, inboundDeg: number | null): RadarInstruction {
  const turn = command.id === 'HOLD_LEFT' ? 'LEFT' : command.id === 'HOLD_RIGHT' || inboundDeg !== null ? 'RIGHT' : null;
  return { kind: 'HOLD', fix, inboundDeg, turn };
}

function build(command: CommandSyntax, value: number | string | null): RadarInstruction {
  const n = value as number;
  switch (command.id) {
    case 'HEADING':
      return { kind: 'HEADING', headingDeg: n, turn: null };
    case 'HEADING_LEFT':
      return { kind: 'HEADING', headingDeg: n, turn: 'LEFT' };
    case 'HEADING_RIGHT':
      return { kind: 'HEADING', headingDeg: n, turn: 'RIGHT' };
    case 'TURN_LEFT':
      return { kind: 'TURN_BY', degrees: n, turn: 'LEFT' };
    case 'TURN_RIGHT':
      return { kind: 'TURN_BY', degrees: n, turn: 'RIGHT' };
    case 'FLIGHT_LEVEL':
      return { kind: 'LEVEL_CHANGE', altitudeFt: n, reference: 'FL' };
    case 'ALTITUDE':
      return { kind: 'LEVEL_CHANGE', altitudeFt: n, reference: 'ALT' };
    case 'SPEED':
      return { kind: 'SPEED_RESTRICTION', iasKt: n };
    case 'SPEED_RESUME':
      return { kind: 'SPEED_RESTRICTION', iasKt: null };
    case 'DIRECT':
      return { kind: 'DIRECT', fix: value as string };
    case 'RESUME_OWN_NAVIGATION':
      return { kind: 'RESUME_OWN_NAVIGATION' };
    case 'HOLD':
    case 'HOLD_LEFT':
    case 'HOLD_RIGHT':
      return hold(command, value as string, null);
    case 'SQUAWK':
      return { kind: 'SQUAWK', code: value as string };
    case 'IDENT':
      return { kind: 'IDENT' };
    case 'CONTACT':
      return { kind: 'CONTACT', frequencyKhz: n };
  }
}
