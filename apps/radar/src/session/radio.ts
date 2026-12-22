/**
 * La radio del ejercicio, dentro del Web Worker (N-07): entrega cada transmisión del controlador
 * al piloto con ese indicativo y junta sus respuestas.
 *
 * Cada instrucción entra a la sesión como evento en el paso actual, y el piloto la colaciona con
 * la demora que le toca (`sim/pilot`). La colación se manda a la pantalla una sola vez, cuando el
 * piloto contestó todas las instrucciones de la transmisión, como en la radio.
 */

import { addEvent, type OwnEvent, type Session, type SessionEvent } from '@atcsims-radar/session';

import type { PilotAnswer, ReplyMessage, TransmitMessage } from './protocol.js';

interface PendingTransmission {
  readonly transmissionId: string;
  readonly instructionIds: readonly string[];
  readonly answers: (PilotAnswer | null)[];
}

export interface RadioState {
  pending: PendingTransmission[];
  /** Avisos del simulador ya revisados. */
  cursor: number;
  /** Secuencia de los eventos del controlador: ordena los de un mismo paso. */
  seq: number;
}

export const CONTROLLER = 'ctl';

export function createRadio(): RadioState {
  return { pending: [], cursor: 0, seq: 0 };
}

/**
 * Cómo sale cada instrucción. En el modo individual entra a la sesión en el paso actual; en la
 * multipuesto la programa el puesto, con margen, y la publica (N-09).
 */
export type Sender = (event: OwnEvent) => void;

export function localSender(session: Session, radio: RadioState): Sender {
  return (event) => addEvent(session, { ...event, step: session.state.sim.step, author: CONTROLLER, seq: radio.seq++ } as SessionEvent);
}

/** Entrega la transmisión. False si ninguna aeronave tiene ese indicativo. */
export function transmit(session: Session, radio: RadioState, message: TransmitMessage, send: Sender = localSender(session, radio)): boolean {
  const callsign = message.callsign.trim().toUpperCase();
  const aircraft = session.state.sim.aircraft.find((ac) => ac.callsign.toUpperCase() === callsign);
  if (aircraft === undefined || message.instructions.length === 0) return false;
  const instructionIds = message.instructions.map((instruction, i) => {
    const instructionId = `${message.transmissionId}/${i}`;
    send({ kind: 'INSTRUCTION', aircraftId: aircraft.id, instructionId, instruction });
    return instructionId;
  });
  radio.pending.push({ transmissionId: message.transmissionId, instructionIds, answers: instructionIds.map(() => null) });
  return true;
}

/** Revisa los avisos nuevos del simulador y devuelve las transmisiones ya contestadas. */
export function collectReplies(session: Session, radio: RadioState): ReplyMessage[] {
  const notices = session.notices.sim;
  // Un rehecho descarta avisos y los vuelve a producir: se revisa desde el comienzo.
  if (radio.cursor > notices.length) radio.cursor = 0;
  let lastStep = session.state.sim.step;
  for (; radio.cursor < notices.length; radio.cursor++) {
    const notice = notices[radio.cursor];
    if (notice === undefined || notice.instructionId === null) continue;
    if (notice.kind !== 'READBACK' && notice.kind !== 'UNABLE') continue;
    for (const transmission of radio.pending) {
      const index = transmission.instructionIds.indexOf(notice.instructionId);
      if (index < 0) continue;
      transmission.answers[index] =
        notice.hold === undefined
          ? { accepted: notice.kind === 'READBACK', problem: notice.problem }
          : { accepted: notice.kind === 'READBACK', problem: notice.problem, hold: notice.hold };
      lastStep = notice.step;
    }
  }
  const replies: ReplyMessage[] = [];
  radio.pending = radio.pending.filter((transmission) => {
    if (transmission.answers.some((a) => a === null)) return true;
    replies.push({ type: 'REPLY', transmissionId: transmission.transmissionId, step: lastStep, answers: transmission.answers as PilotAnswer[] });
    return false;
  });
  return replies;
}
