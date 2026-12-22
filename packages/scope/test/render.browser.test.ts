/// <reference types="vite/client" />
/**
 * El dibujo del scope en un navegador real (Firefox, con `npm run test:browser -w
 * @atcsims-radar/scope`): arranca con los tokens de la aplicación, dibuja 30 pistas con un mapa
 * del tamaño del de Santiago y responde al zoom y al desplazamiento dentro del presupuesto de un
 * cuadro a 60 por segundo (RNF-03).
 *
 * Lo que exige es el tiempo del código del scope en cada dibujo (mapa y pistas), que es el que
 * puede trabar la interfaz. El de PixiJS con WebGL depende del equipo: sin GPU lo rasteriza la CPU.
 * La medición final de RNF-03 se hace a mano en un portátil (PLAN.md §6).
 */

import { page, userEvent } from 'vitest/browser';
import { afterAll, describe, expect, it } from 'vitest';

import tokens from '../../../apps/radar/src/styles/tokens.css?raw';
import { DEFAULT_SAFETY } from '@atcsims-radar/rdp';

import {
  alertBlink,
  DEFAULT_SCOPE_OPTIONS,
  DEFAULT_SCOPE_PRESENTATION,
  PRESENTATION_RANGES,
  readPalette,
  toScreen,
  type ScopeFrame,
  type ScopePlan,
  type ScopeTrack,
  type VideoMap,
} from '../src/index.js';
import { createScope, type ScopeController } from '../src/render/index.js';

/** El área que le queda al scope en 1366×768, descontando la cabecera, la barra y el panel. */
const WIDTH = 1086;
const HEIGHT = 600;

// Sin el @import de las fuentes de Google: Firefox no aplica la hoja hasta cargarlo, y la prueba no
// tiene por qué depender de la red. Sin la fuente, el texto sale en la monoespaciada del sistema.
const style = document.createElement('style');
style.textContent = tokens.replace(/^@import .*$/gm, '');
document.head.appendChild(style);

const host = document.createElement('div');
host.style.cssText = `position:absolute;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px`;
document.body.style.margin = '0';
document.body.appendChild(host);

/** Un mapa del orden del de Santiago: 300 fixes, 40 procedimientos, dos pistas y tres áreas. */
function videoMap(): VideoMap {
  const fixes = Array.from({ length: 300 }, (_, i) => {
    const r = 3 + (i * 0.27) % 80;
    const a = i * 2.39996;
    return { ident: `FX${String(i).padStart(3, '0')}`, x: r * Math.sin(a), y: r * Math.cos(a) };
  });
  const procedures = Array.from({ length: 40 }, (_, i) => ({
    ident: `PRC${i}`,
    kind: i % 2 === 0 ? ('STAR' as const) : ('SID' as const),
    points: Array.from({ length: 8 }, (_, j) => fixes[(i * 7 + j * 13) % fixes.length] as { x: number; y: number }),
  }));
  const ring = (cx: number, cy: number, r: number) => Array.from({ length: 24 }, (_, i) => ({ x: cx + r * Math.sin(i / 3.8), y: cy + r * Math.cos(i / 3.8) }));
  return {
    center: { x: 0, y: 0 },
    fixes,
    procedures,
    runways: [
      { ident: '17L/35R', from: { x: 0.3, y: 1.1 }, to: { x: 0.5, y: -0.9 } },
      { ident: '17R/35L', from: { x: -0.3, y: 1.1 }, to: { x: -0.1, y: -0.9 } },
    ],
    areas: [{ name: 'TMA', points: ring(0, 0, 55) }, { name: 'R1', points: ring(20, 15, 6) }, { name: 'R2', points: ring(-25, -10, 8) }],
    holds: [{ fix: 'FX020', inboundDeg: 21, turn: 'LEFT', legMinutes: null, legNm: 4, maxIasKt: null }],
  };
}

/** 30 pistas en llegada, con historia, planes y los casos especiales de la etiqueta. */
function frame(): ScopeFrame {
  const symbols = ['COMBINED', 'COMBINED', 'SSR', 'PSR', 'COMBINED', 'COASTING'] as const;
  const tracks: ScopeTrack[] = [];
  const plans: ScopePlan[] = [];
  for (let i = 0; i < 30; i++) {
    const r = 8 + (i % 10) * 4.5;
    const a = (i / 30) * 2 * Math.PI;
    const x = r * Math.sin(a);
    const y = r * Math.cos(a);
    const vx = -230 * Math.sin(a);
    const vy = -230 * Math.cos(a);
    const symbol = symbols[i % symbols.length] as ScopeTrack['symbol'];
    const hasPlan = symbol !== 'PSR' && i % 9 !== 0;
    tracks.push({
      id: i + 1,
      symbol,
      x,
      y,
      vxKt: vx,
      vyKt: vy,
      groundSpeedKt: 230,
      history: Array.from({ length: 5 }, (_, k) => ({ x: x - (vx * (5 - k) * 4) / 3600, y: y - (vy * (5 - k) * 4) / 3600 })),
      code: symbol === 'PSR' ? null : (0o5100 + i).toString(8),
      modeCFt: symbol === 'PSR' ? null : 6000 + i * 300,
      trend: i % 3 === 0 ? 'DESCEND' : 'LEVEL',
      flightId: i % 2 === 0 ? `LAN${100 + i}` : null,
      spi: i === 4,
      duplicateCode: false,
      stca: false,
      planId: hasPlan ? `P${i}` : null,
      codeMismatch: i === 8,
      levelDiscrepancy: i === 10 ? 'NOT_AT_LEVEL' : null,
    });
    if (hasPlan) {
      plans.push({
        id: `P${i}`,
        callsign: `LAN${100 + i}`,
        icaoType: 'A320',
        wake: 'M',
        adep: 'SAEZ',
        ades: 'SCEL',
        route: [],
        procedure: null,
        status: 'ACTIVE',
        assignedCode: (0o5100 + i).toString(8),
        requestedLevelFt: 35000,
        clearedLevelFt: 6000 + i * 300,
        clearedReference: 'FL',
        clearedIasKt: null,
        // Dos esperas autorizadas: una dictada y otra publicada, para que el cuadro dibuje circuitos (N-21).
        clearedHold: i === 2 ? { fix: 'FX010', inboundDeg: 177, turn: 'RIGHT' } : i === 3 ? { fix: 'FX020', inboundDeg: null, turn: null } : null,
        trackId: i + 1,
      });
    }
  }
  return {
    step: 400,
    timeS: 100,
    tracks,
    plans,
    sensors: [{ id: 'psr', kind: 'PSR', modeS: false, x: 0, y: 0, rangeNm: 60, enabled: true }],
    tracksWithoutPlan: [],
    plansWithoutTrack: [],
    alerts: [],
    safety: DEFAULT_SAFETY,
  };
}

const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

let scope: ScopeController | null = null;

afterAll(() => scope?.destroy());

describe('scope en el navegador', () => {
  it('arranca con los tokens de la aplicación y dibuja pistas, etiquetas y mapa', async () => {
    const computed = getComputedStyle(document.documentElement);
    scope = await createScope({
      host,
      palette: readPalette((t) => computed.getPropertyValue(t)),
      fontFamily: computed.getPropertyValue('--font-data').trim() || 'monospace',
      initialRangeNm: 40,
      variationDeg: null,
      formatMeasurement: (m) => `${Math.round(m.bearingDeg)}° ${m.distanceNm.toFixed(1)} NM`,
      ariaLabel: 'scope',
    });
    scope.setVideoMap(videoMap());
    scope.setOptions(DEFAULT_SCOPE_OPTIONS);
    scope.setFrame(frame());
    scope.setSelected(5);
    await nextFrame();
    await nextFrame();
    expect(scope.stats().draws).toBeGreaterThan(0);
    expect(host.querySelector('canvas')).not.toBeNull();
    await page.screenshot({ path: '__screenshots__/scope-30-pistas.png' });
  });

  it('zoom y desplazamiento dentro del presupuesto de un cuadro (RNF-03)', async () => {
    const controller = scope as ScopeController;
    const canvas = host.querySelector('canvas') as HTMLCanvasElement;
    const durations: number[] = [];
    const ownCode: number[] = [];
    const phases = { map: 0, tracks: 0, render: 0 };
    const intervals: number[] = [];
    let last = await nextFrame();
    for (let i = 0; i < 120; i++) {
      if (i % 2 === 0) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', { deltaY: i % 40 < 20 ? -100 : 100, clientX: 300 + i, clientY: 250, bubbles: true, cancelable: true }),
        );
      } else {
        canvas.dispatchEvent(new KeyboardEvent('keydown', { key: i % 4 === 1 ? 'ArrowLeft' : 'ArrowUp', bubbles: true, cancelable: true }));
      }
      const now = await nextFrame();
      intervals.push(now - last);
      last = now;
      const stats = controller.stats();
      durations.push(stats.lastMs);
      ownCode.push(stats.lastPhasesMs.map + stats.lastPhasesMs.tracks);
      phases.map += stats.lastPhasesMs.map / 120;
      phases.tracks += stats.lastPhasesMs.tracks / 120;
      phases.render += stats.lastPhasesMs.render / 120;
    }
    const sorted = [...durations].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)] as number;
    const median = sorted[Math.floor(sorted.length / 2)] as number;
    const meanInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    console.info(
      `RNF-03 · dibujo: mediana ${median.toFixed(2)} ms, p95 ${p95.toFixed(2)} ms, máximo ${sorted[sorted.length - 1]?.toFixed(2)} ms; ` +
        `intervalo medio entre cuadros ${meanInterval.toFixed(1)} ms; en promedio, mapa ${phases.map.toFixed(1)} ms, ` +
        `pistas ${phases.tracks.toFixed(1)} ms y PixiJS con WebGL ${phases.render.toFixed(1)} ms`,
    );
    // A 60 cuadros por segundo hay 16,7 ms entre cuadros. Sin GPU, Firefox rasteriza WebGL en la
    // CPU y ese tiempo cae en `render`, que en un equipo con gráficos es mucho menor y además varía
    // con la carga de la máquina: se informa, pero lo que se exige es lo que depende de este código,
    // en promedio, para que una pausa del recolector de basura no haga fallar la prueba.
    const ownMean = ownCode.reduce((a, b) => a + b, 0) / ownCode.length;
    expect(ownMean).toBeLessThan(5);
  });

  it('los cuatro símbolos se distinguen por la forma', async () => {
    const controller = scope as ScopeController;
    const base = frame().tracks[0] as ScopeTrack;
    const symbols = ['PSR', 'SSR', 'COMBINED', 'COASTING'] as const;
    controller.setFrame({
      ...frame(),
      tracks: symbols.map((symbol, i) => ({
        ...base,
        id: i + 1,
        symbol,
        x: -1.5 + i,
        y: (i % 2) * 0.8,
        vxKt: 120,
        vyKt: 0,
        history: [],
        planId: null,
        code: symbol === 'PSR' ? null : base.code,
        modeCFt: symbol === 'PSR' ? null : base.modeCFt,
      })),
      plans: [],
    });
    controller.setSelected(null);
    controller.centerOn({ x: 0, y: 0.4 });
    controller.setRange(5);
    await nextFrame();
    await nextFrame();
    await page.screenshot({ path: '__screenshots__/scope-simbolos.png' });
  });

  it('una pista con IDENT pulsa sin rehacer el dibujo, y sin IDENT se detiene', async () => {
    const controller = scope as ScopeController;
    const base = frame().tracks[0] as ScopeTrack;
    const withIdent = (spi: boolean) => ({
      ...frame(),
      tracks: [{ ...base, id: 1, symbol: 'COMBINED' as const, x: 0, y: 0.4, history: [], planId: null, spi }],
      plans: [],
    });

    controller.setFrame(withIdent(true));
    await nextFrame();
    await nextFrame();
    const draws = controller.stats().draws;
    const pulses = controller.stats().pulses;
    for (let i = 0; i < 20; i++) await nextFrame();
    // Con «reducir movimiento» el rojo queda fijo y no hay pulso; el navegador de prueba no lo pide.
    expect(controller.stats().pulses - pulses).toBeGreaterThanOrEqual(15);
    expect(controller.stats().draws).toBe(draws);
    await page.screenshot({ path: '__screenshots__/scope-ident.png' });

    controller.setFrame(withIdent(false));
    await nextFrame();
    await nextFrame();
    const stopped = controller.stats().pulses;
    for (let i = 0; i < 10; i++) await nextFrame();
    expect(controller.stats().pulses).toBe(stopped);
  });

  it('una alerta marca las dos pistas, las une con una línea y parpadea sin rehacer el dibujo (N-13)', async () => {
    const controller = scope as ScopeController;
    // Sin IDENT en ninguna pista: el parpadeo que se mide tiene que ser el de la alerta.
    const full = frame();
    const base: ScopeFrame = { ...full, tracks: full.tracks.map((t) => ({ ...t, spi: false })) };
    const one = base.tracks[3] as ScopeTrack;
    const other = base.tracks[4] as ScopeTrack;
    // La misma pista que ya muestra discrepancia de nivel en la etiqueta.
    const apart = base.tracks[10] as ScopeTrack;
    controller.setFrame({
      ...base,
      alerts: [
        {
          kind: 'STCA',
          id: `stca:${one.id}+${other.id}`,
          trackIds: [one.id, other.id],
          state: 'PREDICTED',
          sinceStep: 0,
          activeStep: null,
          resolvedStep: null,
          inS: 42,
          minSepNm: 2.1,
          verticalFt: 300,
          minimum: { horizontalNm: 5, verticalFt: 1000, source: 'PROVISIONAL_RADAR', approachGap: 'EXERCISE_OPTIONS' },
        },
        {
          kind: 'LEVEL',
          id: 'level:P10',
          planId: 'P10',
          trackId: apart.id,
          state: 'ACTIVE',
          discrepancy: 'MOVING_AWAY',
          diffFt: -900,
          sinceStep: 0,
          resolvedStep: null,
          toleranceFt: 300,
        },
      ],
    });
    controller.setSelected(null);
    controller.setRange(40);
    controller.centerOn({ x: 0, y: 0 });
    await nextFrame();
    await nextFrame();
    const draws = controller.stats().draws;
    const pulses = controller.stats().pulses;
    for (let i = 0; i < 20; i++) await nextFrame();
    // Parpadea igual que el IDENT: solo cambia la opacidad de su capa, sin rehacer pistas.
    expect(controller.stats().pulses - pulses).toBeGreaterThanOrEqual(15);
    expect(controller.stats().draws).toBe(draws);
    // La captura, con el parpadeo encendido: apagado no se vería nada, que es justamente el punto.
    while (alertBlink(performance.now()) !== 1) await nextFrame();
    await nextFrame();
    await page.screenshot({ path: '__screenshots__/scope-alerta.png' });

    // Resuelta, deja de marcarse y el parpadeo se detiene.
    controller.setFrame({ ...base, alerts: base.alerts.map((a) => ({ ...a, state: 'RESOLVED' as const })) });
    await nextFrame();
    await nextFrame();
    const stopped = controller.stats().pulses;
    for (let i = 0; i < 10; i++) await nextFrame();
    expect(controller.stats().pulses).toBe(stopped);
  });

  /**
   * Lo que va a la sala con proyector (N-18): tema claro, texto en su tamaño mayor y trazo grueso.
   * El tamaño rearma la fuente de mapa de bits y rehace todas las etiquetas, así que es el caso que
   * más trabajo da; aun así tiene que cumplir RNF-03 y los rótulos del mapa no pueden encimarse.
   */
  it('en tema claro, con el texto en su tamaño mayor, sigue dentro del presupuesto del cuadro', async () => {
    const controller = scope as ScopeController;
    const computed = getComputedStyle(document.documentElement);
    const read = () => readPalette((t) => computed.getPropertyValue(t));
    const darkBg = read().bg;

    document.documentElement.dataset.scopeTheme = 'light';
    const lightPalette = read();
    // El bloque del tema claro se aplica de verdad: si no, lo demás no probaría nada.
    expect(lightPalette.bg).not.toBe(darkBg);
    expect(lightPalette.inkMax).not.toBe(read().bg);
    controller.setPalette(lightPalette);
    controller.setPresentation({
      ...DEFAULT_SCOPE_PRESENTATION,
      labelFontPx: PRESENTATION_RANGES.labelFontPx.max,
      strokeWidth: 2,
      contrast: PRESENTATION_RANGES.contrast.max,
    });
    controller.setVideoMap(videoMap());
    controller.setOptions(DEFAULT_SCOPE_OPTIONS);
    controller.setFrame(frame());
    controller.setSelected(5);
    controller.setRange(40);
    controller.centerOn({ x: 0, y: 0 });
    await nextFrame();
    await nextFrame();

    const canvas = host.querySelector('canvas') as HTMLCanvasElement;
    const ownCode: number[] = [];
    for (let i = 0; i < 60; i++) {
      canvas.dispatchEvent(
        new WheelEvent('wheel', { deltaY: i % 20 < 10 ? -100 : 100, clientX: 300 + i, clientY: 250, bubbles: true, cancelable: true }),
      );
      await nextFrame();
      const stats = controller.stats();
      ownCode.push(stats.lastPhasesMs.map + stats.lastPhasesMs.tracks);
    }
    const mean = ownCode.reduce((a, b) => a + b, 0) / ownCode.length;
    console.info(`RNF-03 · tema claro con texto de ${PRESENTATION_RANGES.labelFontPx.max} px: código propio ${mean.toFixed(2)} ms de media`);
    expect(mean).toBeLessThan(5);
    await page.screenshot({ path: '__screenshots__/scope-claro-texto-grande.png' });

    // Se deja como estaba, por si se agregan pruebas después de esta.
    Reflect.deleteProperty(document.documentElement.dataset, 'scopeTheme');
    controller.setPalette(read());
    controller.setPresentation(DEFAULT_SCOPE_PRESENTATION);
    await nextFrame();
  });

  it('mide con clics: el vector sale de la pista elegida y queda anclado en otra (N-20)', async () => {
    const controller = scope as ScopeController;
    const canvas = host.querySelector('canvas') as HTMLCanvasElement;
    const base = { ...(frame().tracks[0] as ScopeTrack), vxKt: 0, vyKt: 0, history: [], spi: false, planId: null, flightId: null };
    const both = [
      { ...base, id: 1, x: -3, y: -1 },
      { ...base, id: 2, x: 3, y: 1 },
    ];
    controller.setFrame({ ...frame(), tracks: both, plans: [] });
    controller.clearMeasurement();
    controller.setMeasureMode(false);
    controller.centerOn({ x: 0, y: 0 });
    controller.setRange(10);
    controller.setSelected(1);
    await nextFrame();
    await nextFrame();
    const at = (x: number, y: number) => {
      const s = toScreen(controller.view(), x, y);
      return { position: { x: s.sx, y: s.sy } };
    };

    // Pista 1 elegida, clic derecho en el fondo: el vector sale de ella y sigue al puntero.
    await userEvent.click(canvas, { ...at(0, -4), button: 'right' });
    expect(controller.measureState().following).toBe(true);
    expect(controller.measureState().current?.from).toEqual({ kind: 'TRACK', trackId: 1 });
    await userEvent.hover(canvas, at(3, 1));
    expect(controller.measureState().current?.to).toEqual({ kind: 'TRACK', trackId: 2 });
    // El clic en la otra pista las deja ancladas.
    await userEvent.click(canvas, at(3, 1));
    expect(controller.measureState().pinned).toEqual([{ from: 1, to: 2 }]);
    expect(controller.measureState().following).toBe(false);

    // La medición sigue a las pistas en el cuadro siguiente.
    controller.setFrame({ ...frame(), tracks: [both[0] as ScopeTrack, { ...base, id: 2, x: 3, y: 3 }], plans: [] });
    await nextFrame();
    await nextFrame();
    await page.screenshot({ path: '__screenshots__/scope-medicion-anclada.png' });
    expect(controller.measureState().pinned).toHaveLength(1);

    // Escape cancela un vector nuevo, pero no la anclada.
    expect(controller.measureFromSelected()).toBe(true);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(controller.measureState().following).toBe(false);
    expect(controller.measureState().pinned).toHaveLength(1);

    // Clic derecho sobre el texto de la medición: se quita.
    const mid = toScreen(controller.view(), 0, 1);
    await userEvent.click(canvas, { position: { x: mid.sx + 14, y: mid.sy + 10 }, button: 'right' });
    expect(controller.measureState().pinned).toEqual([]);

    // Con la herramienta «Medir» desde la pista elegida, el clic principal en la otra las ancla.
    expect(controller.measureFromSelected()).toBe(true);
    await userEvent.click(canvas, at(3, 3));
    expect(controller.measureState().pinned).toEqual([{ from: 1, to: 2 }]);

    // Pista elegida y clic derecho directo sobre otra: ancladas de una vez.
    controller.clearMeasurement();
    await userEvent.click(canvas, { ...at(3, 3), button: 'right' });
    expect(controller.measureState().pinned).toEqual([{ from: 1, to: 2 }]);

    // La pista que deja de presentarse se lleva la medición.
    controller.setFrame({ ...frame(), tracks: [both[0] as ScopeTrack], plans: [] });
    expect(controller.measureState().pinned).toEqual([]);
    controller.setSelected(null);
  });
});
