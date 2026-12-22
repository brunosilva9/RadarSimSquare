/**
 * Instrucciones del controlador al piloto (D-02: tipo propio del radar en la etapa 1).
 *
 * `Instruction` de `core` está pensada para tiempo discreto (minutos UTC, `VECTOR` como millas de
 * más); el radar necesita rumbos y el paso de simulación (REQUISITOS.md §17.3). Donde el
 * significado coincide se usa el mismo nombre de `core` (`LEVEL_CHANGE`, `SPEED_RESTRICTION`,
 * `DIRECT`), para que la conversión al subconjunto común sea directa cuando ATCsimS lea una
 * corrida (M-08). La aproximación, la SID y la STAR llegan en la etapa 2 (N-17); la espera, con N-21.
 */

export type TurnDirection = 'LEFT' | 'RIGHT';

/** Referencia de un nivel: nivel de vuelo (altitud de presión) o altitud con el QNH del ejercicio. */
export type LevelReference = 'FL' | 'ALT';

export type RadarInstruction =
  /** Rumbo verdadero. La interfaz convierte el magnético con la variación de SCEL. */
  | { readonly kind: 'HEADING'; readonly headingDeg: number; readonly turn: TurnDirection | null }
  /** Virar N grados desde el rumbo que tenga al ejecutar. */
  | { readonly kind: 'TURN_BY'; readonly degrees: number; readonly turn: TurnDirection }
  /** Nivel en pies: FL090 es `{ altitudeFt: 9000, reference: 'FL' }`. */
  | { readonly kind: 'LEVEL_CHANGE'; readonly altitudeFt: number; readonly reference: LevelReference }
  /** IAS asignada (D-07). null = reanudar la velocidad normal. */
  | { readonly kind: 'SPEED_RESTRICTION'; readonly iasKt: number | null }
  | { readonly kind: 'DIRECT'; readonly fix: string }
  /** Retomar la ruta en el siguiente fix no sobrevolado. */
  | { readonly kind: 'RESUME_OWN_NAVIGATION' }
  /**
   * Espera sobre un fix (N-21). El acercamiento va en verdadero, como el rumbo; null en él o en el
   * viraje = lo publicado para el fix o, sin publicación, lo estándar (`hold.ts`). La espera termina
   * con otra instrucción lateral: directo, rumbo o retomar la ruta.
   */
  | { readonly kind: 'HOLD'; readonly fix: string; readonly inboundDeg: number | null; readonly turn: TurnDirection | null }
  | { readonly kind: 'SQUAWK'; readonly code: string }
  | { readonly kind: 'IDENT' }
  /**
   * Cambio de frecuencia (N-07), en kHz enteros para que el valor sea exacto: 118100 es
   * 118,100 MHz. En la etapa 1 el piloto lo colaciona y nada más; la transferencia de la pista y
   * del plan llega con el handover (M-01).
   */
  | { readonly kind: 'CONTACT'; readonly frequencyKhz: number };

export type InstructionKind = RadarInstruction['kind'];

/** Por qué una instrucción no se puede ejecutar. El piloto la colaciona como «imposible». */
export type InstructionProblem =
  | 'INVALID_VALUE'
  | 'UNKNOWN_FIX'
  | 'NO_ROUTE_TO_RESUME'
  /** El pseudopiloto no la acató (N-09): simula un incumplimiento. */
  | 'REFUSED';

const SQUAWK = /^[0-7]{4}$/;

/** Validación de forma, sin mirar el estado. Lo que depende del estado lo revisa el piloto. */
export function validateInstruction(instruction: RadarInstruction): InstructionProblem | null {
  switch (instruction.kind) {
    case 'HEADING':
      return isFiniteBetween(instruction.headingDeg, 0, 360) ? null : 'INVALID_VALUE';
    case 'TURN_BY':
      return isFiniteBetween(instruction.degrees, 1, 359) ? null : 'INVALID_VALUE';
    case 'LEVEL_CHANGE':
      return isFiniteBetween(instruction.altitudeFt, 0, 60000) ? null : 'INVALID_VALUE';
    case 'SPEED_RESTRICTION':
      return instruction.iasKt === null || isFiniteBetween(instruction.iasKt, 60, 400) ? null : 'INVALID_VALUE';
    case 'SQUAWK':
      return SQUAWK.test(instruction.code) ? null : 'INVALID_VALUE';
    case 'CONTACT':
      // Banda VHF aeronáutica de comunicaciones.
      return Number.isInteger(instruction.frequencyKhz) && isFiniteBetween(instruction.frequencyKhz, 118000, 136990)
        ? null
        : 'INVALID_VALUE';
    case 'HOLD':
      return instruction.inboundDeg === null || isFiniteBetween(instruction.inboundDeg, 0, 360) ? null : 'INVALID_VALUE';
    case 'DIRECT':
    case 'RESUME_OWN_NAVIGATION':
    case 'IDENT':
      return null;
  }
}

function isFiniteBetween(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}
