/**
 * El código del motor no usa nada que pueda dar un resultado distinto en otro puesto
 * (skill `motor-determinista`, PLAN.md §4.3). Esta prueba lee el código fuente de `sim`, `rdp`,
 * `fdp` y `session` y falla si encuentra una de esas llamadas. Usa Node (fs), así que se revisa
 * con `tsconfig.node.json` y no con el del motor.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const PACKAGES = join(import.meta.dirname, '..', '..');
const ENGINE = ['sim', 'rdp', 'fdp', 'session'];

const FORBIDDEN: readonly (readonly [RegExp, string])[] = [
  [
    /\bMath\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|exp|expm1|log|log1p|log2|log10|pow|hypot|cbrt)\b/,
    'función trascendente de Math: usar sim/detmath',
  ],
  [/\bMath\.random\b/, 'Math.random: usar un flujo de sim/prng'],
  [/\bDate\.now\b|\bnew Date\b/, 'reloj del equipo: el tiempo es el contador de pasos'],
  [/\bperformance\.now\b/, 'reloj del equipo: el tiempo es el contador de pasos'],
  [/\*\*/, 'operador **: equivale a Math.pow'],
  [/\blocaleCompare\b/, 'localeCompare depende del idioma del equipo: usar compareText'],
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Quita los comentarios para que `/** ... *\/` y la documentación no cuenten como código. */
function withoutComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

describe('código fuente del motor', () => {
  const files = ENGINE.flatMap((pkg) => sourceFiles(join(PACKAGES, pkg, 'src')));

  it('revisa los cuatro paquetes', () => {
    for (const pkg of ENGINE) {
      expect(files.some((f) => relative(PACKAGES, f).startsWith(pkg))).toBe(true);
    }
  });

  it('no usa funciones trascendentes de Math, azar global ni el reloj del equipo', () => {
    const problems: string[] = [];
    for (const file of files) {
      const lines = withoutComments(readFileSync(file, 'utf8')).split('\n');
      lines.forEach((line, index) => {
        for (const [pattern, reason] of FORBIDDEN) {
          if (pattern.test(line)) problems.push(`${relative(PACKAGES, file)}:${index + 1}: ${reason}`);
        }
      });
    }
    expect(problems).toEqual([]);
  });
});
