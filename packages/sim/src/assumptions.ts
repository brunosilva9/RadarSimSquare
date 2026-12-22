/**
 * Supuestos declarados (RNF-10).
 *
 * Cuando al motor le falta un dato o usa un valor que no es del ATC, lo declara junto a la
 * aeronave afectada. Son códigos y no frases: la interfaz los traduce (RNF-13), y el registro de
 * la corrida los guarda tal cual.
 */

export type AssumptionCode =
  /** El tipo no está en la base: vuela con la tabla de jet y sin tope de velocidad del tipo. */
  | 'UNKNOWN_TYPE'
  /** La tabla de su categoría está incompleta en la base: vuela con la de jet. */
  | 'CATEGORY_TABLE_INCOMPLETE'
  /** Sin TAS del plan ni velocidad máxima del tipo: vuela la GS del perfil sin tope. */
  | 'NO_SPEED_CAP'
  /** La tabla de jet trae el régimen de descenso; se usa también para ascender. */
  | 'CLIMB_USES_DESCENT_RATE'
  /** Las tablas de turbohélice y pistón traen el de ascenso; se usa también para descender. */
  | 'DESCENT_USES_CLIMB_RATE'
  /** La tabla no trae IAS en ese nivel: la velocidad asignada se toma como GS (D-07). */
  | 'ASSIGNED_SPEED_AS_GROUND_SPEED'
  /** Altitud QNH convertida a altitud de presión con 27 ft por hPa, aproximación lineal. */
  | 'ALTITUDE_FROM_QNH_LINEAR'
  /** Un fix de la ruta no tiene coordenadas: se salta. `detail` es el fix. */
  | 'FIX_WITHOUT_COORDINATES'
  /**
   * La base no tiene la forma de la espera y el controlador no la dictó: se vuela la estándar de
   * OACI (N-21). `detail` es el fix.
   */
  | 'STANDARD_HOLD';

export interface Assumption {
  readonly code: AssumptionCode;
  readonly detail: string | null;
}

/** Agrega el supuesto si no estaba ya declarado. */
export function declare(list: Assumption[], code: AssumptionCode, detail: string | null = null): void {
  if (!list.some((a) => a.code === code && a.detail === detail)) list.push({ code, detail });
}
