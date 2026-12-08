/**
 * Lo que muestra un puesto de la multipuesto mientras no puede mostrar el scope (N-09): entrando,
 * sin el código de la sesión, con otra versión del motor, sin permiso o sin conexión. Cada mensaje
 * dice qué pasó y qué hacer.
 */

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { StationStatus } from '../multi/useStation.js';
import styles from './RadarPosition.module.css';

export function StationMessage({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.problem} role={alert ? 'alert' : 'status'}>
      {children}
      <Link to="/">{t('multi.backHome')}</Link>
    </div>
  );
}

/** Mientras el puesto no corre (`status.kind !== 'RUNNING'`), en lugar de la posición. */
export function StationGate({ status }: { status: StationStatus }) {
  const { t } = useTranslation();
  switch (status.kind) {
    case 'RUNNING':
      return null;
    case 'JOINING':
      return (
        <StationMessage>
          <p>{t('multi.joining')}</p>
        </StationMessage>
      );
    case 'REJECTED':
      return (
        <StationMessage alert>
          <p>{t('multi.rejected', { session: status.session, station: status.station })}</p>
        </StationMessage>
      );
    case 'FAILED':
      return (
        <StationMessage alert>
          <p>{t(`multi.problems.${status.problem}`)}</p>
        </StationMessage>
      );
    case 'ENGINE_STOPPED':
      return (
        <StationMessage alert>
          <p>{t('multi.engineStopped')}</p>
          <p className={styles.detail}>{status.detail}</p>
        </StationMessage>
      );
  }
}
