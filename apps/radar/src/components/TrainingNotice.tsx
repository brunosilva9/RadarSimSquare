/**
 * Advertencia de finalidad formativa (REQUISITOS.md RNF-15). Va arriba de todas las pantallas,
 * login incluido, y no se puede cerrar: un simulador que parece una posición real tiene que decir
 * siempre que no lo es.
 */

import { useTranslation } from 'react-i18next';

import styles from './TrainingNotice.module.css';

export function TrainingNotice() {
  const { t } = useTranslation();
  return (
    <p className={styles.notice} role="note">
      {t('notice.training')}
    </p>
  );
}
