/**
 * Trigonometría determinista (PLAN.md §4.3).
 *
 * Las funciones trascendentes de `Math` (sin, cos, atan2…) no están especificadas al último bit:
 * Chrome y Firefox pueden devolver valores distintos para el mismo argumento, y en un motor que
 * corre por separado en cada puesto esa diferencia se acumula hasta separar el tráfico. Estas usan
 * solo `+ − × ÷` y `Math.sqrt`, que IEEE 754 obliga a redondear igual en todas partes; `Math.round`
 * y `%` son exactos. La precisión objetivo es 1e-12, de sobra para millas y pies.
 */

export const PI = 3.141592653589793;
export const HALF_PI = 1.5707963267948966;
const DEG_TO_RAD = PI / 180;
const RAD_TO_DEG = 180 / PI;

/** Coeficientes de Taylor de sin y cos hasta el grado 17 y 16. En |r| ≤ π/4 el resto es < 1e-17. */
const S3 = -1 / 6;
const S5 = 1 / 120;
const S7 = -1 / 5040;
const S9 = 1 / 362880;
const S11 = -1 / 39916800;
const S13 = 1 / 6227020800;
const S15 = -1 / 1307674368000;
const S17 = 1 / 355687428096000;
const C2 = -1 / 2;
const C4 = 1 / 24;
const C6 = -1 / 720;
const C8 = 1 / 40320;
const C10 = -1 / 3628800;
const C12 = 1 / 479001600;
const C14 = -1 / 87178291200;
const C16 = 1 / 20922789888000;

function sinPoly(r: number): number {
  const r2 = r * r;
  return (
    r *
    (1 + r2 * (S3 + r2 * (S5 + r2 * (S7 + r2 * (S9 + r2 * (S11 + r2 * (S13 + r2 * (S15 + r2 * S17))))))))
  );
}

function cosPoly(r: number): number {
  const r2 = r * r;
  return 1 + r2 * (C2 + r2 * (C4 + r2 * (C6 + r2 * (C8 + r2 * (C10 + r2 * (C12 + r2 * (C14 + r2 * C16)))))));
}

/**
 * Reduce un ángulo en grados a un cuadrante y un resto en radianes de |r| ≤ π/4. Se reduce en
 * grados porque el motor trabaja en grados: `%` y la resta de múltiplos de 90 son exactos, y el
 * único redondeo es el paso a radianes del resto.
 */
function reduceDegrees(deg: number): { readonly quadrant: number; readonly r: number } {
  const d = deg % 360;
  const k = Math.round(d / 90);
  return { quadrant: ((k % 4) + 4) % 4, r: (d - k * 90) * DEG_TO_RAD };
}

export function sinDeg(deg: number): number {
  const { quadrant, r } = reduceDegrees(deg);
  switch (quadrant) {
    case 0:
      return sinPoly(r);
    case 1:
      return cosPoly(r);
    case 2:
      return -sinPoly(r);
    default:
      return -cosPoly(r);
  }
}

export function cosDeg(deg: number): number {
  const { quadrant, r } = reduceDegrees(deg);
  switch (quadrant) {
    case 0:
      return cosPoly(r);
    case 1:
      return -sinPoly(r);
    case 2:
      return -cosPoly(r);
    default:
      return sinPoly(r);
  }
}

export function tanDeg(deg: number): number {
  return sinDeg(deg) / cosDeg(deg);
}

/** 1/(2n+1) para la serie de atan. Con |a| ≤ tan(π/16) bastan 13 términos para 1e-18. */
const ATAN_TERMS: readonly number[] = Array.from({ length: 13 }, (_, n) => 1 / (2 * n + 1));

/** Arcotangente en radianes. */
export function atan(x: number): number {
  if (x !== x) return Number.NaN;
  const negative = x < 0;
  let a = negative ? -x : x;
  const inverted = a > 1;
  if (inverted) a = 1 / a;
  // Dos veces atan(a) = 2·atan(a / (1 + √(1 + a²))): deja |a| ≤ tan(π/16) ≈ 0,199.
  a = a / (1 + Math.sqrt(1 + a * a));
  a = a / (1 + Math.sqrt(1 + a * a));
  const a2 = a * a;
  let sum = ATAN_TERMS[ATAN_TERMS.length - 1] as number;
  for (let n = ATAN_TERMS.length - 2; n >= 0; n--) sum = (ATAN_TERMS[n] as number) - a2 * sum;
  let result = 4 * a * sum;
  if (inverted) result = HALF_PI - result;
  return negative ? -result : result;
}

/** Ángulo de (x, y) en radianes, en (−π, π], con la misma convención de cuadrantes que `Math.atan2`. */
export function atan2(y: number, x: number): number {
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}

export function atan2Deg(y: number, x: number): number {
  return atan2(y, x) * RAD_TO_DEG;
}

/** Arcoseno en radianes. (1 − x)(1 + x) en vez de 1 − x² conserva precisión cerca de ±1. */
export function asin(x: number): number {
  return atan2(x, Math.sqrt((1 - x) * (1 + x)));
}

export function acos(x: number): number {
  return atan2(Math.sqrt((1 - x) * (1 + x)), x);
}

export function toRadians(deg: number): number {
  return deg * DEG_TO_RAD;
}

export function toDegrees(rad: number): number {
  return rad * RAD_TO_DEG;
}

/** Ángulo en [0, 360). */
export function normalizeDeg(deg: number): number {
  const d = ((deg % 360) + 360) % 360;
  return d === 360 ? 0 : d;
}

/** Diferencia con signo de `from` a `to`, por el camino más corto, en (−180, 180]. */
export function angleDiffDeg(to: number, from: number): number {
  const d = normalizeDeg(to - from);
  return d > 180 ? d - 360 : d;
}
