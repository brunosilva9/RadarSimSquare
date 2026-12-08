import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { findGaps, missingCount } from '../navdata/gaps.js';
import { useNavdataStore } from '../state/navdata.js';
import shared from './shared.module.css';

export function Home() {
  const { t } = useTranslation();
  const base = useNavdataStore((s) => s.base);
  const report = useMemo(() => (base ? findGaps(base) : null), [base]);

  const complete = report ? report.gaps.filter((g) => missingCount(g) === 0).length : 0;
  const antennas = report?.gaps.find((g) => g.key === 'antennas');
  const noTargets = antennas !== undefined && missingCount(antennas) > 0;

  return (
    <div className={shared.page}>
      <div className={shared.pageHead}>
        <div>
          <p className={shared.eyebrow}>{t('home.eyebrow')}</p>
          <h2 className={shared.pageTitle}>{t('home.title')}</h2>
          <p className={shared.lead}>{t('home.lead')}</p>
        </div>
      </div>

      {report ? (
        <section className={shared.section} aria-labelledby="home-data">
          <h3 id="home-data" className={shared.sectionTitle}>
            {t('home.dataTitle')}
          </h3>
          <p className={shared.note}>{t('home.dataSummary', { complete, count: report.gaps.length })}</p>
          {noTargets ? <p className={shared.notice}>{t('home.noTargets')}</p> : null}
          <p className={shared.note}>
            <Link to="/datos">{t('home.dataLink')}</Link>
          </p>
        </section>
      ) : null}

      <section className={shared.section} aria-labelledby="home-positions">
        <h3 id="home-positions" className={shared.sectionTitle}>
          {t('home.positionsTitle')}
        </h3>
        <p className={shared.note}>{t('home.positionsNote')}</p>
      </section>
    </div>
  );
}
