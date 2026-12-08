import { useTranslation } from 'react-i18next';

import { LANGUAGES } from '../i18n/index.js';
import styles from './LanguageToggle.module.css';

/** Cambia el idioma de la interfaz; la elección queda guardada en `radar.language`. */
export function LanguageToggle() {
  const { t, i18n } = useTranslation();
  return (
    <div className={styles.toggle} role="group" aria-label={t('language.label')}>
      {LANGUAGES.map((language) => (
        <button
          key={language}
          type="button"
          lang={language}
          title={t(`language.${language}`)}
          aria-pressed={i18n.resolvedLanguage === language}
          className={styles.option}
          onClick={() => void i18n.changeLanguage(language)}
        >
          {language.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
