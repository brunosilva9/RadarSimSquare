/**
 * La lista del pseudopiloto (N-09, CU-15): sus aeronaves con el rumbo, el nivel y la velocidad
 * reales, y las instrucciones del controlador que esperan su respuesta. Ejecutar o no ejecutar
 * cada una, y cambiar el código, son eventos propios del puesto. El instructor ve la misma lista.
 */

import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import type { RadarInstruction } from '@atcsims-radar/sim';

import { holdLimitsText } from '../comms/holdText.js';
import type { PilotAircraft } from '../session/pilotView.js';
import styles from './PilotPanel.module.css';

export interface PilotPanelProps {
  readonly aircraft: readonly PilotAircraft[];
  /** Variación magnética: el pseudopiloto lee rumbos magnéticos, como el controlador. */
  readonly variationDeg: number | null;
  readonly onAnswer: (aircraftId: string, instructionId: string, accept: boolean) => void;
  readonly onSquawk: (aircraftId: string, code: string) => void;
}

const SQUAWK = /^[0-7]{4}$/;

const pad3 = (n: number) => String(n).padStart(3, '0');

/** Rumbo para mostrar: magnético si la base tiene variación, de 001 a 360. */
export function displayHeading(trueDeg: number, variationDeg: number | null): string {
  const deg = Math.round((((trueDeg - (variationDeg ?? 0)) % 360) + 360) % 360);
  return pad3(deg === 0 ? 360 : deg);
}

export function levelText(altitudeFt: number, reference: 'FL' | 'ALT'): string {
  return reference === 'FL' ? `FL${pad3(Math.round(altitudeFt / 100))}` : `${altitudeFt} ft`;
}

export function instructionText(t: TFunction, instruction: RadarInstruction, variationDeg: number | null): string {
  switch (instruction.kind) {
    case 'HEADING':
      return t(
        instruction.turn === 'LEFT' ? 'pilot.instruction.HEADING_LEFT' : instruction.turn === 'RIGHT' ? 'pilot.instruction.HEADING_RIGHT' : 'pilot.instruction.HEADING',
        { heading: displayHeading(instruction.headingDeg, variationDeg) },
      );
    case 'TURN_BY':
      return t(`pilot.instruction.TURN_BY_${instruction.turn}`, { degrees: instruction.degrees });
    case 'LEVEL_CHANGE':
      return t('pilot.instruction.LEVEL_CHANGE', { level: levelText(instruction.altitudeFt, instruction.reference) });
    case 'SPEED_RESTRICTION':
      return instruction.iasKt === null ? t('pilot.instruction.SPEED_RESUME') : t('pilot.instruction.SPEED_RESTRICTION', { ias: instruction.iasKt });
    case 'DIRECT':
      return t('pilot.instruction.DIRECT', { fix: instruction.fix });
    case 'RESUME_OWN_NAVIGATION':
      return t('pilot.instruction.RESUME_OWN_NAVIGATION');
    case 'HOLD': {
      const side = instruction.turn ?? 'RIGHT';
      if (instruction.inboundDeg !== null) {
        return t(`pilot.instruction.HOLD_INBOUND_${side}`, { fix: instruction.fix, inbound: displayHeading(instruction.inboundDeg, variationDeg) });
      }
      return t(instruction.turn === null ? 'pilot.instruction.HOLD' : `pilot.instruction.HOLD_${instruction.turn}`, { fix: instruction.fix });
    }
    case 'SQUAWK':
      return t('pilot.instruction.SQUAWK', { code: instruction.code });
    case 'IDENT':
      return t('pilot.instruction.IDENT');
    case 'CONTACT':
      return t('pilot.instruction.CONTACT', { frequency: (instruction.frequencyKhz / 1000).toFixed(3) });
  }
}

export function PilotPanel({ aircraft, variationDeg, onAnswer, onSquawk }: PilotPanelProps) {
  const { t } = useTranslation();
  // Lo ya contestado espera a que el evento rija (un segundo): no se contesta dos veces.
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [code, setCode] = useState('');

  // Primero lo que espera respuesta, en el orden en que llegó.
  const waiting = aircraft.filter((a) => a.awaiting.length > 0).sort((a, b) => (a.awaiting[0]?.receivedStep ?? 0) - (b.awaiting[0]?.receivedStep ?? 0));
  const rest = aircraft.filter((a) => a.awaiting.length === 0).sort((a, b) => a.callsign.localeCompare(b.callsign));

  const answer = (aircraftId: string, instructionId: string, accept: boolean) => {
    setAnswered((s) => new Set(s).add(instructionId));
    onAnswer(aircraftId, instructionId, accept);
  };

  const submitSquawk = (event: FormEvent, aircraftId: string) => {
    event.preventDefault();
    if (!SQUAWK.test(code)) return;
    onSquawk(aircraftId, code);
    setEditing(null);
  };

  const row = (ac: PilotAircraft) => (
    <li key={ac.id} className={ac.awaiting.length > 0 ? styles.waiting : styles.aircraft}>
      <div className={styles.line}>
        <button
          type="button"
          className={styles.callsign}
          aria-expanded={editing === ac.id}
          title={t('pilot.squawkHint')}
          onClick={() => {
            setEditing((e) => (e === ac.id ? null : ac.id));
            setCode(ac.squawk);
          }}
        >
          {ac.callsign}
        </button>
        <span className={styles.data}>{ac.icaoType}</span>
        <span className={styles.data} title={t('pilot.heading')}>
          {displayHeading(ac.headingDeg, variationDeg)}
        </span>
        <span className={styles.data} title={t('pilot.altitude')}>
          {ac.altitudeFt === ac.targetAltFt ? ac.altitudeFt : `${ac.altitudeFt}→${ac.targetAltFt}`}
        </span>
        <span className={styles.data} title={t('pilot.tas')}>
          {t('pilot.tasValue', { tas: ac.tasKt })}
        </span>
        <span className={styles.data} title={t('pilot.squawk')}>
          {ac.squawk}
        </span>
      </div>
      {ac.awaiting.map((a) => {
        const sent = answered.has(a.instructionId);
        return (
          <div key={a.instructionId} className={styles.instruction}>
            <span>
              {instructionText(t, a.instruction, variationDeg)}
              {a.holdLevelOutside !== null ? (
                <span className={styles.alert} role="note">
                  {t('pilot.holdLevelOutside', { limits: holdLimitsText(t, a.holdLevelOutside, a.holdLevelOutside.transitionAltitudeFt) })}
                </span>
              ) : null}
            </span>
            <span className={styles.actions}>
              <button type="button" className={styles.accept} disabled={sent} onClick={() => answer(ac.id, a.instructionId, true)}>
                {t('pilot.accept')}
              </button>
              <button type="button" className={styles.refuse} disabled={sent} onClick={() => answer(ac.id, a.instructionId, false)}>
                {t('pilot.refuse')}
              </button>
            </span>
          </div>
        );
      })}
      {editing === ac.id ? (
        <form className={styles.squawkForm} onSubmit={(e) => submitSquawk(e, ac.id)}>
          <label>
            <span>{t('pilot.newSquawk')}</span>
            <input
              value={code}
              inputMode="numeric"
              maxLength={4}
              autoFocus
              aria-invalid={code !== '' && !SQUAWK.test(code)}
              onChange={(e) => setCode(e.target.value.trim())}
            />
          </label>
          <button type="submit" className={styles.accept} disabled={!SQUAWK.test(code) || code === ac.squawk}>
            {t('pilot.setSquawk')}
          </button>
        </form>
      ) : null}
    </li>
  );

  return (
    <section className={styles.panel} aria-labelledby="pilot-title">
      <h3 id="pilot-title" className={styles.title}>
        {t('pilot.title')}
      </h3>
      {aircraft.length === 0 ? <p className={styles.muted}>{t('pilot.empty')}</p> : null}
      {waiting.length > 0 ? (
        <p className={styles.count} aria-live="polite">
          {t('pilot.waiting', { count: waiting.length })}
        </p>
      ) : null}
      <ul className={styles.list}>
        {waiting.map(row)}
        {rest.map(row)}
      </ul>
    </section>
  );
}
