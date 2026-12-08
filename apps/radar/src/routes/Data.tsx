/**
 * `#/datos`: lo que el radar leyó de la base y lo que le falta, en el orden de REQUISITOS.md §21.
 *
 * Es la pantalla con que el ATC sabe qué cargar en ATCsimS. Cada faltante dice el nombre del
 * registro, porque «faltan 54 coordenadas» no le sirve a quien tiene que buscarlas en la AIP.
 */

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import type { Configuration } from '@brunosilva9/atcsims-core';

import { ATCSIMS_ADMIN_URL } from '../lib/links.js';
import {
  findGaps,
  isBlocking,
  missingCount,
  type Gap,
  type GapKey,
  type GapReason,
  type GapRecord,
  type ProcedureFixSummary,
} from '../navdata/gaps.js';
import type { LoadedCollection, NavBase } from '../navdata/types.js';
import { useNavdataStore } from '../state/navdata.js';
import styles from './Data.module.css';
import shared from './shared.module.css';

/**
 * El motivo que se sobreentiende en cada brecha. Solo se escribe junto al registro cuando es otro
 * (un punto DME o un fix sin tipo entre los fixes sin coordenadas, por ejemplo).
 */
const USUAL_REASON: Record<GapKey, GapReason | null> = {
  antennas: 'noPosition',
  aerodrome: 'noPosition',
  fixes: 'noPosition',
  impossibleCoordinates: null,
  thresholds: 'noThreshold',
  magneticVariation: 'noVariation',
  tmaPolygon: 'noTmaPolygon',
  telephony: 'noTelephony',
};

interface FixGroup {
  readonly key: string;
  readonly configurations: readonly Configuration[] | null;
  readonly records: readonly GapRecord[];
}

/** Primero los fixes que usan los procedimientos, que son los que hacen falta antes. */
function groupFixes(records: readonly GapRecord[]): FixGroup[] {
  const groups = new Map<string, { configurations: readonly Configuration[] | null; records: GapRecord[] }>();
  for (const record of records) {
    const key = record.configurations?.join('+') ?? '';
    const group = groups.get(key) ?? { configurations: record.configurations ?? null, records: [] };
    group.records.push(record);
    groups.set(key, group);
  }
  return [...groups]
    .map(([key, group]) => ({ key, ...group }))
    .sort((a, b) => (a.key === '' ? 1 : b.key === '' ? -1 : a.key.localeCompare(b.key)));
}

export function Data() {
  const base = useNavdataStore((s) => s.base);
  const loaded = useNavdataStore((s) => s.loaded);
  return <DataView base={base} loaded={loaded} />;
}

interface DataViewProps {
  readonly base: NavBase | null;
  readonly loaded: readonly LoadedCollection[];
}

/** La vista sin el store, para poder probarla con una base de prueba. */
export function DataView({ base, loaded }: DataViewProps) {
  const { t, i18n } = useTranslation();
  const report = useMemo(() => (base ? findGaps(base) : null), [base]);
  const language = i18n.resolvedLanguage ?? 'es';
  const numbers = useMemo(() => new Intl.NumberFormat(language, { maximumFractionDigits: 4 }), [language]);
  const lists = useMemo(() => new Intl.ListFormat(language, { type: 'conjunction' }), [language]);

  function reasonText(record: GapRecord): string {
    const lat = record.coordinates ? numbers.format(record.coordinates.lat) : '';
    const lon = record.coordinates ? numbers.format(record.coordinates.lon) : '';
    return t(`data.reasons.${record.reason}`, { lat, lon });
  }

  function renderRecords(gap: Gap, records: readonly GapRecord[]) {
    return (
      <ul className={styles.records}>
        {records.map((record) => (
          <li
            key={`${record.kind ?? ''}${record.id}`}
            className={styles.record}
            data-informational={isBlocking(record) ? undefined : 'true'}
          >
            <span className={styles.recordId}>
              {record.kind ? `${t(`data.kinds.${record.kind}`)} ` : ''}
              {record.id}
            </span>
            {record.reason !== USUAL_REASON[gap.key] ? (
              <span className={styles.recordReason}>{reasonText(record)}</span>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }

  function renderProcedureFixes(summaries: readonly ProcedureFixSummary[]) {
    return summaries.map((s) => (
      <p key={s.configuration} className={styles.meta}>
        {t('data.procedureFixes', { configuration: s.configuration, missing: s.withoutCoordinates, total: s.total })}
      </p>
    ));
  }

  function renderGap(gap: Gap) {
    const missing = missingCount(gap);
    return (
      <li key={gap.key} className={styles.gap} data-state={missing > 0 ? 'missing' : 'complete'}>
        <div className={styles.gapHead}>
          <span className={styles.priority}>{gap.priority}</span>
          <h4 className={styles.gapTitle}>{t(`data.gaps.${gap.key}.title`)}</h4>
          <span className={missing > 0 ? styles.badgeMissing : styles.badgeComplete}>
            {missing > 0 ? t('data.missing', { count: missing }) : t('data.complete')}
          </span>
        </div>
        <p className={styles.meta}>
          {t('data.checked', { count: gap.checked })} · {t('data.atcsimsItem', { item: gap.atcsimsItem })}
        </p>
        {missing > 0 ? (
          <p className={styles.without}>{t('data.without', { what: t(`data.gaps.${gap.key}.without`) })}</p>
        ) : null}
        {gap.key === 'fixes' && report ? renderProcedureFixes(report.procedureFixes) : null}
        {gap.key === 'fixes' && report && report.unconfiguredProcedures.length > 0 ? (
          <p className={styles.meta}>
            {t('data.unconfiguredProcedures', { procedures: lists.format(report.unconfiguredProcedures) })}
          </p>
        ) : null}
        {gap.records.length > 0 && gap.key === 'fixes'
          ? groupFixes(gap.records).map((group) => (
              <div key={group.key} className={styles.group}>
                <p className={styles.groupLabel}>
                  {group.configurations
                    ? t('data.groupInProcedures', { configurations: lists.format(group.configurations) })
                    : t('data.groupOther')}
                </p>
                {renderRecords(gap, group.records)}
              </div>
            ))
          : null}
        {gap.records.length > 0 && gap.key !== 'fixes' ? renderRecords(gap, gap.records) : null}
      </li>
    );
  }

  return (
    <div className={shared.page}>
      <div className={shared.pageHead}>
        <div>
          <p className={shared.eyebrow}>{t('data.eyebrow')}</p>
          <h2 className={shared.pageTitle}>{t('data.title')}</h2>
          <p className={shared.lead}>{t('data.lead')}</p>
        </div>
        <a href={ATCSIMS_ADMIN_URL} target="_blank" rel="noreferrer">
          {t('data.openAdmin')}
        </a>
      </div>

      {report ? (
        <section className={shared.section} aria-labelledby="data-gaps">
          <h3 id="data-gaps" className={shared.sectionTitle}>
            {t('data.gapsTitle')}
          </h3>
          <p className={shared.note}>{t('data.gapsNote')}</p>
          <ol className={styles.gaps}>{report.gaps.map(renderGap)}</ol>
        </section>
      ) : null}

      <section className={shared.section} aria-labelledby="data-loaded">
        <h3 id="data-loaded" className={shared.sectionTitle}>
          {t('data.loadedTitle')}
        </h3>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t('data.collection')}</th>
                <th scope="col" className={styles.count}>
                  {t('data.records')}
                </th>
              </tr>
            </thead>
            <tbody>
              {loaded.map((row) => (
                <tr key={row.collection}>
                  <td>
                    <code>{row.collection}</code>
                  </td>
                  <td className={styles.count}>
                    {row.count === null ? <span className={styles.notYet}>{t('data.notYet')}</span> : row.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
