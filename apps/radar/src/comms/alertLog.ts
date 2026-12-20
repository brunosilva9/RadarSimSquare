/**
 * Las alertas de las redes de seguridad, escritas en el registro de comunicaciones (N-13 punto 6).
 *
 * El registro es lo que queda de la sesión: si una alerta solo vive en su panel, a los 60 s de
 * resolverse nadie puede decir a qué hora saltó ni a quién. Entra como línea del sistema, igual que
 * «no puede cumplir» y «no contesta»: no es una transmisión de radio y no se dice por voz.
 *
 * Funciones puras sobre el cuadro de la pantalla: el estado real del simulador no entra aquí, y los
 * indicativos salen del plan correlacionado, como todo lo que ve el controlador.
 */

import type { AlertState, SafetyAlert } from '@atcsims-radar/rdp';
import type { ScopeFrame } from '@atcsims-radar/scope';
import type { TFunction } from 'i18next';

import { trackName } from './controller.js';

/** Un cambio de estado que todavía no está escrito en el registro. */
export interface AlertChange {
  readonly alert: SafetyAlert;
  readonly state: AlertState;
}

/**
 * Qué cambió desde la última vez. Una alerta se anota al aparecer, al pasar de prevista a activa
 * —ahí es donde se pierde la separación de verdad— y al resolverse; mientras no cambia de estado,
 * no vuelve a escribirse. `known` se actualiza en el mismo paso.
 */
export function alertChanges(known: Map<string, AlertState>, alerts: readonly SafetyAlert[]): AlertChange[] {
  const changes: AlertChange[] = [];
  const seen = new Set<string>();
  for (const alert of alerts) {
    seen.add(alert.id);
    if (known.get(alert.id) === alert.state) continue;
    known.set(alert.id, alert.state);
    changes.push({ alert, state: alert.state });
  }
  // Una alerta que desaparece sin pasar por resuelta (la pista se perdió) se olvida: si la misma
  // pareja vuelve a alertar, es una alerta nueva y se anota otra vez.
  for (const id of [...known.keys()]) if (!seen.has(id)) known.delete(id);
  return changes;
}

/**
 * La línea que se escribe. También se anota la resolución: cerrar el aviso es parte de lo que se
 * revisa después, y sin ella el registro deja la alerta abierta para siempre.
 */
export function alertLogText(change: AlertChange, frame: ScopeFrame | null, t: TFunction): string {
  const { alert, state } = change;
  if (alert.kind === 'STCA') {
    const pair = alert.trackIds.map((id) => trackName(frame, id)).join(' / ');
    if (state === 'RESOLVED') return t('alerts.log.stcaResolved', { pair });
    if (state === 'ACTIVE') return t('alerts.log.stcaActive', { pair, nm: alert.minSepNm.toFixed(1) });
    return t('alerts.log.stcaPredicted', { pair, seconds: Math.round(alert.inS), nm: alert.minSepNm.toFixed(1) });
  }
  const callsign = trackName(frame, alert.trackId);
  if (state === 'RESOLVED') return t('alerts.log.levelResolved', { callsign });
  return t(`alerts.log.level.${alert.discrepancy}`, { callsign, ft: Math.abs(Math.round(alert.diffFt)) });
}
