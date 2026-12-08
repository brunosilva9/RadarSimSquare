/**
 * Pantalla para quien levanta el proyecto sin `apps/radar/.env.local`. Se muestra antes de cargar
 * Firebase, que sin configuración falla con un error que no dice qué hacer.
 */

import { useTranslation } from 'react-i18next';

import { TrainingNotice } from './TrainingNotice.js';
import styles from './ConfigMissing.module.css';

export function ConfigMissing({ keys }: { readonly keys: readonly string[] }) {
  const { t } = useTranslation();
  return (
    <>
      <TrainingNotice />
      <main className={styles.screen}>
        <h1 className={styles.title}>{t('config.missingTitle')}</h1>
        <p className={styles.body}>{t('config.missingBody')}</p>
        <ul className={styles.keys}>
          {keys.map((key) => (
            <li key={key}>
              <code>{key}</code>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
