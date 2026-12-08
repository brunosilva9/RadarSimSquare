/**
 * Panel de pistas y planes (N-06 punto 4): la pista elegida con sus datos de sensor y de plan,
 * la lista de planes y las pistas sin plan.
 *
 * Lo que viene del sensor y lo que viene del FDP van en grupos separados, como en la etiqueta.
 */

import { useTranslation } from 'react-i18next';

import { formatGroundSpeed, formatLevel, type ScopeFrame, type ScopePlan, type ScopeTrack } from '@atcsims-radar/scope';

import styles from './TrackPanel.module.css';

export interface TrackPanelProps {
  readonly frame: ScopeFrame | null;
  readonly selected: number | null;
  readonly onSelect: (trackId: number | null) => void;
}

function clearedText(plan: ScopePlan): string | null {
  if (plan.clearedLevelFt === null) return null;
  return plan.clearedReference === 'ALT' ? `A${formatLevel(plan.clearedLevelFt)}` : `FL${formatLevel(plan.clearedLevelFt)}`;
}

function Field({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className={warn ? styles.warnValue : undefined}>{value}</dd>
    </>
  );
}

function SelectedTrack({ track, plan }: { track: ScopeTrack; plan: ScopePlan | null }) {
  const { t } = useTranslation();
  const none = t('panel.none');
  const level = track.modeCFt === null ? none : `FL${formatLevel(track.modeCFt)}`;
  const trend = track.trend === null || track.trend === 'LEVEL' ? '' : ` · ${t(`panel.trend.${track.trend}`)}`;
  return (
    <div className={styles.detail}>
      <p className={styles.detailTitle}>
        <span className={styles.ident}>{plan?.callsign ?? track.flightId ?? (track.code === null ? `T${track.id}` : `A${track.code}`)}</span>
        <span className={styles.muted}>{t('panel.track', { id: track.id })}</span>
      </p>
      {track.levelDiscrepancy !== null ? <p className={styles.alert}>{t(`panel.levelDiscrepancy.${track.levelDiscrepancy}`)}</p> : null}
      {track.codeMismatch ? <p className={styles.alert}>{t('panel.codeMismatch')}</p> : null}
      {track.duplicateCode ? <p className={styles.alert}>{t('panel.duplicateCode')}</p> : null}

      <h4 className={styles.groupTitle}>{t('panel.sensorData')}</h4>
      <dl className={styles.fields}>
        <Field label={t('panel.fields.symbol')} value={t(`panel.symbols.${track.symbol}`)} />
        <Field label={t('panel.fields.code')} value={track.code ?? none} warn={track.codeMismatch} />
        <Field label={t('panel.fields.reportedLevel')} value={`${level}${trend}`} warn={track.levelDiscrepancy !== null} />
        <Field label={t('panel.fields.groundSpeed')} value={`${Math.round(track.groundSpeedKt)} kt (${formatGroundSpeed(track.groundSpeedKt)})`} />
        <Field label={t('panel.fields.flightId')} value={track.flightId ?? none} />
      </dl>

      <h4 className={styles.groupTitle}>{t('panel.fdpData')}</h4>
      {plan === null ? (
        <p className={styles.muted}>{t('panel.withoutPlan')}</p>
      ) : (
        <dl className={styles.fields}>
          <Field label={t('panel.fields.callsign')} value={plan.callsign} />
          <Field label={t('panel.fields.type')} value={plan.wake === null ? plan.icaoType : `${plan.icaoType}/${plan.wake}`} />
          <Field label={t('panel.fields.aerodromes')} value={`${plan.adep} → ${plan.ades}`} />
          <Field label={t('panel.fields.route')} value={plan.route.length > 0 ? plan.route.join(' ') : none} />
          <Field label={t('panel.fields.requested')} value={`FL${formatLevel(plan.requestedLevelFt)}`} />
          <Field label={t('panel.fields.cleared')} value={clearedText(plan) ?? none} warn={track.levelDiscrepancy !== null} />
          <Field label={t('panel.fields.clearedSpeed')} value={plan.clearedIasKt === null ? none : `${plan.clearedIasKt} kt IAS`} />
          <Field label={t('panel.fields.assignedCode')} value={plan.assignedCode} />
          <Field label={t('panel.fields.status')} value={t(`panel.status.${plan.status}`)} />
        </dl>
      )}
    </div>
  );
}

export function TrackPanel({ frame, selected, onSelect }: TrackPanelProps) {
  const { t } = useTranslation();
  const track = frame?.tracks.find((tr) => tr.id === selected) ?? null;
  const plans = frame?.plans ?? [];
  const plan = track?.planId == null ? null : (plans.find((p) => p.id === track.planId) ?? null);
  const withoutPlan = (frame?.tracksWithoutPlan ?? []).flatMap((id) => frame?.tracks.find((tr) => tr.id === id) ?? []);
  // Solo un plan pendiente o activo sin pista es un aviso; uno transferido o finalizado ya no la necesita.
  const missingTrack = new Set(frame?.plansWithoutTrack ?? []);

  return (
    <div className={styles.panel}>
      <section aria-labelledby="panel-selected">
        <h3 id="panel-selected" className={styles.sectionTitle}>
          {t('panel.selectedTitle')}
        </h3>
        {track === null ? <p className={styles.muted}>{t('panel.noneSelected')}</p> : <SelectedTrack track={track} plan={plan} />}
      </section>

      <section aria-labelledby="panel-plans">
        <h3 id="panel-plans" className={styles.sectionTitle}>
          {t('panel.plansTitle')}
        </h3>
        {plans.length === 0 ? (
          <p className={styles.muted}>{t('panel.plansEmpty')}</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{t('panel.columns.callsign')}</th>
                  <th scope="col">{t('panel.columns.code')}</th>
                  <th scope="col">{t('panel.columns.cleared')}</th>
                  <th scope="col">{t('panel.columns.ades')}</th>
                  <th scope="col">{t('panel.columns.track')}</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.id} className={p.trackId !== null && p.trackId === selected ? styles.rowSelected : undefined}>
                    <th scope="row">
                      {p.trackId === null ? (
                        <span title={t(`panel.status.${p.status}`)}>{p.callsign}</span>
                      ) : (
                        <button type="button" className={styles.rowButton} onClick={() => onSelect(p.trackId)}>
                          {p.callsign}
                        </button>
                      )}
                    </th>
                    <td>{p.assignedCode}</td>
                    <td>{clearedText(p) ?? t('panel.none')}</td>
                    <td>{p.ades}</td>
                    <td className={missingTrack.has(p.id) ? styles.warnValue : undefined}>
                      {p.trackId !== null ? `T${p.trackId}` : missingTrack.has(p.id) ? t('panel.noTrack') : t('panel.none')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="panel-without-plan">
        <h3 id="panel-without-plan" className={styles.sectionTitle}>
          {t('panel.tracksWithoutPlan')}
        </h3>
        {withoutPlan.length === 0 ? (
          <p className={styles.muted}>{t('panel.tracksWithoutPlanNone')}</p>
        ) : (
          <ul className={styles.chips}>
            {withoutPlan.map((tr) => (
              <li key={tr.id}>
                <button type="button" className={styles.chip} onClick={() => onSelect(tr.id)}>
                  T{tr.id} · {tr.code === null ? t('panel.primaryOnly') : `A${tr.code}`}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
