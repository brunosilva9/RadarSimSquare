/**
 * `#/controlador?s=` y `#/pseudopiloto?s=`: un puesto de la sesión multipuesto (N-09).
 *
 * El controlador trabaja igual que en el modo individual, sin pausa ni velocidad, que son del
 * instructor. El pseudopiloto ve el mismo scope y, al lado, sus aeronaves con lo que espera
 * respuesta. Cada puesto corre su motor; entre ellos solo viajan eventos (PLAN.md §5).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import { useRadio } from '../comms/useRadio.js';
import { PilotPanel } from '../components/PilotPanel.js';
import { RadarPosition, type PositionNotice } from '../components/RadarPosition.js';
import { StationGate, StationMessage } from '../components/StationGate.js';
import { db } from '../lib/firebase.js';
import type { StationRole } from '../multi/documents.js';
import { useStation, type Station as StationState } from '../multi/useStation.js';
import type { NavBase } from '../navdata/types.js';
import type { TransmitMessage } from '../session/protocol.js';
import { useAuthStore } from '../state/auth.js';
import { useNavdataStore } from '../state/navdata.js';
import { buildWorld, type RadarWorld } from '../world/build.js';
import { exerciseClock } from '../world/definition.js';
import styles from '../components/RadarPosition.module.css';

type GuestRole = Extract<StationRole, 'alumno' | 'pseudopiloto'>;

export function Station({ role }: { role: GuestRole }) {
  const { t } = useTranslation();
  const nav = useNavdataStore((s) => s.base);
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const sessionId = useSearchParams()[0].get('s');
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
  if (sessionId === null || sessionId === '') {
    return (
      <StationMessage alert>
        <p>{t('multi.noSession')}</p>
      </StationMessage>
    );
  }
  // Otra sesión es otro puesto: nada del anterior queda.
  return <GuestStation key={sessionId} nav={nav} world={outcome.world} sessionId={sessionId} uid={uid} role={role} />;
}

interface GuestStationProps {
  readonly nav: NavBase;
  readonly world: RadarWorld;
  readonly sessionId: string;
  readonly uid: string;
  readonly role: GuestRole;
}

function GuestStation({ nav, world, sessionId, uid, role }: GuestStationProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<number | null>(null);
  const commandRef = useRef<HTMLInputElement | null>(null);
  const clientRef = useRef<StationState['client']>(null);
  const send = useCallback((message: Omit<TransmitMessage, 'type'>) => clientRef.current?.transmit(message), []);
  const station = useStation(db, sessionId, uid, role, {
    onReply: (message) => radioRef.current.onReply(message),
    onNoReply: (id) => radioRef.current.onNoReply(id),
  });
  clientRef.current = station.client;
  const frame = station.view?.frame ?? null;
  const controller = role === 'alumno';
  const radio = useRadio({ nav, frame, selected, variationDeg: world.variationDeg, send: controller && frame !== null ? send : null });
  const radioRef = useRef(radio);
  radioRef.current = radio;

  // La fraseología es la del ejercicio; el controlador puede cambiarla después en el panel.
  const language = station.world?.exercise.language ?? null;
  useEffect(() => {
    if (language !== null) radioRef.current.setLanguage(language);
  }, [language]);

  // Cerrada la sesión, el motor del puesto ya no tiene a quién seguir.
  const ended = station.session?.status === 'CLOSED';
  useEffect(() => {
    if (ended) station.client?.stop();
  }, [ended, station.client]);

  const onSelect = useCallback(
    (id: number | null) => {
      setSelected(id);
      if (id !== null && controller) commandRef.current?.focus({ preventScroll: true });
    },
    [controller],
  );

  if (ended) {
    return (
      <StationMessage>
        <p>{t('multi.ended')}</p>
      </StationMessage>
    );
  }
  if (station.status.kind !== 'RUNNING') return <StationGate status={station.status} />;

  const notices: PositionNotice[] = [];
  if (world.variationDeg === null) notices.push({ key: 'trueBearings', text: t('individual.notices.trueBearings') });
  if (station.writeProblem !== null) notices.push({ key: 'write', text: t(`multi.writeProblems.${station.writeProblem}`) });

  const view = station.view;
  const startTime = station.world?.exercise.startTime ?? null;
  return (
    <RadarPosition
      world={world}
      frame={frame}
      selected={selected}
      onSelect={onSelect}
      onPanelSelect={setSelected}
      radio={controller ? radio : null}
      commandRef={commandRef}
      notices={notices}
      widePanel={!controller}
      toolbarStart={
        <div className={styles.toolGroup}>
          <span className={styles.eyebrow}>{t(`multi.eyebrow.${role}`)}</span>
          <span className={styles.clock} aria-live="off">
            {frame === null ? '--:--:--' : exerciseClock(startTime, frame.timeS)}
          </span>
        </div>
      }
      toolbarEnd={
        <div className={styles.toolGroup}>
          <span className={styles.clock} role="status">
            {view === null ? null : view.paused ? t('multi.paused') : t('individual.speedValue', { speed: view.speed })}
          </span>
          <Link to="/" className={styles.button}>
            {t('multi.leave')}
          </Link>
        </div>
      }
      panelTop={
        controller ? null : (
          <PilotPanel
            aircraft={station.pilot}
            variationDeg={world.variationDeg}
            onAnswer={(aircraftId, instructionId, accept) => station.client?.pilot({ kind: 'PILOT_ANSWER', aircraftId, instructionId, accept })}
            onSquawk={(aircraftId, code) => station.client?.pilot({ kind: 'PILOT_SQUAWK', aircraftId, code })}
          />
        )
      }
    />
  );
}
