/**
 * Aleatoriedad determinista (PLAN.md §4.3).
 *
 * Todo lo aleatorio del motor (demoras del piloto, ruido de los sensores, pérdidas de detección)
 * sale de flujos derivados de la semilla del ejercicio. Cada flujo se identifica con una clave
 * (por ejemplo `'pilot', idAeronave`), así que agregar una aeronave no altera los números de las
 * demás. El generador es mulberry32: aritmética entera de 32 bits con `Math.imul`, exacta en
 * cualquier motor de JavaScript. Su estado es un entero, y vive dentro del estado serializable.
 */

/** Cualquier objeto del estado que lleve un flujo. `rng` es el entero de 32 bits del generador. */
export interface RngHolder {
  rng: number;
}

/** Siguiente entero sin signo de 32 bits del flujo. Avanza el estado del flujo. */
export function nextUint32(holder: RngHolder): number {
  const s = (holder.rng + 0x6d2b79f5) | 0;
  holder.rng = s;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Uniforme en [0, 1). La división por 2³² es exacta. */
export function uniform(holder: RngHolder): number {
  return nextUint32(holder) / 4294967296;
}

export function uniformBetween(holder: RngHolder, min: number, max: number): number {
  return min + (max - min) * uniform(holder);
}

/**
 * Normal estándar aproximada por suma de 12 uniformes (Irwin–Hall). No necesita `log` ni `cos`,
 * que no son deterministas entre navegadores; la cola se corta en ±6, irrelevante para ruido de
 * radar.
 */
export function gaussian(holder: RngHolder): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += uniform(holder);
  return sum - 6;
}

/** FNV-1a de 32 bits sobre las unidades UTF-16 del texto. */
export function fnv1a32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mezcla final de MurmurHash3: dispersa los bits para que claves parecidas den flujos distintos. */
function fmix32(value: number): number {
  let h = value;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Semilla de un flujo: depende solo de la semilla del ejercicio y de la clave. */
export function streamSeed(seed: number, ...key: readonly (string | number)[]): number {
  if (!Number.isInteger(seed)) throw new Error(`La semilla debe ser un entero: ${seed}.`);
  return fmix32(fnv1a32(key.join('\u001f')) ^ fmix32(seed >>> 0));
}
