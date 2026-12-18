/**
 * Panel de alertas de las redes de seguridad (N-13 punto 3): lo que el STCA y la alerta de nivel
 * tienen encendido, y lo que se resolvió hace poco.
 *
 * Es la lista; la marca en la pantalla la pone el scope. Cada alerta dice con qué mínima se midió,
 * y al pie el panel declara con qué está vigilando el ejercicio: mientras la mínima sea la
 * provisional de OACI, el controlador tiene que saberlo.
 */

import { useTranslation } from 'react-i18next';

import type { SafetyAlert, StcaAlert } from '@atcsims-radar/rdp';
import type { ScopeFrame } from '@atcsims-radar/scope';

import { callsignOfTrack } from '../comms/controller.js';
import styles from './AlertPanel.module.css';

export interface AlertPanelProps {
  readonly frame: ScopeFrame | null;
  readonly selected: number | null;
  readonly onSelect: (trackId: number) => void;
  readonly soundOn: boolean;
  readonly onSound: (on: boolean) => void;
}

/** Indicativo de la pista; sin plan ni modo S, su número. */
function nameOf(frame: ScopeFrame | null, trackId: number): string {
  return callsignOfTrack(frame, trackId) ?? `T${trackId}`;
}

/** Las alertas vivas primero, y dentro de ellas las que ya están ocurriendo. */
function order(one: SafetyAlert, other: SafetyAlert): number {
  const rank = (alert: SafetyAlert) => (alert.state === 'ACTIVE' ? 0 : alert.state === 'PREDICTED' ? 1 : 2);
  return rank(one) - rank(other) || other.sinceStep - one.sinceStep || one.id.localeCompare(other.id);
}

function Stca({ alert, frame, selected, onSelect }: { alert: StcaAlert } & Omit<AlertPanelProps, 'soundOn' | 'onSound'>) {
  const { t } = useTranslation();
  const [one, other] = alert.trackIds;
  const vertical = alert.verticalFt === null ? t('alerts.verticalUnknown') : t('alerts.vertical', { ft: Math.round(alert.verticalFt) });
  return (
    <>
      <p className={styles.title}>
        {[one, other].map((id, i) => (
          <span key={id}>
            {i > 0 ? <span className={styles.join}>·</span> : null}
            <button
              type="button"
              className={id === selected ? styles.trackSelected : styles.track}
              onClick={() => onSelect(id)}
              aria-pressed={id === selected}
            >
              {nameOf(frame, id)}
            </button>
          </span>
        ))}
      </p>
      <p className={styles.detail}>
        {alert.state === 'ACTIVE'
          ? t('alerts.stca.now', { nm: alert.minSepNm.toFixed(1), vertical })
          : alert.state === 'PREDICTED'
            ? t('alerts.stca.inS', { seconds: Math.round(alert.inS), nm: alert.minSepNm.toFixed(1), vertical })
            : t('alerts.stca.resolved')}
      </p>
    </>
  );
}

export function AlertPanel({ frame, selected, onSelect, soundOn, onSound }: AlertPanelProps) {
  const { t } = useTranslation();
  const alerts = [...(frame?.alerts ?? [])].sort(order);
  const safety = frame?.safety ?? null;
  const stca = safety?.stca ?? null;

  return (
    <section className={styles.panel} aria-labelledby="panel-alerts">
      <div className={styles.header}>
        <h3 id="panel-alerts" className={styles.sectionTitle}>
          {t('alerts.title')}
        </h3>
        <label className={styles.sound}>
          <input type="checkbox" checked={soundOn} onChange={(e) => onSound(e.target.checked)} />
          <span>{t('alerts.sound')}</span>
        </label>
      </div>

      {alerts.length === 0 ? (
        <p className={styles.muted}>{stca?.enabled === false && safety?.level.enabled === false ? t('alerts.off') : t('alerts.none')}</p>
      ) : (
        <ul className={styles.list}>
          {alerts.map((alert) => (
            <li key={alert.id} className={alert.state === 'RESOLVED' ? styles.resolved : styles.live}>
              <p className={styles.kind}>
                {t(`alerts.kinds.${alert.kind}`)}
                <span className={styles.state}>{t(`alerts.states.${alert.state}`)}</span>
              </p>
              {alert.kind === 'STCA' ? (
                <Stca alert={alert} frame={frame} selected={selected} onSelect={onSelect} />
              ) : (
                <>
                  <p className={styles.title}>
                    <button
                      type="button"
                      className={alert.trackId === selected ? styles.trackSelected : styles.track}
                      onClick={() => onSelect(alert.trackId)}
                      aria-pressed={alert.trackId === selected}
                    >
                      {nameOf(frame, alert.trackId)}
                    </button>
                  </p>
                  <p className={styles.detail}>
                    {t(`alerts.level.${alert.discrepancy}`)}{' '}
                    {t(alert.diffFt >= 0 ? 'alerts.level.above' : 'alerts.level.below', { ft: Math.abs(Math.round(alert.diffFt)) })}
                  </p>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {stca === null ? null : (
        <p className={styles.footnote}>
          {stca.enabled
            ? t('alerts.measuredWith', { nm: stca.horizontalNm, ft: stca.verticalFt, lookahead: stca.lookaheadS })
            : t('alerts.stcaOff')}
          {stca.enabled && stca.source === 'PROVISIONAL_RADAR' ? ` ${t('alerts.provisional')}` : ''}
          {stca.enabled && stca.approachGap !== null ? ` ${t(`alerts.approachGap.${stca.approachGap}`)}` : ''}
        </p>
      )}
    </section>
  );
}
