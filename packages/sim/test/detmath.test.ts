import { describe, expect, it } from 'vitest';
import { acos, angleDiffDeg, asin, atan, atan2, cosDeg, normalizeDeg, sinDeg, tanDeg } from '../src/detmath.js';

// Las pruebas comparan contra Math, que sí puede usarse aquí: lo que se mide es la exactitud. El
// determinismo viene de construcción (solo + − × ÷ y Math.sqrt).
const TOLERANCE = 1e-12;
const rad = (deg: number) => (deg * Math.PI) / 180;

describe('detmath', () => {
  it('sin y cos en grados coinciden con Math en ±720°', () => {
    for (let deg = -720; deg <= 720; deg += 0.173) {
      expect(Math.abs(sinDeg(deg) - Math.sin(rad(deg)))).toBeLessThan(TOLERANCE);
      expect(Math.abs(cosDeg(deg) - Math.cos(rad(deg)))).toBeLessThan(TOLERANCE);
    }
  });

  it('da valores exactos en los ángulos notables', () => {
    expect(sinDeg(90)).toBe(1);
    expect(cosDeg(0)).toBe(1);
    expect(sinDeg(-90)).toBe(-1);
    expect(cosDeg(180)).toBe(-1);
  });

  it('tan coincide con Math lejos de los polos', () => {
    for (let deg = -85; deg <= 85; deg += 0.37) {
      const expected = Math.tan(rad(deg));
      expect(Math.abs(tanDeg(deg) - expected)).toBeLessThan(TOLERANCE * Math.max(1, Math.abs(expected)));
    }
  });

  it('atan coincide con Math desde 1e-6 hasta 1e6, con los dos signos', () => {
    for (let exponent = -6; exponent <= 6; exponent += 0.01) {
      const x = 10 ** exponent;
      expect(Math.abs(atan(x) - Math.atan(x))).toBeLessThan(TOLERANCE);
      expect(Math.abs(atan(-x) - Math.atan(-x))).toBeLessThan(TOLERANCE);
    }
    expect(atan(0)).toBe(0);
    expect(atan(Number.POSITIVE_INFINITY)).toBe(Math.PI / 2);
    expect(Number.isNaN(atan(Number.NaN))).toBe(true);
  });

  it('atan2 coincide con Math en los cuatro cuadrantes y en los ejes', () => {
    for (let deg = -180; deg <= 180; deg += 0.29) {
      for (const radius of [1e-3, 1, 250, 1e5]) {
        const y = radius * Math.sin(rad(deg));
        const x = radius * Math.cos(rad(deg));
        expect(Math.abs(atan2(y, x) - Math.atan2(y, x))).toBeLessThan(TOLERANCE);
      }
    }
    expect(atan2(0, 0)).toBe(0);
    expect(atan2(1, 0)).toBe(Math.PI / 2);
    expect(atan2(-1, 0)).toBe(-Math.PI / 2);
    expect(atan2(0, -1)).toBe(Math.PI);
  });

  it('asin y acos coinciden con Math en [−1, 1]', () => {
    for (let x = -1; x <= 1; x += 0.0007) {
      expect(Math.abs(asin(x) - Math.asin(x))).toBeLessThan(TOLERANCE);
      expect(Math.abs(acos(x) - Math.acos(x))).toBeLessThan(TOLERANCE);
    }
    expect(Math.abs(asin(1) - Math.PI / 2)).toBeLessThan(TOLERANCE);
    expect(Math.abs(acos(-1) - Math.PI)).toBeLessThan(TOLERANCE);
  });

  it('normaliza ángulos y calcula la diferencia más corta', () => {
    expect(normalizeDeg(-90)).toBe(270);
    expect(normalizeDeg(360)).toBe(0);
    expect(normalizeDeg(725)).toBe(5);
    expect(angleDiffDeg(10, 350)).toBe(20);
    expect(angleDiffDeg(350, 10)).toBe(-20);
    expect(angleDiffDeg(180, 0)).toBe(180);
  });
});
