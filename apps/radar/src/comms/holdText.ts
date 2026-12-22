/**
 * Los niveles publicados de una espera, como los lee el controlador (N-21): hasta la altitud de
 * transición en pies, por encima en nivel de vuelo. Sin altitud de transición en la base, todo en
 * pies. Lo usan el registro de comunicaciones y el panel del pseudopiloto.
 */

import type { TFunction } from 'i18next';

export interface HoldLimits {
  readonly lowerFt: number | null;
  readonly upperFt: number | null;
}

export function holdLimitsText(t: TFunction, limits: HoldLimits, transitionAltitudeFt: number | null): string {
  const level = (ft: number) =>
    transitionAltitudeFt !== null && ft > transitionAltitudeFt ? `FL${String(Math.round(ft / 100)).padStart(3, '0')}` : `${ft} ft`;
  if (limits.lowerFt !== null && limits.upperFt !== null) return t('comms.holdLimits.both', { lower: level(limits.lowerFt), upper: level(limits.upperFt) });
  if (limits.lowerFt !== null) return t('comms.holdLimits.from', { lower: level(limits.lowerFt) });
  return t('comms.holdLimits.to', { upper: level(limits.upperFt ?? 0) });
}
