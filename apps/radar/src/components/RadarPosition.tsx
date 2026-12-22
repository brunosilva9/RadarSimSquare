/**
 * La posición radar: el scope con sus herramientas, el menú de la etiqueta, las comunicaciones y el
 * panel de pistas (N-05 a N-07). La usan el modo individual y los puestos de la multipuesto (N-09):
 * cada pantalla pone en la barra lo suyo (reloj, pausa, cierre) y decide si hay radio.
 */

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { Box, LabelField, ScopeFrame } from '@atcsims-radar/scope';
import type { ScopeController } from '@atcsims-radar/scope/render';

import { callsignOfTrack } from '../comms/controller.js';
import { menuContext, tabForField, type MenuTab } from '../comms/labelMenu.js';
import type { useRadio } from '../comms/useRadio.js';
import { useAlertSound } from '../lib/alertSound.js';
import { useFullScreen } from '../lib/fullscreen.js';
import { useScopeSettings } from '../lib/scopeSettings.js';
import type { RadarWorld } from '../world/build.js';
import { AlertPanel } from './AlertPanel.js';
import { CommsPanel } from './CommsPanel.js';
import { LabelMenu } from './LabelMenu.js';
import { ScopeLegend, ScopeSettings } from './ScopeSettings.js';
import { ScopeView } from './ScopeView.js';
import { TrackPanel } from './TrackPanel.js';
import { TrainingNotice } from './TrainingNotice.js';
import styles from './RadarPosition.module.css';

/** Escala al abrir: el TMA entero, con margen para las STAR. */
export const INITIAL_RANGE_NM = 60;

export type Radio = ReturnType<typeof useRadio>;

/** Un aviso bajo la barra, con una acción opcional. */
export interface PositionNotice {
  readonly key: string;
  readonly text: string;
  readonly action?: { readonly label: string; readonly run: () => void };
}

export interface RadarPositionProps {
  readonly world: RadarWorld;
  readonly frame: ScopeFrame | null;
  readonly selected: number | null;
  readonly onSelect: (trackId: number | null) => void;
  /** Elegir desde el panel de pistas: por defecto, igual que en el scope. */
  readonly onPanelSelect?: (trackId: number | null) => void;
  /** Sin radio (instructor, pseudopiloto) no hay línea de órdenes ni menú en la etiqueta. */
  readonly radio: Radio | null;
  readonly commandRef?: RefObject<HTMLInputElement | null>;
  /** Lo propio de la pantalla, al comienzo y al final de la barra. */
  readonly toolbarStart: ReactNode;
  readonly toolbarEnd: ReactNode;
  /** Entre la barra y los avisos: una confirmación pendiente. */
  readonly banner?: ReactNode;
  readonly notices: readonly PositionNotice[];
  /** Arriba del panel de pistas: la lista del pseudopiloto o la sesión del instructor. */
  readonly panelTop?: ReactNode;
  readonly widePanel?: boolean;
}

/** El menú abierto sobre la etiqueta: de qué pista, en qué pestaña y junto a qué campo. */
interface OpenMenu {
  readonly id: number;
  readonly trackId: number;
  readonly tab: MenuTab;
  readonly anchor: Box;
}

export function RadarPosition(props: RadarPositionProps) {
  const { world, frame, selected, onSelect, radio } = props;
  const { t } = useTranslation();
  // Tema y ajustes del puesto, guardados por tema y aplicados sin recrear la sesión (N-18).
  const scope = useScopeSettings();
  // El aviso sonoro de las alertas también es del puesto (N-13).
  const sound = useAlertSound(frame?.alerts ?? null);
  const [measureMode, setMeasureMode] = useState(false);
  const [range, setRange] = useState(INITIAL_RANGE_NM);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const menuCount = useRef(0);
  const controllerRef = useRef<ScopeController | null>(null);
  // La pantalla completa es de la posición entera, no solo del scope: la barra y el panel siguen a
  // mano, y al dejar la posición el navegador sale solo (N-15).
  const page = useRef<HTMLDivElement>(null);
  const fullScreen = useFullScreen(page);

  // Cada clic en un campo abre un menú nuevo, con los valores de ese momento.
  const onLabelField = useCallback((trackId: number, field: LabelField, anchor: Box) => {
    setMenu({ id: ++menuCount.current, trackId, tab: tabForField(field), anchor });
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);

  // El menú es de una pista: se cierra al elegir otra, o si la pista deja de verse.
  const menuTrackGone = menu !== null && frame !== null && !frame.tracks.some((tr) => tr.id === menu.trackId);
  useEffect(() => {
    if (menu !== null && (selected !== menu.trackId || menuTrackGone)) setMenu(null);
  }, [menu, selected, menuTrackGone]);

  // El alcance se muestra redondeado: no hace falta volver a pintar el panel en cada cuadro de un zoom.
  const onRangeChange = useCallback((next: number) => setRange((r) => (Math.round(r) === Math.round(next) ? r : next)), []);

  return (
    <div className={styles.page} ref={page}>
      {/* En pantalla completa la cabecera de la aplicación queda fuera: la advertencia de
          finalidad formativa la lleva la posición (RNF-15). */}
      {fullScreen.active ? <TrainingNotice /> : null}
      <div className={styles.toolbar} role="toolbar" aria-label={t('individual.toolbar')}>
        {props.toolbarStart}
        <div className={styles.toolGroup}>
          <button type="button" className={styles.button} onClick={() => controllerRef.current?.stepRange(-1)} aria-label={t('individual.zoomIn')}>
            −
          </button>
          <span className={styles.range} title={t('individual.range')}>
            {t('individual.rangeValue', { range: Math.round(range) })}
          </span>
          <button type="button" className={styles.button} onClick={() => controllerRef.current?.stepRange(1)} aria-label={t('individual.zoomOut')}>
            +
          </button>
          <button type="button" className={styles.button} onClick={() => controllerRef.current?.centerOn(world.videoMap.center)}>
            {t('individual.center')}
          </button>
        </div>
        <div className={styles.toolGroup}>
          <button
            type="button"
            className={measureMode ? styles.buttonActive : styles.button}
            aria-pressed={measureMode}
            title={t('individual.measureHint')}
            onClick={() => {
              // Con una pista elegida, el vector sale de ella y lo termina el clic siguiente: la
              // herramienta no queda puesta, y el botón principal vuelve a elegir pistas.
              if (!measureMode && controllerRef.current?.measureFromSelected() === true) return;
              setMeasureMode((m) => !m);
            }}
          >
            {t('individual.measure')}
          </button>
          <button type="button" className={styles.button} onClick={() => controllerRef.current?.clearMeasurement()}>
            {t('individual.clearMeasure')}
          </button>
        </div>
        {fullScreen.available ? (
          <div className={styles.toolGroup}>
            <button
              type="button"
              className={fullScreen.active ? styles.buttonActive : styles.button}
              aria-pressed={fullScreen.active}
              title={t('individual.fullScreenHint')}
              onClick={fullScreen.toggle}
            >
              {fullScreen.active ? t('individual.fullScreenExit') : t('individual.fullScreen')}
            </button>
          </div>
        ) : null}
        {props.toolbarEnd}
      </div>

      {props.banner}

      <ul className={styles.notices}>
        {props.notices.map((n) => (
          <li key={n.key} className={styles.notice}>
            <span>{n.text}</span>
            {n.action ? (
              <button type="button" className={styles.button} onClick={n.action.run}>
                {n.action.label}
              </button>
            ) : null}
          </li>
        ))}
        <li className={styles.noticeQuiet}>
          {t('individual.notices.missingData')} <Link to="/datos">{t('individual.notices.missingDataLink')}</Link>
        </li>
      </ul>

      <div className={styles.work}>
        <div className={styles.scopeColumn}>
          <div className={styles.scope}>
            <ScopeView
              frame={frame}
              videoMap={world.videoMap}
              options={scope.options}
              presentation={scope.presentation}
              theme={scope.theme}
              selected={selected}
              variationDeg={world.variationDeg}
              measureMode={measureMode}
              initialRangeNm={INITIAL_RANGE_NM}
              onSelect={onSelect}
              onRangeChange={onRangeChange}
              {...(radio === null ? {} : { onLabelField })}
              controllerRef={controllerRef}
            >
              {menu !== null && radio !== null ? (
                <LabelMenu
                  key={menu.id}
                  callsign={callsignOfTrack(frame, menu.trackId)}
                  initialTab={menu.tab}
                  context={menuContext(frame, menu.trackId, world.variationDeg, world.videoMap.holds.map((h) => h.fix))}
                  magnetic={world.variationDeg !== null}
                  anchor={menu.anchor}
                  onSubmit={radio.submit}
                  onClose={closeMenu}
                />
              ) : null}
            </ScopeView>
          </div>
          {radio !== null ? (
            <CommsPanel
              entries={radio.entries}
              target={selected === null ? null : callsignOfTrack(frame, selected)}
              voiceOn={radio.voiceOn}
              voiceAvailable={radio.voiceAvailable}
              onVoiceChange={radio.setVoiceOn}
              onSubmit={radio.submit}
              {...(props.commandRef === undefined ? {} : { inputRef: props.commandRef })}
            />
          ) : null}
        </div>
        <aside className={props.widePanel === true ? styles.panelWide : styles.panel} aria-label={t('individual.panel')}>
          {props.panelTop}
          <AlertPanel
            frame={frame}
            selected={selected}
            onSelect={props.onPanelSelect ?? onSelect}
            soundOn={sound.on}
            onSound={sound.setOn}
          />
          <TrackPanel frame={frame} selected={selected} onSelect={props.onPanelSelect ?? onSelect} />
          <ScopeSettings
            theme={scope.theme}
            options={scope.options}
            presentation={scope.presentation}
            onTheme={scope.setTheme}
            onOptions={scope.setOptions}
            onPresentation={scope.setPresentation}
            onReset={scope.reset}
          />
          <ScopeLegend />
        </aside>
      </div>
    </div>
  );
}
