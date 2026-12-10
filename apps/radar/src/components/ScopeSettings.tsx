/**
 * Ajustes de la presentación (capas, historia, vector y etiqueta) y la leyenda de símbolos.
 * Son estado de la interfaz: no cambian lo que calcula el motor.
 */

import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { HISTORY_CHOICES, MAP_LAYERS, VECTOR_CHOICES, type ScopeOptions, type TargetSymbol } from '@atcsims-radar/scope';

import styles from './ScopeSettings.module.css';

export interface ScopeSettingsProps {
  readonly options: ScopeOptions;
  readonly onChange: (options: ScopeOptions) => void;
}

export function ScopeSettings({ options, onChange }: ScopeSettingsProps) {
  const { t } = useTranslation();
  const historyId = useId();
  const vectorId = useId();
  return (
    <section aria-labelledby="settings-title" className={styles.settings}>
      <h3 id="settings-title" className={styles.title}>
        {t('display.title')}
      </h3>
      <fieldset className={styles.group}>
        <legend>{t('display.layers')}</legend>
        {MAP_LAYERS.map((layer) => (
          <label key={layer} className={styles.check}>
            <input
              type="checkbox"
              checked={options.layers[layer]}
              onChange={(e) => onChange({ ...options, layers: { ...options.layers, [layer]: e.target.checked } })}
            />
            {t(`display.layer.${layer}`)}
          </label>
        ))}
      </fieldset>
      <div className={styles.row}>
        <label htmlFor={historyId}>{t('display.history')}</label>
        <select
          id={historyId}
          value={options.historyLength}
          onChange={(e) => onChange({ ...options, historyLength: Number(e.target.value) })}
        >
          {HISTORY_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? t('display.off') : t('display.historyValue', { count: n })}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.row}>
        <label htmlFor={vectorId}>{t('display.vector')}</label>
        <select
          id={vectorId}
          value={options.vectorMinutes}
          onChange={(e) => onChange({ ...options, vectorMinutes: Number(e.target.value) })}
        >
          {VECTOR_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n === 0 ? t('display.off') : t('display.vectorValue', { count: n })}
            </option>
          ))}
        </select>
      </div>
      <fieldset className={styles.group}>
        <legend>{t('display.label')}</legend>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={options.label.code === 'ALWAYS'}
            onChange={(e) => onChange({ ...options, label: { ...options.label, code: e.target.checked ? 'ALWAYS' : 'WHEN_NEEDED' } })}
          />
          {t('display.codeAlways')}
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={options.label.aircraftType}
            onChange={(e) => onChange({ ...options, label: { ...options.label, aircraftType: e.target.checked } })}
          />
          {t('display.aircraftType')}
        </label>
      </fieldset>
    </section>
  );
}

/** El mismo trazo que el scope, en SVG: la leyenda muestra la forma, no solo la nombra. */
function SymbolIcon({ symbol, ident = false }: { symbol: TargetSymbol; ident?: boolean }) {
  const s = 5;
  const c = 8;
  // Aspa del primario; en la combinada asoma por las esquinas del cuadrado, como en el scope.
  const r = symbol === 'COMBINED' ? s + 2 : s;
  return (
    <svg className={ident ? styles.iconIdent : styles.icon} viewBox="0 0 16 16" aria-hidden="true">
      {symbol === 'PSR' || symbol === 'COMBINED' ? (
        <path d={`M${c - r} ${c - r}L${c + r} ${c + r}M${c - r} ${c + r}L${c + r} ${c - r}`} />
      ) : null}
      {symbol === 'SSR' || symbol === 'COMBINED' ? <rect x={c - s} y={c - s} width={2 * s} height={2 * s} /> : null}
      {symbol === 'COASTING' ? <path d={`M${c} ${c - s - 1}L${c + s + 1} ${c}L${c} ${c + s + 1}L${c - s - 1} ${c}Z`} /> : null}
    </svg>
  );
}

export function ScopeLegend() {
  const { t } = useTranslation();
  const symbols: TargetSymbol[] = ['PSR', 'SSR', 'COMBINED', 'COASTING'];
  return (
    <details className={styles.legend}>
      <summary>{t('legend.title')}</summary>
      <ul className={styles.symbols}>
        {symbols.map((symbol) => (
          <li key={symbol}>
            <SymbolIcon symbol={symbol} />
            {t(`panel.symbols.${symbol}`)}
          </li>
        ))}
        <li>
          <SymbolIcon symbol="COMBINED" ident />
          {t('legend.ident')}
        </li>
      </ul>
      <p>{t('legend.labelLines')}</p>
      <p>{t('legend.sources')}</p>
      <p>{t('legend.warn')}</p>
      <p>{t('legend.mouse')}</p>
      <p className={styles.provisional}>{t('legend.provisional')}</p>
    </details>
  );
}
