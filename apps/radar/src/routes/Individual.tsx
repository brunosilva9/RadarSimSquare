/**
 * `#/individual`: la posición radar en un solo navegador (N-05, N-08).
 *
 * Primero se prepara el ejercicio (tránsito del generador de ATCsimS o de demostración) y después
 * se controla. La sesión corre en un Web Worker y la pantalla recibe solo lo observado y lo
 * autorizado (PLAN.md §4.9). Las instrucciones salen por la
 * línea de órdenes o por el menú de cada campo de la etiqueta, y el piloto colaciona con voz (N-07).
 * Al terminar, el motor entrega el registro y la pantalla de cierre ofrece guardarlo (N-08).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { ScopeFrame } from '@atcsims-radar/scope';

import { useRadio } from '../comms/useRadio.js';
import { ExerciseSetup } from '../components/ExerciseSetup.js';
import { RadarPosition, type PositionNotice } from '../components/RadarPosition.js';
import { RunClosing } from '../components/RunClosing.js';
import type { NavBase } from '../navdata/types.js';
import { radioLanguage } from '../comms/preferences.js';
import { i18n } from '../i18n/index.js';
import { SaveRunFailure, type ClosedRun } from '../runs/record.js';
import { startSession, type SessionClient } from '../session/client.js';
import { SPEEDS, type Speed, type TransmitMessage } from '../session/protocol.js';
import { useAuthStore } from '../state/auth.js';
import { useRecipeBank } from '../state/bank.js';
import { useNavdataStore } from '../state/navdata.js';
import { saveRun } from '../state/runs.js';
import { buildWorld, DEFAULT_QNH_HPA, type RadarWorld } from '../world/build.js';
import { exerciseSafety, runwayOf } from '../world/safety.js';
import { exerciseClock, type ExerciseDefinition } from '../world/definition.js';
import {
  TEST_MSSR_RANGE_NM,
  TEST_PSR_RANGE_NM,
  TEST_SENSOR_ELEVATION_FT,
  TEST_SENSOR_RPM,
  testSensors,
} from '../world/testSensors.js';
import styles from '../components/RadarPosition.module.css';

export function Individual() {
  const { t } = useTranslation();
  const nav = useNavdataStore((s) => s.base);
  const outcome = useMemo(() => (nav === null ? null : buildWorld(nav)), [nav]);
  if (nav === null || outcome === null) return null;
  if (outcome.world === null) {
    return (
      <div className={styles.problem} role="alert">
        <p>{t(`individual.problems.${outcome.problem}`)}</p>
        {outcome.detail !== null ? <p className={styles.detail}>{outcome.detail}</p> : null}
        <Link to="/datos">{t('individual.notices.missingDataLink')}</Link>
      </div>
    );
  }
  return <IndividualSession nav={nav} world={outcome.world} />;
}

/**
 * Preparar, controlar y cerrar se alternan: «Nuevo ejercicio» vuelve a la preparación con lo último
 * elegido, y «Repetir» vuelve a correr el mismo ejercicio desde el comienzo.
 */
function IndividualSession({ nav, world }: { nav: NavBase; world: RadarWorld }) {
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const bank = useRecipeBank(uid);
  const [definition, setDefinition] = useState<ExerciseDefinition | null>(null);
  const [previous, setPrevious] = useState<ExerciseDefinition | null>(null);
  const [closed, setClosed] = useState<ClosedRun | null>(null);
  const [attempt, setAttempt] = useState(0);
  if (closed !== null) {
    return (
      <RunClosing
        run={closed}
        onSave={(file) => (uid === null ? Promise.reject(new SaveRunFailure('GENERIC')) : saveRun(file, uid))}
        onRepeat={() => {
          setClosed(null);
          setAttempt((a) => a + 1);
        }}
        onNewExercise={() => {
          setClosed(null);
          setDefinition(null);
        }}
      />
    );
  }
  if (definition === null) {
    return (
      <ExerciseSetup
        nav={nav}
        world={world}
        previous={previous}
        bank={bank}
        onStart={(d) => {
          setPrevious(d);
          setDefinition(d);
        }}
      />
    );
  }
  return (
    <IndividualView
      key={attempt}
      nav={nav}
      world={world}
      definition={definition}
      onNewExercise={() => setDefinition(null)}
      onClosed={setClosed}
    />
  );
}

interface IndividualViewProps {
  readonly nav: NavBase;
  readonly world: RadarWorld;
  readonly definition: ExerciseDefinition;
  readonly onNewExercise: () => void;
  readonly onClosed: (run: ClosedRun) => void;
}

/** Terminar pide confirmación: lo simulado hasta ese momento queda como el ejercicio. */
type Finishing = 'NO' | 'CONFIRM' | 'CLOSING';

function IndividualView({ nav, world, definition, onNewExercise, onClosed }: IndividualViewProps) {
  const { t } = useTranslation();
  const [useTestSensors, setUseTestSensors] = useState(false);
  const [run, setRun] = useState(0);
  const [frame, setFrame] = useState<ScopeFrame | null>(null);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<Speed>(1);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [finishing, setFinishing] = useState<Finishing>('NO');
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const clientRef = useRef<SessionClient | null>(null);
  const commandRef = useRef<HTMLInputElement | null>(null);
  const send = useCallback((message: Omit<TransmitMessage, 'type'>) => clientRef.current?.transmit(message), []);
  const radio = useRadio({ nav, frame, selected, variationDeg: world.variationDeg, send: frame === null ? null : send });
  // El worker contesta desde un efecto: siempre con los manejadores del último render.
  const radioRef = useRef(radio);
  radioRef.current = radio;

  const baseHasSensors = world.sensors.length > 0;
  const sensors = useMemo(
    () => (baseHasSensors ? world.sensors : useTestSensors ? testSensors() : []),
    [baseHasSensors, world.sensors, useTestSensors],
  );

  useEffect(() => {
    setFrame(null);
    setEngineError(null);
    setPaused(false);
    setSpeed(1);
    setSelected(null);
    setFinishing('NO');
    radioRef.current.reset();
    if (sensors.length === 0) return;
    const client = startSession(
      {
        setup: {
          base: world.base,
          sensors,
          fdp: world.fdp,
          seed: definition.seed,
          aircraft: definition.aircraft,
          plans: definition.plans,
          // Sin instructor, las redes van con los parámetros del ejercicio (N-13).
          safety: exerciseSafety(world.separation, runwayOf(definition)),
        },
        entries: definition.entries,
      },
      {
        onMessage: (message) => {
          if (message.type === 'FRAME') {
            setFrame(message.frame);
            setPaused(message.paused);
            setSpeed(message.speed);
          } else if (message.type === 'REPLY') radioRef.current.onReply(message);
          else if (message.type === 'NO_REPLY') radioRef.current.onNoReply(message.transmissionId);
          else if (message.type === 'CLOSED') {
            onClosedRef.current({ definition, log: message.log, summary: message.summary, replay: message.replay, language: radioLanguage(i18n.resolvedLanguage) });
          } else setEngineError(message.message);
        },
      },
    );
    clientRef.current = client;
    return () => {
      client.stop();
      clientRef.current = null;
    };
  }, [world, sensors, definition, run]);

  // Elegir una aeronave deja la línea de órdenes lista para escribirle.
  const onSelect = useCallback((id: number | null) => {
    setSelected(id);
    if (id !== null) commandRef.current?.focus({ preventScroll: true });
  }, []);

  const notices: PositionNotice[] = [];
  if (!baseHasSensors && !useTestSensors) {
    notices.push({
      key: 'noSensors',
      text: t('individual.notices.noSensors'),
      action: { label: t('individual.notices.useTestSensors'), run: () => setUseTestSensors(true) },
    });
  }
  if (!baseHasSensors && useTestSensors) {
    notices.push({
      key: 'testSensors',
      text: t('individual.notices.testSensors', {
        psr: TEST_PSR_RANGE_NM,
        mssr: TEST_MSSR_RANGE_NM,
        rpm: TEST_SENSOR_RPM,
        elevation: TEST_SENSOR_ELEVATION_FT,
      }),
      action: { label: t('individual.notices.removeTestSensors'), run: () => setUseTestSensors(false) },
    });
  }
  if (world.variationDeg === null) notices.push({ key: 'trueBearings', text: t('individual.notices.trueBearings') });
  if (world.origin.source === 'FIX_AVERAGE') notices.push({ key: 'origin', text: t('individual.notices.originFromFixes') });
  const source = definition.source;
  if (source.kind === 'DEMO') notices.push({ key: 'demo', text: t('individual.notices.demo', { count: source.count, qnh: DEFAULT_QNH_HPA }) });
  else {
    const placed = definition.traffic?.placed.length ?? 0;
    notices.push(
      source.kind === 'GENERATED'
        ? {
            key: 'generated',
            text: t('individual.notices.generated', { configuration: source.configuration, seed: source.request.seed, placed, qnh: DEFAULT_QNH_HPA }),
          }
        : {
            key: 'atcsims',
            text: t('individual.notices.atcsims', {
              name: source.name,
              configuration: source.configuration,
              runway: source.runway,
              placed,
              qnh: DEFAULT_QNH_HPA,
            }),
          },
    );
    const unplaced = definition.traffic?.unplaced.length ?? 0;
    if (unplaced > 0) notices.push({ key: 'unplaced', text: t('individual.notices.unplaced', { count: unplaced }) });
    const assumed = definition.traffic?.placed.filter((p) => p.assumptions.length > 0).length ?? 0;
    if (assumed > 0) notices.push({ key: 'assumptions', text: t('individual.notices.assumptions', { count: assumed }) });
  }
  if (engineError !== null) notices.push({ key: 'engine', text: `${t('individual.problems.engineStopped')} ${engineError}` });

  const running = frame !== null;
  return (
    <RadarPosition
      world={world}
      frame={frame}
      selected={selected}
      onSelect={onSelect}
      onPanelSelect={setSelected}
      radio={radio}
      commandRef={commandRef}
      notices={notices}
      toolbarStart={
        <div className={styles.toolGroup}>
          <span className={styles.eyebrow}>{t(`individual.eyebrow.${source.kind}`)}</span>
          <span className={styles.clock} aria-live="off">
            {frame === null ? '--:--:--' : exerciseClock(definition.startTime, frame.timeS)}
          </span>
        </div>
      }
      toolbarEnd={
        <div className={styles.toolGroup}>
          <button type="button" className={styles.button} disabled={!running} onClick={() => clientRef.current?.setPaused(!paused)}>
            {paused ? t('individual.resume') : t('individual.pause')}
          </button>
          <div className={styles.segmented} role="group" aria-label={t('individual.speed')}>
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                className={s === speed ? styles.buttonActive : styles.button}
                aria-pressed={s === speed}
                disabled={!running}
                onClick={() => clientRef.current?.setSpeed(s)}
              >
                {t('individual.speedValue', { speed: s })}
              </button>
            ))}
          </div>
          <button type="button" className={styles.button} onClick={() => setRun((r) => r + 1)}>
            {t('individual.restart')}
          </button>
          <button type="button" className={styles.button} onClick={onNewExercise}>
            {t('individual.newExercise')}
          </button>
          <button
            type="button"
            className={styles.button}
            disabled={!running || finishing !== 'NO'}
            onClick={() => setFinishing('CONFIRM')}
          >
            {finishing === 'CLOSING' ? t('individual.closing') : t('individual.finish')}
          </button>
        </div>
      }
      banner={
        finishing === 'CONFIRM' ? (
          <div className={styles.confirm} role="group" aria-label={t('individual.finish')}>
            <span>{t('individual.finishConfirm')}</span>
            <span className={styles.confirmActions}>
              <button
                type="button"
                className={styles.buttonActive}
                autoFocus
                onClick={() => {
                  setFinishing('CLOSING');
                  clientRef.current?.close();
                }}
              >
                {t('individual.finishYes')}
              </button>
              <button type="button" className={styles.button} onClick={() => setFinishing('NO')}>
                {t('individual.finishNo')}
              </button>
            </span>
          </div>
        ) : null
      }
    />
  );
}
