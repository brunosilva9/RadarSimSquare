/**
 * Ajustes de la presentación y la leyenda de símbolos. Son estado de la interfaz: no cambian lo que
 * calcula el motor.
 *
 * Dos clases de ajuste. Qué se dibuja: capas, historia, vector y etiqueta. Y cómo se ve (N-18):
 * tema oscuro o claro, iluminación del mapa de video, contraste de blancos y etiquetas, ancho de los
 * trazos y tamaño del texto, para que el ATC deje la pantalla legible en la sala que le toque —en un
 * proyector con luz, el tema oscuro no se lee—. Lo elegido se guarda por tema; «Valores de fábrica»
 * devuelve el tema activo a los suyos y no toca el otro.
 */

import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import {
  HISTORY_CHOICES,
  MAP_LAYERS,
  PRESENTATION_RANGES,
  SCOPE_THEMES,
  VECTOR_CHOICES,
  type PresentationSetting,
  type ScopeOptions,
  type ScopePresentation,
  type ScopeTheme,
  type TargetSymbol,
} from '@atcsims-radar/scope';

import styles from './ScopeSettings.module.css';

export interface ScopeSettingsProps {
  readonly theme: ScopeTheme;
  readonly options: ScopeOptions;
  readonly presentation: ScopePresentation;
  readonly onTheme: (theme: ScopeTheme) => void;
  readonly onOptions: (options: ScopeOptions) => void;
  readonly onPresentation: (presentation: ScopePresentation) => void;
  readonly onReset: () => void;
}

/** Cómo se lee el valor de cada ajuste: los dos de color en por ciento, el trazo en veces, el texto en píxeles. */
const SETTING_FORMAT: Readonly<Record<PresentationSetting, 'percent' | 'times' | 'pixels'>> = {
  mapBrightness: 'percent',
  contrast: 'percent',
  strokeWidth: 'times',
  labelFontPx: 'pixels',
};

const SETTINGS: readonly PresentationSetting[] = ['mapBrightness', 'contrast', 'strokeWidth', 'labelFontPx'];

export function ScopeSettings({ theme, options, presentation, onTheme, onOptions, onPresentation, onReset }: ScopeSettingsProps) {
  const { t } = useTranslation();
  const historyId = useId();
  const vectorId = useId();
  const sliderId = useId();

  const valueText = (setting: PresentationSetting): string => {
    const value = presentation[setting];
    switch (SETTING_FORMAT[setting]) {
      case 'percent':
        return t('display.percent', { value: Math.round(value * 100) });
      case 'times':
        return t('display.times', { value });
      case 'pixels':
        return t('display.pixels', { value });
    }
  };

  return (
    <section aria-labelledby="settings-title" className={styles.settings}>
      <h3 id="settings-title" className={styles.title}>
        {t('display.title')}
      </h3>

      <fieldset className={styles.group}>
        <legend>{t('display.theme')}</legend>
        {SCOPE_THEMES.map((option) => (
          <label key={option} className={styles.check}>
            <input type="radio" name="scope-theme" value={option} checked={theme === option} onChange={() => onTheme(option)} />
            {t(`display.themes.${option}`)}
          </label>
        ))}
      </fieldset>

      {SETTINGS.map((setting) => {
        const range = PRESENTATION_RANGES[setting];
        const id = `${sliderId}-${setting}`;
        return (
          <div key={setting} className={styles.row}>
            <label htmlFor={id}>{t(`display.${setting}`)}</label>
            <input
              id={id}
              className={styles.slider}
              type="range"
              min={range.min}
              max={range.max}
              step={range.step}
              value={presentation[setting]}
              aria-describedby={`${id}-value`}
              onChange={(e) => onPresentation({ ...presentation, [setting]: Number(e.target.value) })}
            />
            <span id={`${id}-value`} className={styles.value}>
              {valueText(setting)}
            </span>
          </div>
        );
      })}

      <fieldset className={styles.group}>
        <legend>{t('display.layers')}</legend>
        {MAP_LAYERS.map((layer) => (
          <label key={layer} className={styles.check}>
            <input
              type="checkbox"
              checked={options.layers[layer]}
              onChange={(e) => onOptions({ ...options, layers: { ...options.layers, [layer]: e.target.checked } })}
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
          onChange={(e) => onOptions({ ...options, historyLength: Number(e.target.value) })}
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
          onChange={(e) => onOptions({ ...options, vectorMinutes: Number(e.target.value) })}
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
            onChange={(e) => onOptions({ ...options, label: { ...options.label, code: e.target.checked ? 'ALWAYS' : 'WHEN_NEEDED' } })}
          />
          {t('display.codeAlways')}
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={options.label.aircraftType}
            onChange={(e) => onOptions({ ...options, label: { ...options.label, aircraftType: e.target.checked } })}
          />
          {t('display.aircraftType')}
        </label>
      </fieldset>

      <button type="button" className={styles.reset} onClick={onReset}>
        {t('display.reset')}
      </button>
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
      <p>{t('legend.alert')}</p>
      <p>{t('legend.mouse')}</p>
      <p className={styles.provisional}>{t('legend.provisional')}</p>
    </details>
  );
}
