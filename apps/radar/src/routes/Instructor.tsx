/**
 * `#/instructor`: el puesto del instructor de la sesión multipuesto (N-09, CU-16 básico).
 *
 * Prepara el ejercicio igual que el modo individual, abre la sesión (con pseudopiloto o con pilotos
 * automáticos), comparte los enlaces de los otros puestos, maneja el reloj común y cierra con el
 * registro. La sesión abre en pausa: el reloj corre cuando el instructor la comienza, así los
 * puestos alcanzan a sumarse. Cada minuto guarda un *snapshot* para los que llegan tarde.
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ENGINE_VERSION } from '@atcsims-radar/session';
import type { PilotMode } from '@atcsims-radar/sim';

import { ExerciseSetup } from '../components/ExerciseSetup.js';
import { PilotPanel } from '../components/PilotPanel.js';
import { RadarPosition, type PositionNotice } from '../components/RadarPosition.js';
import { RunClosing } from '../components/RunClosing.js';
import { StationGate, StationMessage } from '../components/StationGate.js';
import { db } from '../lib/firebase.js';
import { definitionOf, worldPayload, type SessionDoc, type StationRole } from '../multi/documents.js';
import { closeRadarSession, createRadarSession } from '../multi/firestore.js';
import { openingClock, sessionSetup, stationLink } from '../multi/open.js';
import { sessionWrites, stationProblemOf, useStation, type StationProblem } from '../multi/useStation.js';
import type { NetworkStats } from '../session/stationProtocol.js';
import type { NavBase } from '../navdata/types.js';
import { radioLanguage } from '../comms/preferences.js';
import { i18n } from '../i18n/index.js';
import type { ClosedRun } from '../runs/record.js';
import { SPEEDS } from '../session/protocol.js';
import { useAuthStore } from '../state/auth.js';
import { useRecipeBank } from '../state/bank.js';
import { useNavdataStore } from '../state/navdata.js';
import { saveRun } from '../state/runs.js';
import { buildWorld, type RadarWorld } from '../world/build.js';
import { exerciseClock, type ExerciseDefinition } from '../world/definition.js';
import { TEST_MSSR_RANGE_NM, TEST_PSR_RANGE_NM, TEST_SENSOR_ELEVATION_FT, TEST_SENSOR_RPM } from '../world/testSensors.js';
import styles from '../components/RadarPosition.module.css';
import own from './Instructor.module.css';

export function Instructor() {
  const { t } = useTranslation();
  const nav = useNavdataStore((s) => s.base);
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const outcome = useMemo(() => (nav === null ? null : buildWorld(nav)), [nav]);
  if (nav === null || outcome === null || uid === null) return null;
  if (outcome.world === null) {
    return (
      <StationMessage alert>
        <p>{t(`individual.problems.${outcome.problem}`)}</p>
        {outcome.detail !== null ? <p className={styles.detail}>{outcome.detail}</p> : null}
      </StationMessage>
    );
  }
  return <InstructorFlow nav={nav} world={outcome.world} uid={uid} />;
}

interface FlowProps {
  readonly nav: NavBase;
  readonly world: RadarWorld;
  readonly uid: string;
}

/** Preparar, abrir, conducir y cerrar. El id de la sesión va en la dirección: recargar vuelve a ella. */
function InstructorFlow({ nav, world, uid }: FlowProps) {
  const navigate = useNavigate();
  const sessionId = useSearchParams()[0].get('s');
  const [definition, setDefinition] = useState<ExerciseDefinition | null>(null);
  const [previous, setPrevious] = useState<ExerciseDefinition | null>(null);
  const [closed, setClosed] = useState<ClosedRun | null>(null);
  const bank = useRecipeBank(uid);

  if (sessionId !== null && sessionId !== '') {
    return (
      <InstructorStation
        key={sessionId}
        world={world}
        sessionId={sessionId}
        uid={uid}
        onClosed={(run) => {
          setClosed(run);
          setDefinition(null);
          navigate('/instructor', { replace: true });
        }}
      />
    );
  }
  if (closed !== null) {
    return (
      <RunClosing
        run={closed}
        onSave={(file) => saveRun(file, uid)}
        onRepeat={() => {
          setDefinition(closed.definition);
          setClosed(null);
        }}
        onNewExercise={() => setClosed(null)}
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
    <OpenSession
      world={world}
      definition={definition}
      uid={uid}
      onBack={() => setDefinition(null)}
      onOpened={(id) => navigate(`/instructor?s=${encodeURIComponent(id)}`)}
    />
  );
}

interface OpenSessionProps {
  readonly world: RadarWorld;
  readonly definition: ExerciseDefinition;
  readonly uid: string;
  readonly onBack: () => void;
  readonly onOpened: (sessionId: string) => void;
}

/** Último paso antes de abrir: quién pilota. Sin sensores en la base, se dice que van los de prueba. */
function OpenSession({ world, definition, uid, onBack, onOpened }: OpenSessionProps) {
  const { t } = useTranslation();
  const [pilotMode, setPilotMode] = useState<PilotMode>('PSEUDOPILOT');
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<StationProblem | null>(null);

  const open = () => {
    setOpening(true);
    setProblem(null);
    const setup = sessionSetup(world, definition, pilotMode);
    createRadarSession(db, uid, worldPayload(setup, definition), openingClock(Date.now()), ENGINE_VERSION, Date.now()).then(onOpened, (err: unknown) => {
      setOpening(false);
      setProblem(stationProblemOf(err));
    });
  };

  return (
    <div className={own.open}>
      <p className={styles.eyebrow}>{t('instructor.eyebrow')}</p>
      <h2 className={own.title}>{t('instructor.openTitle')}</h2>
      <p className={own.lead}>{t('instructor.openLead')}</p>
      <fieldset className={own.choice}>
        <legend>{t('instructor.pilots')}</legend>
        {(['PSEUDOPILOT', 'AUTO'] as const).map((mode) => (
          <label key={mode}>
            <input type="radio" name="pilotMode" value={mode} checked={pilotMode === mode} onChange={() => setPilotMode(mode)} />
            <span>
              <strong>{t(`instructor.pilotMode.${mode}`)}</strong>
              <span className={own.hint}>{t(`instructor.pilotModeHint.${mode}`)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {world.sensors.length === 0 ? (
        <p className={own.notice}>
          {t('instructor.testSensors', { psr: TEST_PSR_RANGE_NM, mssr: TEST_MSSR_RANGE_NM, rpm: TEST_SENSOR_RPM, elevation: TEST_SENSOR_ELEVATION_FT })}
        </p>
      ) : null}
      {problem !== null ? (
        <p className={own.error} role="alert">
          {t(`multi.openProblems.${problem}`)}
        </p>
      ) : null}
      <div className={own.actions}>
        <button type="button" className={own.primary} disabled={opening} onClick={open}>
          {opening ? t('instructor.opening') : t('instructor.open')}
        </button>
        <button type="button" className={styles.button} disabled={opening} onClick={onBack}>
          {t('instructor.back')}
        </button>
      </div>
    </div>
  );
}

interface InstructorStationProps {
  readonly world: RadarWorld;
  readonly sessionId: string;
  readonly uid: string;
  readonly onClosed: (run: ClosedRun) => void;
}

type Finishing = 'NO' | 'CONFIRM' | 'CLOSING';

function InstructorStation({ world, sessionId, uid, onClosed }: InstructorStationProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<number | null>(null);
  const [finishing, setFinishing] = useState<Finishing>('NO');
  const [copied, setCopied] = useState<string | null>(null);
  const station = useStation(db, sessionId, uid, 'instructor', {
    onClosed: (message) => {
      const payload = station.world;
      if (payload === null) return;
      // Primero se cierra la sesión para los demás; el registro queda en esta pantalla igual.
      void closeRadarSession(db, sessionId, Date.now()).catch(() => undefined);
      // Los controladores de la sesión podrán leer el registro (reglas de radarRuns).
      const students = Object.entries(station.session?.participants ?? {})
        .filter(([, role]) => role === 'alumno')
        .map(([participant]) => participant)
        .sort();
      onClosed({ definition: definitionOf(payload), log: message.log, summary: message.summary, replay: message.replay, language: radioLanguage(i18n.resolvedLanguage), students });
    },
  });

  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const session = station.session;
  if (session !== null && session.hostUid !== uid) {
    return (
      <StationMessage alert>
        <p>{t('instructor.notHost')}</p>
      </StationMessage>
    );
  }
  if (session?.status === 'CLOSED') {
    return (
      <StationMessage>
        <p>{t('instructor.alreadyClosed')}</p>
      </StationMessage>
    );
  }
  if (station.status.kind !== 'RUNNING') return <StationGate status={station.status} />;

  const view = station.view;
  const frame = view?.frame ?? null;
  const notStarted = view !== null && view.paused && frame !== null && frame.step === 0;
  const pseudopilot = station.world?.setup.pilotMode === 'PSEUDOPILOT';
  const notices: PositionNotice[] = [];
  if (world.variationDeg === null) notices.push({ key: 'trueBearings', text: t('individual.notices.trueBearings') });
  if (world.sensors.length === 0) {
    notices.push({
      key: 'testSensors',
      text: t('individual.notices.testSensors', { psr: TEST_PSR_RANGE_NM, mssr: TEST_MSSR_RANGE_NM, rpm: TEST_SENSOR_RPM, elevation: TEST_SENSOR_ELEVATION_FT }),
    });
  }
  if (station.writeProblem !== null) notices.push({ key: 'write', text: t(`multi.writeProblems.${station.writeProblem}`) });

  const copy = (role: 'alumno' | 'pseudopiloto') => {
    const link = stationLink(role, sessionId, window.location);
    void navigator.clipboard.writeText(link).then(() => setCopied(role));
  };

  return (
    <RadarPosition
      world={world}
      frame={frame}
      selected={selected}
      onSelect={setSelected}
      radio={null}
      notices={notices}
      widePanel={pseudopilot}
      toolbarStart={
        <div className={styles.toolGroup}>
          <span className={styles.eyebrow}>{t('instructor.eyebrow')}</span>
          <span className={styles.clock} aria-live="off">
            {frame === null ? '--:--:--' : exerciseClock(station.world?.exercise.startTime ?? null, frame.timeS)}
          </span>
        </div>
      }
      toolbarEnd={
        <div className={styles.toolGroup}>
          <button
            type="button"
            className={notStarted ? styles.buttonActive : styles.button}
            disabled={view === null || finishing !== 'NO'}
            onClick={() => station.client?.requestClock({ paused: !(view?.paused ?? false) })}
          >
            {notStarted ? t('instructor.start') : view?.paused === true ? t('individual.resume') : t('individual.pause')}
          </button>
          <div className={styles.segmented} role="group" aria-label={t('individual.speed')}>
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                className={s === view?.speed ? styles.buttonActive : styles.button}
                aria-pressed={s === view?.speed}
                disabled={view === null || finishing !== 'NO'}
                onClick={() => station.client?.requestClock({ speed: s })}
              >
                {t('individual.speedValue', { speed: s })}
              </button>
            ))}
          </div>
          <button type="button" className={styles.button} disabled={view === null || finishing !== 'NO'} onClick={() => setFinishing('CONFIRM')}>
            {finishing === 'CLOSING' ? t('individual.closing') : t('instructor.close')}
          </button>
        </div>
      }
      banner={
        finishing === 'CONFIRM' ? (
          <div className={styles.confirm} role="group" aria-label={t('instructor.close')}>
            <span>{t('instructor.closeConfirm')}</span>
            <span className={styles.confirmActions}>
              <button
                type="button"
                className={styles.buttonActive}
                autoFocus
                onClick={() => {
                  setFinishing('CLOSING');
                  station.client?.close();
                }}
              >
                {t('instructor.closeYes')}
              </button>
              <button type="button" className={styles.button} onClick={() => setFinishing('NO')}>
                {t('individual.finishNo')}
              </button>
            </span>
          </div>
        ) : null
      }
      panelTop={
        <>
          <SessionPanel
            session={session}
            copied={copied}
            pseudopilot={pseudopilot}
            network={view?.network ?? null}
            writes={station.writes}
            onCopy={copy}
          />
          {pseudopilot ? (
            <PilotPanel
              aircraft={station.pilot}
              variationDeg={world.variationDeg}
              onAnswer={(aircraftId, instructionId, accept) => station.client?.pilot({ kind: 'PILOT_ANSWER', aircraftId, instructionId, accept })}
              onSquawk={(aircraftId, code) => station.client?.pilot({ kind: 'PILOT_SQUAWK', aircraftId, code })}
            />
          ) : null}
        </>
      }
    />
  );
}

interface SessionPanelProps {
  readonly session: SessionDoc | null;
  readonly copied: string | null;
  readonly pseudopilot: boolean;
  readonly network: NetworkStats | null;
  /** Escrituras de este puesto. */
  readonly writes: number;
  readonly onCopy: (role: 'alumno' | 'pseudopiloto') => void;
}

/**
 * Los enlaces para los otros puestos y quiénes se sumaron, por puesto. Debajo, las dos medidas de
 * los criterios de N-09: cuántos eventos llegaron con más de 1 s y cuántas escrituras lleva la sesión.
 */
function SessionPanel({ session, copied, pseudopilot, network, writes, onCopy }: SessionPanelProps) {
  const { t } = useTranslation();
  const roles: ('alumno' | 'pseudopiloto')[] = pseudopilot ? ['alumno', 'pseudopiloto'] : ['alumno'];
  const count = (role: StationRole) => Object.values(session?.participants ?? {}).filter((r) => r === role).length;
  return (
    <section className={own.session} aria-labelledby="session-title">
      <h3 id="session-title" className={own.sectionTitle}>
        {t('instructor.sessionTitle')}
      </h3>
      <p className={own.hint}>{t(pseudopilot ? 'instructor.linksHint.PSEUDOPILOT' : 'instructor.linksHint.AUTO')}</p>
      <ul className={own.links}>
        {roles.map((role) => (
          <li key={role}>
            <span>
              {t(`instructor.role.${role}`)} <span className={own.joined}>{t('instructor.joined', { count: count(role) })}</span>
            </span>
            <button type="button" className={styles.button} onClick={() => onCopy(role)}>
              {copied === role ? t('instructor.copied') : t('instructor.copyLink')}
            </button>
          </li>
        ))}
      </ul>
      {network !== null ? (
        <p className={own.hint}>
          {network.received === 0
            ? t('instructor.networkNone')
            : t('instructor.network', {
                received: network.received,
                late: network.late,
                percent: Math.round((100 * (network.received - network.late)) / network.received),
              })}{' '}
          {t('instructor.writes', { count: sessionWrites(writes, network.received, Object.keys(session?.participants ?? {}).length) })}
        </p>
      ) : null}
    </section>
  );
}
