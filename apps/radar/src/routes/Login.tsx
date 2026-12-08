/**
 * Puerta de entrada: sin sesión no se ve ninguna otra pantalla. Las cuentas son las de ATCsimS y
 * no hay registro propio: las crea el instructor en la Consola Firebase.
 */

import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LanguageToggle } from '../components/LanguageToggle.js';
import { TrainingNotice } from '../components/TrainingNotice.js';
import { useAuthStore } from '../state/auth.js';
import styles from './Login.module.css';

type ResetState = 'idle' | 'sent' | 'needsEmail';

export function Login() {
  const { t } = useTranslation();
  const { signIn, resetPassword, error, clearError } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState<ResetState>('idle');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setReset('idle');
    try {
      await signIn(email, password);
    } catch {
      // El error queda en el store.
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    clearError();
    if (!email) {
      setReset('needsEmail');
      return;
    }
    setBusy(true);
    try {
      await resetPassword(email);
      setReset('sent');
    } catch {
      setReset('idle');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.screen}>
      <TrainingNotice />
      <main className={styles.center}>
        <form className={styles.card} onSubmit={handleSubmit}>
          <div className={styles.cardTop}>
            <LanguageToggle />
          </div>
          <img className={styles.logo} src="./logo.png" alt={t('app.logoAlt')} width={64} height={48} />
          <h1 className={styles.title}>{t('app.name')}</h1>
          <p className={styles.subtitle}>{t('app.tagline')}</p>

          <label className={styles.field}>
            <span>{t('login.email')}</span>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className={styles.field}>
            <span>{t('login.password')}</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          {error ? (
            <p className={styles.error} role="alert">
              {t(`authErrors.${error}`)}
            </p>
          ) : null}
          {reset === 'sent' ? <p className={styles.info}>{t('login.resetSent')}</p> : null}
          {reset === 'needsEmail' ? <p className={styles.info}>{t('login.resetNeedsEmail')}</p> : null}

          <button type="submit" className={styles.submit} disabled={busy}>
            {busy ? t('login.submitting') : t('login.submit')}
          </button>

          <button type="button" className={styles.link} onClick={() => void handleReset()} disabled={busy}>
            {t('login.forgot')}
          </button>

          <p className={styles.hint}>{t('login.hint')}</p>
        </form>
      </main>
    </div>
  );
}
