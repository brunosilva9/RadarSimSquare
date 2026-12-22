/**
 * Dibujo del scope con PixiJS v8 (PLAN.md §4.9).
 *
 * No hay bucle a 60 cuadros por segundo: se dibuja cuando llega un cuadro de la sesión (los blancos
 * cambian con el barrido) y cuando el controlador hace zoom, desplaza, arrastra una etiqueta o
 * mide. Cada pedido de dibujo se junta en el siguiente `requestAnimationFrame`, así que un arrastre
 * cuesta a lo más un dibujo por cuadro de pantalla (RNF-03). La única animación es el pulso de
 * IDENT, y solo mientras alguna pista lo tiene: cambia la opacidad de su capa y vuelve a componer,
 * sin rehacer pistas ni etiquetas.
 *
 * Todo se dibuja en coordenadas de pantalla: las líneas quedan de un píxel a cualquier escala y el
 * puntero se resuelve con las mismas cajas de `layout.ts` con que se dibujó.
 */

import { Application, BitmapFont, BitmapText, Container, Graphics } from 'pixi.js';

import type { ScopeFrame, ScopePlan, ScopePoint, ScopeTrack } from '../frame.js';
import { holdPattern } from '../hold.js';
import { labelLines, type LabelField, type LabelLine } from '../label.js';
import {
  DEFAULT_LABEL_OFFSET,
  LABEL_PADDING,
  hitTest,
  labelBox,
  labelCellBoxes,
  leaderEnd,
  placeWithoutOverlap,
  type Box,
  type CellBox,
  type Hit,
  type LabelOffset,
  type TextMetrics,
  type TrackLayout,
} from '../layout.js';
import { measure, type Measurement } from '../measure.js';
import {
  cancel,
  clearAll,
  clearCurrent,
  EMPTY_MEASURE,
  finish,
  moveEnd,
  prune,
  startDrag,
  startFollowing,
  unpin,
  type MeasureEnd,
  type MeasureState,
} from '../measureTool.js';
import { DEFAULT_SCOPE_OPTIONS, type ScopeOptions } from '../options.js';
import type { ScopePalette } from '../palette.js';
import { applyPresentation, DEFAULT_SCOPE_PRESENTATION, mapFontPx, type ScopePresentation } from '../presentation.js';
import { alertBlink, identPulse } from '../pulse.js';
import { EMPTY_VIDEO_MAP, type VideoMap } from '../videomap.js';
import {
  createViewport,
  nextRange,
  panBy,
  resize,
  ringSpacingNm,
  toScreen,
  toWorld,
  withRange,
  zoomAt,
  type Viewport,
} from '../view.js';

/**
 * Nombre de la fuente de mapa de bits de cada scope. Uno por instancia: al desmontar y volver a
 * montar (React en modo estricto lo hace), desinstalar la fuente del scope viejo no puede romper la
 * del nuevo.
 */
let fontCounter = 0;
/** Glifos de la fuente de mapa de bits: ASCII imprimible y las flechas de tendencia. */
const FONT_CHARS = [[' ', '~'], '↑↓°·'];
const SYMBOL_PX = 6;
/** Cuánto acerca o aleja cada paso de la rueda. */
const WHEEL_FACTOR = 1.2;
/** Píxeles que hay que mover el puntero para que un clic pase a ser arrastre. */
const DRAG_THRESHOLD_PX = 3;
const KEY_PAN_PX = 60;

export interface ScopeCallbacks {
  /** El controlador eligió una pista (clic en el blanco o en la etiqueta) o ninguna. */
  readonly onSelect?: (trackId: number | null) => void;
  readonly onViewChange?: (view: Viewport) => void;
  readonly onMeasure?: (measurement: Measurement | null) => void;
  /**
   * Clic sin arrastre en un campo de la etiqueta: la aplicación abre el menú de ese campo (N-07).
   * La caja del campo va en píxeles del lienzo, para poner el menú junto a ella.
   */
  readonly onLabelField?: (trackId: number, field: LabelField, box: Box) => void;
}

export interface ScopeInit {
  readonly host: HTMLElement;
  readonly palette: ScopePalette;
  /** Familia de `--font-data`, ya cargada (`document.fonts.load`). */
  readonly fontFamily: string;
  /** Iluminación, contraste, ancho de trazo y tamaño del texto; sin ellos, los de fábrica (N-18). */
  readonly presentation?: ScopePresentation;
  readonly initialRangeNm: number;
  /** Variación magnética de la base; null mide en verdadero. */
  readonly variationDeg: number | null;
  /** Texto de la medición en el idioma de la interfaz: el scope no traduce. */
  readonly formatMeasurement: (measurement: Measurement) => string;
  /** Nombre accesible del lienzo. */
  readonly ariaLabel: string;
  readonly callbacks?: ScopeCallbacks;
}

export interface DrawStats {
  readonly draws: number;
  /** Duración del último dibujo, en ms, sin contar la GPU. */
  readonly lastMs: number;
  readonly maxMs: number;
  /** El último dibujo por partes: mapa (0 si no hizo falta), pistas y `render` de PixiJS con WebGL. */
  readonly lastPhasesMs: { readonly map: number; readonly tracks: number; readonly render: number };
  /** Pasos del pulso de IDENT: cuadros que solo cambiaron su opacidad, sin rehacer pistas ni etiquetas. */
  readonly pulses: number;
}

export interface ScopeController {
  setFrame(frame: ScopeFrame): void;
  setVideoMap(map: VideoMap): void;
  setOptions(options: ScopeOptions): void;
  /** Los tokens del tema activo, releídos del CSS al cambiar de tema (N-18). */
  setPalette(palette: ScopePalette): void;
  /** Iluminación, contraste, ancho de trazo y tamaño del texto. Rearma la fuente si cambió. */
  setPresentation(presentation: ScopePresentation): void;
  setSelected(trackId: number | null): void;
  setRange(rangeNm: number): void;
  /** 1: siguiente escala con más alcance; −1: con menos. */
  stepRange(direction: 1 | -1): void;
  centerOn(point: ScopePoint): void;
  /**
   * Con el modo de medición activo, el botón principal hace lo mismo que el derecho: arrastrar mide,
   * y un clic en una pista saca de ella el vector de medición.
   */
  setMeasureMode(on: boolean): void;
  /**
   * Saca el vector de medición de la pista elegida: sigue al puntero y el clic siguiente lo termina,
   * anclado si cae en otra pista. Devuelve false si no hay una pista elegida a la vista.
   */
  measureFromSelected(): boolean;
  /** Borra todas las mediciones: la de trabajo y las ancladas entre dos pistas. */
  clearMeasurement(): void;
  /** Lo que hay medido: la medición de trabajo y las parejas ancladas. */
  measureState(): MeasureState;
  view(): Viewport;
  stats(): DrawStats;
  destroy(): void;
}


type Gesture =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'PAN'; lastX: number; lastY: number; moved: boolean; readonly startX: number; readonly startY: number }
  | {
      readonly kind: 'LABEL';
      readonly trackId: number;
      readonly cell: CellBox | null;
      readonly startX: number;
      readonly startY: number;
      readonly start: LabelOffset;
      moved: boolean;
    }
  /** Botón derecho, o el principal con la herramienta «Medir»: si no se arrastra, es un clic. */
  | { readonly kind: 'MEASURE'; readonly startX: number; readonly startY: number; readonly from: MeasureEnd; moved: boolean };

interface LabelView {
  readonly container: Container;
  readonly cells: BitmapText[];
}

export async function createScope(init: ScopeInit): Promise<ScopeController> {
  const { host } = init;
  /** Los tokens del tema, tal como están en el CSS. */
  let basePalette = init.palette;
  let presentation = init.presentation ?? DEFAULT_SCOPE_PRESENTATION;
  /** Con la que se dibuja: los tokens con la iluminación y el contraste elegidos. */
  let palette = applyPresentation(basePalette, presentation);
  const app = new Application();
  await app.init({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
    background: palette.bg,
    antialias: true,
    autoStart: false,
    autoDensity: true,
    resolution: globalThis.devicePixelRatio || 1,
    preference: 'webgl',
  });
  app.ticker.stop();
  app.stage.eventMode = 'none';
  const canvas = app.canvas;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', init.ariaLabel);
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';
  host.appendChild(canvas);

  /**
   * La fuente de mapa de bits se arma al tamaño elegido: un `BitmapText` a otro tamaño escala los
   * glifos y se ve borroso. Al cambiar el tamaño se instala otra con nombre nuevo y la anterior se
   * desinstala cuando ya ningún texto la usa.
   */
  let labelFontPx = presentation.labelFontPx;
  let mapFont = mapFontPx(labelFontPx);
  let labelMetrics: TextMetrics = { charWidth: 0, lineHeight: 0 };
  let mapMetrics: TextMetrics = { charWidth: 0, lineHeight: 0 };

  function installFont(): string {
    const name = `ScopeData${++fontCounter}`;
    BitmapFont.install({
      name,
      style: { fontFamily: init.fontFamily, fontSize: labelFontPx, fill: 0xffffff },
      chars: FONT_CHARS,
      resolution: Math.max(2, globalThis.devicePixelRatio || 1),
    });
    const probe = new BitmapText({ text: '0000000000', style: { fontFamily: name, fontSize: labelFontPx } });
    labelMetrics = { charWidth: probe.width / 10, lineHeight: Math.ceil(labelFontPx * 1.2) };
    mapMetrics = { charWidth: (labelMetrics.charWidth * mapFont) / labelFontPx, lineHeight: Math.ceil(mapFont * 1.2) };
    probe.destroy();
    return name;
  }

  let fontName = installFont();

  /**
   * Ancho de un trazo con el factor elegido. Con el factor de fábrica, las líneas de un píxel se
   * dibujan como tales a cualquier escala (`pixelLine`); engrosadas ya no pueden serlo.
   */
  function stroke(base = 1): { width: number; pixelLine: boolean } {
    return { width: base * presentation.strokeWidth, pixelLine: base === 1 && presentation.strokeWidth === 1 };
  }

  const mapGraphics = new Graphics();
  const mapLabels = new Container();
  const trackGraphics = new Graphics();
  /** Símbolos de las pistas con IDENT, en rojo sobre el suyo: su opacidad es el pulso. */
  const identGraphics = new Graphics();
  /** Marcas de las alertas de las redes de seguridad: su opacidad es el parpadeo (N-13). */
  const alertGraphics = new Graphics();
  const labelLayer = new Container();
  const toolGraphics = new Graphics();
  let toolText = newToolText();
  /** Un texto por medición anclada, en el orden de `tool.pinned`; se crean a medida que hacen falta. */
  const pinnedLayer = new Container();
  app.stage.addChild(mapGraphics, mapLabels, trackGraphics, identGraphics, alertGraphics, labelLayer, toolGraphics, toolText, pinnedLayer);

  function newToolText(): BitmapText {
    const text = new BitmapText({ text: '', style: { fontFamily: fontName, fontSize: labelFontPx } });
    text.tint = palette.selected;
    text.visible = false;
    return text;
  }
  // Con «reducir movimiento» el IDENT se ve en rojo fijo mientras dura, sin pulsar.
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

  let view = createViewport(app.screen.width, app.screen.height, init.initialRangeNm);
  let videoMap: VideoMap = EMPTY_VIDEO_MAP;
  let fixLabels = new Map<string, BitmapText>();
  let options: ScopeOptions = DEFAULT_SCOPE_OPTIONS;
  let frame: ScopeFrame | null = null;
  let plans = new Map<string, ScopePlan>();
  let selected: number | null = null;
  let measureMode = false;
  let tool: MeasureState = EMPTY_MEASURE;
  /** Dónde quedó el texto de cada medición anclada en el último dibujo: un clic derecho ahí la quita. */
  let pinnedBoxes: Box[] = [];
  let gesture: Gesture = { kind: 'NONE' };
  let layouts: TrackLayout[] = [];
  const offsets = new Map<number, LabelOffset>();
  const labelViews = new Map<number, LabelView>();
  let mapDirty = true;
  let scheduled = 0;
  let pulseScheduled = 0;
  let identActive = false;
  let alertActive = false;
  let destroyed = false;
  let stats: DrawStats = { draws: 0, lastMs: 0, maxMs: 0, lastPhasesMs: { map: 0, tracks: 0, render: 0 }, pulses: 0 };

  // ── Mapa de video ────────────────────────────────────────────────────────────────────────────

  function drawMap(): void {
    const g = mapGraphics;
    g.clear();
    const layers = options.layers;
    const w = view.widthPx;
    const h = view.heightPx;
    const screen = (p: ScopePoint) => toScreen(view, p.x, p.y);
    const visible = (points: readonly ScopePoint[]) => {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const p of points) {
        const s = screen(p);
        minX = Math.min(minX, s.sx);
        maxX = Math.max(maxX, s.sx);
        minY = Math.min(minY, s.sy);
        maxY = Math.max(maxY, s.sy);
      }
      return maxX >= 0 && minX <= w && maxY >= 0 && minY <= h;
    };
    const polyline = (points: readonly ScopePoint[], closed: boolean) => {
      if (points.length < 2 || !visible(points)) return;
      const first = screen(points[0] as ScopePoint);
      g.moveTo(first.sx, first.sy);
      for (let i = 1; i < points.length; i++) {
        const s = screen(points[i] as ScopePoint);
        g.lineTo(s.sx, s.sy);
      }
      if (closed) g.closePath();
    };

    if (layers.RINGS) {
      const center = screen(videoMap.center);
      const spacing = ringSpacingNm(view);
      const farthest = Math.hypot(w, h) * view.nmPerPx;
      for (let r = spacing; r <= farthest + spacing; r += spacing) g.circle(center.sx, center.sy, r / view.nmPerPx);
      g.stroke({ ...stroke(), color: palette.rangeRing });
    }
    if (layers.AREAS) {
      for (const area of videoMap.areas) polyline(area.points, true);
      g.stroke({ ...stroke(), color: palette.map });
    }
    for (const kind of ['STAR', 'SID'] as const) {
      if (!layers[kind]) continue;
      for (const procedure of videoMap.procedures) if (procedure.kind === kind) polyline(procedure.points, false);
      g.stroke({ ...stroke(), color: palette.map, alpha: kind === 'SID' ? 0.8 : 1 });
    }
    if (layers.RUNWAYS) {
      for (const runway of videoMap.runways) polyline([runway.from, runway.to], false);
      g.stroke({ ...stroke(3), color: palette.mapLabel });
    }
    if (layers.FIXES) {
      for (const fix of videoMap.fixes) {
        const s = screen(fix);
        if (s.sx < -5 || s.sx > w + 5 || s.sy < -5 || s.sy > h + 5) continue;
        g.poly([s.sx, s.sy - 3.5, s.sx + 3, s.sy + 2, s.sx - 3, s.sy + 2], true);
      }
      g.stroke({ ...stroke(), color: palette.mapLabel });
    }
    if (layers.SENSORS && frame !== null) {
      for (const sensor of frame.sensors) {
        const s = screen(sensor);
        g.rect(s.sx - 3, s.sy - 3, 6, 6);
        g.moveTo(s.sx - 6, s.sy).lineTo(s.sx + 6, s.sy);
        g.moveTo(s.sx, s.sy - 6).lineTo(s.sx, s.sy + 6);
        g.stroke({ ...stroke(), color: palette.mapLabel, alpha: sensor.enabled ? 1 : 0.4 });
        g.circle(s.sx, s.sy, sensor.rangeNm / view.nmPerPx);
        g.stroke({ ...stroke(), color: palette.rangeRing, alpha: sensor.enabled ? 1 : 0.4 });
      }
    }

    // Rótulos de fix: los que caben sin encimarse, en el orden de prioridad del mapa.
    const showNames = layers.FIXES && layers.FIX_NAMES;
    const candidates: { label: BitmapText; box: Box }[] = [];
    for (const fix of videoMap.fixes) {
      const label = fixLabels.get(fix.ident);
      if (label === undefined) continue;
      label.visible = false;
      if (!showNames) continue;
      const s = screen(fix);
      if (s.sx < -40 || s.sx > w + 40 || s.sy < -20 || s.sy > h + 20) continue;
      const box = { x: s.sx + 5, y: s.sy - 4 - mapMetrics.lineHeight, w: fix.ident.length * mapMetrics.charWidth, h: mapMetrics.lineHeight };
      candidates.push({ label, box });
    }
    const placed = placeWithoutOverlap(candidates.map((c) => c.box));
    candidates.forEach((c, i) => {
      if (!placed[i]) return;
      c.label.visible = true;
      c.label.position.set(c.box.x, c.box.y);
    });
  }

  function rebuildFixLabels(): void {
    for (const label of fixLabels.values()) label.destroy();
    fixLabels = new Map();
    for (const fix of videoMap.fixes) {
      const label = new BitmapText({ text: fix.ident, style: { fontFamily: fontName, fontSize: mapFont } });
      label.tint = palette.mapLabel;
      label.visible = false;
      mapLabels.addChild(label);
      fixLabels.set(fix.ident, label);
    }
  }

  /**
   * Cambió el tema o un ajuste de color: se recalcula la paleta efectiva y se redibuja. Las celdas
   * de la etiqueta toman su color en cada dibujo; el fondo, los rótulos del mapa y el texto de la
   * medición hay que volver a teñirlos aquí.
   */
  function repaint(): void {
    palette = applyPresentation(basePalette, presentation);
    app.renderer.background.color = palette.bg;
    for (const label of fixLabels.values()) label.tint = palette.mapLabel;
    toolText.tint = palette.selected;
    for (const text of pinnedLayer.children) text.tint = palette.selected;
    mapDirty = true;
    requestDraw();
  }

  /**
   * Cambió el tamaño del texto: se instala la fuente nueva, se rehacen los textos que usaban la
   * anterior y recién entonces se la desinstala, para no dejar a ninguno sin sus glifos. Las
   * etiquetas se vuelven a crear solas en el dibujo siguiente, con las medidas nuevas.
   */
  function rebuildFont(): void {
    const previous = fontName;
    labelFontPx = presentation.labelFontPx;
    mapFont = mapFontPx(labelFontPx);
    fontName = installFont();
    rebuildFixLabels();
    for (const entry of labelViews.values()) entry.container.destroy({ children: true });
    labelViews.clear();
    const old = toolText;
    toolText = newToolText();
    app.stage.addChildAt(toolText, app.stage.getChildIndex(old));
    old.destroy();
    for (const text of pinnedLayer.removeChildren()) text.destroy();
    BitmapFont.uninstall(previous);
  }

  // ── Pistas ───────────────────────────────────────────────────────────────────────────────────

  /** Aspa del primario: diagonales de semilado `r` (D-09, como en la dependencia). */
  function cross(g: Graphics, sx: number, sy: number, r: number): void {
    g.moveTo(sx - r, sy - r).lineTo(sx + r, sy + r).moveTo(sx - r, sy + r).lineTo(sx + r, sy - r);
  }

  function drawSymbol(g: Graphics, track: ScopeTrack, sx: number, sy: number): void {
    const s = SYMBOL_PX;
    switch (track.symbol) {
      case 'PSR':
        cross(g, sx, sy, s);
        break;
      case 'SSR':
        g.rect(sx - s, sy - s, 2 * s, 2 * s);
        break;
      case 'COMBINED':
        // La suma de los dos símbolos: el cuadrado del secundario cruzado por el aspa del primario,
        // que asoma por las esquinas para que no se lea como un cuadrado con diagonales.
        g.rect(sx - s, sy - s, 2 * s, 2 * s);
        cross(g, sx, sy, s + 2);
        break;
      case 'COASTING':
        g.poly([sx, sy - s - 1, sx + s + 1, sy, sx, sy + s + 1, sx - s - 1, sy], true);
        break;
    }
  }

  function labelView(trackId: number): LabelView {
    let entry = labelViews.get(trackId);
    if (entry === undefined) {
      entry = { container: new Container(), cells: [] };
      labelLayer.addChild(entry.container);
      labelViews.set(trackId, entry);
    }
    return entry;
  }

  function placeCells(entry: LabelView, lines: readonly LabelLine[], box: Box, isSelected: boolean, warnBoxes: Box[]): void {
    let used = 0;
    lines.forEach((line, row) => {
      let column = 0;
      for (const cell of line) {
        let text = entry.cells[used];
        if (text === undefined) {
          text = new BitmapText({ text: '', style: { fontFamily: fontName, fontSize: labelFontPx } });
          entry.container.addChild(text);
          entry.cells.push(text);
        }
        if (text.text !== cell.text) text.text = cell.text;
        const x = box.x + LABEL_PADDING + column * labelMetrics.charWidth;
        const y = box.y + LABEL_PADDING + row * labelMetrics.lineHeight;
        text.position.set(x, y);
        text.visible = true;
        // La identificación de la pista elegida va en el color de selección, además del recuadro.
        const identification = row === 0 && column === 0;
        text.tint =
          cell.emphasis === 'ALERT'
            ? palette.alert
            : cell.emphasis === 'WARN'
              ? palette.warn
              : isSelected && identification
                ? palette.selected
                : cell.source === 'FDP'
                  ? palette.labelFdp
                  : palette.label;
        // Lo que hay que mirar lleva recuadro además de color: se ve también sin distinguir colores.
        if (cell.emphasis === 'WARN') {
          warnBoxes.push({ x: x - 1, y: y - 1, w: cell.text.length * labelMetrics.charWidth + 2, h: labelMetrics.lineHeight });
        }
        column += cell.text.length + 1;
        used++;
      }
    });
    for (let i = used; i < entry.cells.length; i++) (entry.cells[i] as BitmapText).visible = false;
  }

  /**
   * El símbolo de cada pista con IDENT, en rojo y con un halo, sobre el suyo. Con opacidad 0 se ve
   * el blanco con su color; con 1, rojo y brillante.
   */
  function drawIdent(identified: readonly { track: ScopeTrack; sx: number; sy: number }[]): void {
    const g = identGraphics;
    g.clear();
    identActive = identified.length > 0;
    if (!identActive) return;
    // En PixiJS v8 cada `stroke` consume el trazado pendiente: el halo y el trazo se dibujan aparte.
    for (const { track, sx, sy } of identified) drawSymbol(g, track, sx, sy);
    g.stroke({ ...stroke(5), color: palette.ident, alpha: 0.35 });
    for (const { track, sx, sy } of identified) drawSymbol(g, track, sx, sy);
    g.stroke({ ...stroke(2), color: palette.ident });
  }

  function drawTracks(): void {
    const g = trackGraphics;
    g.clear();
    layouts = [];
    drawIdent(frame === null ? [] : frame.tracks.filter((t) => t.spi).map((track) => ({ track, ...toScreen(view, track.x, track.y) })));
    const seen = new Set<number>();
    if (frame !== null) {
      const historyLength = options.historyLength;
      const vectorH = options.vectorMinutes / 60;
      const warnBoxes: Box[] = [];
      const leaders: number[] = [];
      const selectionBoxes: Box[] = [];

      const placed = frame.tracks.map((track) => ({ track, ...toScreen(view, track.x, track.y) }));

      // Historia, de la más vieja a la más nueva y cada vez más visible. Un `fill` por antigüedad:
      // en PixiJS v8 cada `fill` o `stroke` consume todo el trazado pendiente, así que cada pasada
      // dibuja solo lo suyo.
      for (let age = historyLength; age >= 1; age--) {
        let any = false;
        for (const { track } of placed) {
          const p = track.history[track.history.length - age];
          if (p === undefined) continue;
          const s = toScreen(view, p.x, p.y);
          g.circle(s.sx, s.sy, 1.6);
          any = true;
        }
        if (any) g.fill({ color: palette.history, alpha: 0.35 + (0.55 * (historyLength - age + 1)) / historyLength });
      }

      drawHolds(g);

      for (const { track, sx, sy } of placed) {
        seen.add(track.id);
        if (vectorH > 0 && track.symbol !== 'COASTING') {
          const end = toScreen(view, track.x + track.vxKt * vectorH, track.y + track.vyKt * vectorH);
          g.moveTo(sx, sy).lineTo(end.sx, end.sy);
        }
        drawSymbol(g, track, sx, sy);

        const plan = track.planId === null ? null : (plans.get(track.planId) ?? null);
        const lines = labelLines(track, plan, options.label);
        const box = labelBox(sx, sy, offsets.get(track.id) ?? DEFAULT_LABEL_OFFSET, lines, labelMetrics);
        const isSelected = track.id === selected;
        placeCells(labelView(track.id), lines, box, isSelected, warnBoxes);
        const end = leaderEnd(sx, sy, box, SYMBOL_PX + 3);
        if (end !== null) leaders.push(sx, sy, end.x, end.y);
        if (isSelected) selectionBoxes.push(box);
        layouts.push({ trackId: track.id, sx, sy, label: box, cells: labelCellBoxes(box, lines, labelMetrics) });
      }
      g.stroke({ ...stroke(), color: palette.target });

      for (let i = 0; i < leaders.length; i += 4) {
        g.moveTo(leaders[i] as number, leaders[i + 1] as number).lineTo(leaders[i + 2] as number, leaders[i + 3] as number);
      }
      g.stroke({ ...stroke(), color: palette.label, alpha: 0.55 });

      for (const b of warnBoxes) g.rect(b.x, b.y, b.w, b.h);
      g.stroke({ ...stroke(), color: palette.warn });

      const chosen = layouts.find((l) => l.trackId === selected);
      if (chosen !== undefined) {
        g.circle(chosen.sx, chosen.sy, SYMBOL_PX + 5);
        for (const b of selectionBoxes) g.rect(b.x, b.y, b.w, b.h);
        g.stroke({ ...stroke(), color: palette.selected });
      }
    }
    for (const [id, entry] of labelViews) {
      if (seen.has(id)) continue;
      entry.container.destroy({ children: true });
      labelViews.delete(id);
    }
  }

  /**
   * El circuito de cada espera autorizada (N-21), en el color de los datos del FDP: es una
   * autorización, no una posición. Debajo de los blancos.
   */
  function drawHolds(g: Graphics): void {
    if (frame === null) return;
    let any = false;
    for (const plan of frame.plans) {
      if (plan.clearedHold === null || plan.trackId === null || plan.status === 'FINISHED') continue;
      const level = plan.clearedLevelFt;
      const points = holdPattern(plan.clearedHold, plan.route, level, videoMap);
      if (points === null) continue;
      const first = toScreen(view, (points[0] as ScopePoint).x, (points[0] as ScopePoint).y);
      g.moveTo(first.sx, first.sy);
      for (let i = 1; i < points.length; i++) {
        const s = toScreen(view, (points[i] as ScopePoint).x, (points[i] as ScopePoint).y);
        g.lineTo(s.sx, s.sy);
      }
      any = true;
    }
    if (any) g.stroke({ ...stroke(), color: palette.labelFdp, alpha: 0.7 });
  }

  /**
   * Las alertas en la capa que parpadea: una línea entre las dos pistas del STCA y un recuadro en
   * el blanco y en la etiqueta de cada pista alertada. Las resueltas ya no se marcan: quedan en la
   * lista del panel. Se dibuja después de las pistas, que son las que dejan las etiquetas ubicadas.
   */
  function drawAlerts(): void {
    const g = alertGraphics;
    g.clear();
    alertActive = false;
    const live = frame === null ? [] : frame.alerts.filter((alert) => alert.state !== 'RESOLVED');
    if (live.length === 0) return;
    const marked = new Set<number>();
    for (const alert of live) {
      if (alert.kind !== 'STCA') {
        marked.add(alert.trackId);
        continue;
      }
      const [one, other] = alert.trackIds;
      marked.add(one);
      marked.add(other);
      const from = layouts.find((l) => l.trackId === one);
      const to = layouts.find((l) => l.trackId === other);
      if (from !== undefined && to !== undefined) g.moveTo(from.sx, from.sy).lineTo(to.sx, to.sy);
    }
    // En PixiJS v8 cada `stroke` consume el trazado pendiente: la línea del par va aparte.
    g.stroke({ ...stroke(2), color: palette.alert });
    for (const layout of layouts) {
      if (!marked.has(layout.trackId)) continue;
      g.circle(layout.sx, layout.sy, SYMBOL_PX + 3);
      g.rect(layout.label.x, layout.label.y, layout.label.w, layout.label.h);
    }
    g.stroke({ ...stroke(2), color: palette.alert });
    alertActive = true;
  }

  // ── Medición ─────────────────────────────────────────────────────────────────────────────────

  function trackById(trackId: number): ScopeTrack | undefined {
    return frame?.tracks.find((t) => t.id === trackId);
  }

  /** Dónde está un extremo ahora; null si su pista ya no se presenta (`prune` la saca en el cuadro). */
  function endPoint(end: MeasureEnd): ScopePoint | null {
    if (end.kind === 'POINT') return end.point;
    const track = trackById(end.trackId);
    return track === undefined ? null : { x: track.x, y: track.y };
  }

  /** El extremo bajo el puntero: la pista si está sobre su blanco o su etiqueta; si no, el punto. */
  function endAt(sx: number, sy: number): MeasureEnd {
    const hit = hitTest(layouts, sx, sy);
    if (hit !== null && trackById(hit.trackId) !== undefined) return { kind: 'TRACK', trackId: hit.trackId };
    return { kind: 'POINT', point: toWorld(view, sx, sy) };
  }

  function measureBetween(from: MeasureEnd, to: MeasureEnd): Measurement | null {
    const a = endPoint(from);
    const b = endPoint(to);
    return a === null || b === null ? null : measure(a, b, init.variationDeg);
  }

  function currentMeasurement(): Measurement | null {
    return tool.current === null ? null : measureBetween(tool.current.from, tool.current.to);
  }

  /** La medición anclada cuyo texto está bajo el puntero, o −1. */
  function pinnedAt(sx: number, sy: number): number {
    return pinnedBoxes.findIndex((b) => sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h);
  }

  function pinnedText(index: number): BitmapText {
    while (pinnedLayer.children.length <= index) pinnedLayer.addChild(newToolText());
    return pinnedLayer.children[index] as BitmapText;
  }

  function drawTool(): void {
    const g = toolGraphics;
    g.clear();
    drawPinned(g);
    const line = tool.current;
    const a = line === null ? null : endPoint(line.from);
    const b = line === null ? null : endPoint(line.to);
    const m = line === null ? null : measureBetween(line.from, line.to);
    if (a === null || b === null || m === null) {
      toolText.visible = false;
      return;
    }
    const sa = toScreen(view, a.x, a.y);
    const sb = toScreen(view, b.x, b.y);
    g.circle(sa.sx, sa.sy, 3);
    // El vector recién sacado de una pista, antes de que el puntero se mueva, no mide nada todavía.
    const empty = line !== null && line.to.kind === 'TRACK' && line.from.kind === 'TRACK' && line.to.trackId === line.from.trackId;
    if (!empty) g.moveTo(sa.sx, sa.sy).lineTo(sb.sx, sb.sy);
    g.stroke({ ...stroke(), color: palette.selected });
    toolText.visible = !empty;
    if (empty) return;
    toolText.text = init.formatMeasurement(m);
    toolText.position.set(sb.sx + 8, sb.sy + 4);
  }

  /**
   * Las mediciones ancladas: una línea entre las dos pistas y el rumbo y la distancia a mitad de
   * camino, donde no tapan los blancos ni sus etiquetas.
   */
  function drawPinned(g: Graphics): void {
    const boxes: Box[] = [];
    tool.pinned.forEach((pair, i) => {
      const text = pinnedText(i);
      const a = endPoint({ kind: 'TRACK', trackId: pair.from });
      const b = endPoint({ kind: 'TRACK', trackId: pair.to });
      if (a === null || b === null) {
        text.visible = false;
        boxes.push({ x: 0, y: 0, w: 0, h: 0 });
        return;
      }
      const sa = toScreen(view, a.x, a.y);
      const sb = toScreen(view, b.x, b.y);
      g.moveTo(sa.sx, sa.sy).lineTo(sb.sx, sb.sy);
      text.text = init.formatMeasurement(measure(a, b, init.variationDeg));
      text.visible = true;
      text.position.set((sa.sx + sb.sx) / 2 + 6, (sa.sy + sb.sy) / 2 + 4);
      boxes.push({ x: text.x - 3, y: text.y - 3, w: text.width + 6, h: text.height + 6 });
    });
    if (tool.pinned.length > 0) g.stroke({ ...stroke(), color: palette.selected });
    for (let i = tool.pinned.length; i < pinnedLayer.children.length; i++) (pinnedLayer.children[i] as BitmapText).visible = false;
    pinnedBoxes = boxes;
  }

  // ── Ciclo de dibujo ──────────────────────────────────────────────────────────────────────────

  function draw(): void {
    scheduled = 0;
    if (destroyed) return;
    const start = performance.now();
    if (mapDirty) {
      drawMap();
      mapDirty = false;
    }
    const mapEnd = performance.now();
    drawTracks();
    drawAlerts();
    drawTool();
    const tracksEnd = performance.now();
    identGraphics.alpha = identIntensity(tracksEnd);
    alertGraphics.alpha = alertIntensity(tracksEnd);
    app.render();
    const end = performance.now();
    schedulePulse();
    const ms = end - start;
    stats = {
      draws: stats.draws + 1,
      lastMs: ms,
      maxMs: Math.max(stats.maxMs, ms),
      lastPhasesMs: { map: mapEnd - start, tracks: tracksEnd - mapEnd, render: end - tracksEnd },
      pulses: stats.pulses,
    };
  }

  function requestDraw(): void {
    if (scheduled === 0 && !destroyed) scheduled = requestAnimationFrame(draw);
  }

  function identIntensity(timeMs: number): number {
    return reducedMotion ? 1 : identPulse(timeMs);
  }

  /** Con «reducir movimiento», la alerta se ve en rojo fijo en lugar de parpadear. */
  function alertIntensity(timeMs: number): number {
    return reducedMotion ? 1 : alertBlink(timeMs);
  }

  /**
   * Un paso del pulso: solo cambia la opacidad de la capa de IDENT y compone. Si en este cuadro ya
   * viene un dibujo completo, lo deja a él, que vuelve a programar el pulso al terminar.
   */
  function pulseTick(now: number): void {
    pulseScheduled = 0;
    if (destroyed || (!identActive && !alertActive) || scheduled !== 0) return;
    identGraphics.alpha = identIntensity(now);
    alertGraphics.alpha = alertIntensity(now);
    app.render();
    stats = { ...stats, pulses: stats.pulses + 1 };
    pulseScheduled = requestAnimationFrame(pulseTick);
  }

  /**
   * Después de un dibujo completo: el pulso sigue en el cuadro siguiente si alguna pista tiene
   * IDENT o alguna alerta está encendida.
   */
  function schedulePulse(): void {
    if (pulseScheduled !== 0) {
      cancelAnimationFrame(pulseScheduled);
      pulseScheduled = 0;
    }
    if ((identActive || alertActive) && !reducedMotion && !destroyed) pulseScheduled = requestAnimationFrame(pulseTick);
  }

  function setView(next: Viewport): void {
    view = next;
    mapDirty = true;
    requestDraw();
    init.callbacks?.onViewChange?.(view);
  }

  function select(trackId: number | null): void {
    if (selected === trackId) return;
    selected = trackId;
    requestDraw();
    init.callbacks?.onSelect?.(trackId);
  }

  function notifyMeasure(): void {
    init.callbacks?.onMeasure?.(currentMeasurement());
  }

  function setTool(next: MeasureState): void {
    if (next === tool) return;
    tool = next;
    requestDraw();
    notifyMeasure();
  }

  /**
   * Clic sin arrastre con el botón de medir. Sobre el texto de una medición anclada, la quita. Si
   * no, el vector sale de la pista elegida —o, si no hay ninguna, de la que está bajo el puntero, que
   * pasa a ser la elegida— y sigue al puntero; si el clic cae ya sobre otra pista, quedan ancladas.
   * Sin pista elegida y en el fondo, borra la medición de trabajo, como siempre.
   */
  function measureClick(sx: number, sy: number, under: MeasureEnd): void {
    const hitPinned = pinnedAt(sx, sy);
    if (hitPinned !== -1) {
      setTool(unpin(tool, hitPinned));
      return;
    }
    const chosen = selected !== null && trackById(selected) !== undefined ? selected : null;
    const origin = chosen ?? (under.kind === 'TRACK' ? under.trackId : null);
    if (origin === null) {
      setTool(clearCurrent(tool));
      return;
    }
    if (chosen === null) select(origin);
    const following = startFollowing(tool, origin);
    setTool(under.kind === 'TRACK' && under.trackId !== origin ? finish(following, under) : moveEnd(following, under));
  }

  // ── Puntero y teclado ────────────────────────────────────────────────────────────────────────

  const local = (event: PointerEvent | WheelEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function cursorFor(hit: Hit | null): string {
    if (measureMode || tool.following) return 'crosshair';
    // Un campo se toca para dar una instrucción; el resto de la etiqueta, para moverla.
    if (hit?.kind === 'LABEL') return hit.cell === null ? 'move' : 'pointer';
    if (hit?.kind === 'TARGET') return 'pointer';
    return 'default';
  }

  function onPointerDown(event: PointerEvent): void {
    const { x, y } = local(event);
    canvas.focus();
    canvas.setPointerCapture(event.pointerId);
    const measuring = event.button === 2 || (event.button === 0 && measureMode);
    // El vector que sigue al puntero lo termina el clic siguiente, del botón que sea.
    if (tool.following && (measuring || event.button === 0)) {
      setTool(finish(tool, endAt(x, y)));
      gesture = { kind: 'NONE' };
      return;
    }
    if (measuring) {
      gesture = { kind: 'MEASURE', startX: x, startY: y, from: endAt(x, y), moved: false };
      return;
    }
    if (event.button !== 0) return;
    const hit = hitTest(layouts, x, y);
    if (hit?.kind === 'LABEL') {
      select(hit.trackId);
      gesture = {
        kind: 'LABEL',
        trackId: hit.trackId,
        cell: hit.cell,
        startX: x,
        startY: y,
        start: offsets.get(hit.trackId) ?? DEFAULT_LABEL_OFFSET,
        moved: false,
      };
    } else if (hit?.kind === 'TARGET') {
      select(hit.trackId);
      gesture = { kind: 'NONE' };
    } else {
      gesture = { kind: 'PAN', lastX: x, lastY: y, startX: x, startY: y, moved: false };
    }
  }

  function onPointerMove(event: PointerEvent): void {
    const { x, y } = local(event);
    switch (gesture.kind) {
      case 'NONE':
        if (tool.following) setTool(moveEnd(tool, endAt(x, y)));
        canvas.style.cursor = cursorFor(hitTest(layouts, x, y));
        return;
      case 'PAN': {
        if (!gesture.moved && Math.hypot(x - gesture.startX, y - gesture.startY) < DRAG_THRESHOLD_PX) return;
        gesture.moved = true;
        canvas.style.cursor = 'grabbing';
        const dx = x - gesture.lastX;
        const dy = y - gesture.lastY;
        gesture.lastX = x;
        gesture.lastY = y;
        setView(panBy(view, dx, dy));
        return;
      }
      case 'LABEL': {
        if (!gesture.moved && Math.hypot(x - gesture.startX, y - gesture.startY) < DRAG_THRESHOLD_PX) return;
        gesture.moved = true;
        offsets.set(gesture.trackId, { dx: gesture.start.dx + x - gesture.startX, dy: gesture.start.dy + y - gesture.startY });
        requestDraw();
        return;
      }
      case 'MEASURE':
        if (!gesture.moved) {
          if (Math.hypot(x - gesture.startX, y - gesture.startY) < DRAG_THRESHOLD_PX) return;
          gesture.moved = true;
          tool = startDrag(tool, gesture.from);
        }
        setTool(moveEnd(tool, endAt(x, y)));
        requestDraw();
        return;
    }
  }

  function onPointerUp(event: PointerEvent): void {
    const { x, y } = local(event);
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (gesture.kind === 'PAN' && !gesture.moved) select(null);
    if (gesture.kind === 'LABEL' && !gesture.moved && gesture.cell !== null) {
      init.callbacks?.onLabelField?.(gesture.trackId, gesture.cell.field, gesture.cell.box);
    }
    if (gesture.kind === 'MEASURE') {
      if (gesture.moved) setTool(finish(tool, endAt(x, y)));
      else measureClick(x, y, gesture.from);
    }
    gesture = { kind: 'NONE' };
    canvas.style.cursor = cursorFor(hitTest(layouts, x, y));
  }

  function onWheel(event: WheelEvent): void {
    event.preventDefault();
    const { x, y } = local(event);
    setView(zoomAt(view, event.deltaY < 0 ? WHEEL_FACTOR : 1 / WHEEL_FACTOR, x, y));
  }

  function onKeyDown(event: KeyboardEvent): void {
    const cx = view.widthPx / 2;
    const cy = view.heightPx / 2;
    switch (event.key) {
      case '+':
      case '=':
        setView(zoomAt(view, WHEEL_FACTOR, cx, cy));
        break;
      case '-':
        setView(zoomAt(view, 1 / WHEEL_FACTOR, cx, cy));
        break;
      case 'ArrowLeft':
        setView(panBy(view, KEY_PAN_PX, 0));
        break;
      case 'ArrowRight':
        setView(panBy(view, -KEY_PAN_PX, 0));
        break;
      case 'ArrowUp':
        setView(panBy(view, 0, KEY_PAN_PX));
        break;
      case 'ArrowDown':
        setView(panBy(view, 0, -KEY_PAN_PX));
        break;
      case 'Escape': {
        // Primero el vector o la medición de trabajo; las ancladas no, que se quitan a propósito.
        const next = cancel(tool);
        if (next !== tool) {
          setTool(next);
          canvas.style.cursor = cursorFor(null);
        } else select(null);
        break;
      }
      default:
        return;
    }
    event.preventDefault();
  }

  const preventMenu = (event: Event) => event.preventDefault();
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKeyDown);
  canvas.addEventListener('contextmenu', preventMenu);

  const observer = new ResizeObserver(() => {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    if (width === view.widthPx && height === view.heightPx) return;
    app.renderer.resize(width, height);
    setView(resize(view, width, height));
  });
  observer.observe(host);
  requestDraw();

  return {
    setFrame(next) {
      frame = next;
      plans = new Map(next.plans.map((p) => [p.id, p]));
      // Los sensores se dibujan con el mapa: su estado puede cambiar con un cuadro.
      if (options.layers.SENSORS) mapDirty = true;
      const ids = new Set(next.tracks.map((t) => t.id));
      tool = prune(tool, (id) => ids.has(id));
      requestDraw();
      if (tool.current !== null) notifyMeasure();
    },
    setVideoMap(map) {
      videoMap = map;
      rebuildFixLabels();
      mapDirty = true;
      requestDraw();
    },
    setOptions(next) {
      options = next;
      mapDirty = true;
      requestDraw();
    },
    setPalette(next) {
      basePalette = next;
      repaint();
    },
    setPresentation(next) {
      const resize = next.labelFontPx !== presentation.labelFontPx;
      presentation = next;
      if (resize) rebuildFont();
      repaint();
    },
    setSelected(trackId) {
      select(trackId);
    },
    setRange(rangeNm) {
      setView(withRange(view, rangeNm));
    },
    stepRange(direction) {
      setView(withRange(view, nextRange(view, direction)));
    },
    centerOn(point) {
      setView({ ...view, centerX: point.x, centerY: point.y });
    },
    setMeasureMode(on) {
      measureMode = on;
      canvas.style.cursor = cursorFor(null);
    },
    measureFromSelected() {
      if (selected === null || trackById(selected) === undefined) return false;
      setTool(startFollowing(tool, selected));
      canvas.style.cursor = 'crosshair';
      // Llega desde un botón: el foco pasa al scope para que Escape cancele el vector.
      canvas.focus({ preventScroll: true });
      return true;
    },
    clearMeasurement() {
      setTool(clearAll(tool));
      canvas.style.cursor = cursorFor(null);
    },
    measureState: () => tool,
    view: () => view,
    stats: () => stats,
    destroy() {
      destroyed = true;
      if (scheduled !== 0) cancelAnimationFrame(scheduled);
      if (pulseScheduled !== 0) cancelAnimationFrame(pulseScheduled);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('contextmenu', preventMenu);
      app.destroy({ removeView: true }, { children: true });
      BitmapFont.uninstall(fontName);
    },
  };
}

