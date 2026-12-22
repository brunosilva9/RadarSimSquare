/**
 * Menú de la etiqueta (N-07): se abre al tocar un campo de la etiqueta y da la instrucción que
 * cambia ese campo. Arma la misma línea que la línea de órdenes y la muestra, para que el alumno
 * aprenda la sintaxis mientras usa el ratón.
 *
 * Teclado: el valor queda con el foco al abrir, las flechas lo suben y bajan, Intro transmite y
 * Escape cierra.
 */

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  lineFor,
  MENU_TABS,
  placeMenu,
  stepValue,
  STEPS,
  type MenuAction,
  type MenuBox,
  type MenuContext,
  type MenuDraft,
  type MenuTab,
} from '../comms/labelMenu.js';
import { problemMessages, type SubmitResult } from './CommsPanel.js';
import styles from './LabelMenu.module.css';

export interface LabelMenuProps {
  /** Null si la pista no tiene indicativo: no hay a quién hablarle. */
  readonly callsign: string | null;
  readonly initialTab: MenuTab;
  readonly context: MenuContext;
  /** Si los rumbos van en magnético (la base tiene variación). */
  readonly magnetic: boolean;
  /** Caja del campo tocado, en píxeles del scope. */
  readonly anchor: MenuBox;
  readonly onSubmit: (line: string) => SubmitResult;
  readonly onClose: () => void;
}

type NumericField = keyof typeof STEPS;

/** Desde dónde suben las flechas cuando el campo está vacío. */
const FALLBACK: Readonly<Record<NumericField, number>> = { heading: 360, turnDegrees: 20, level: 100, speed: 250, holdInbound: 360 };

export function LabelMenu(props: LabelMenuProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<MenuTab>(props.initialTab);
  const [draft, setDraft] = useState<MenuDraft>(props.context.draft);
  const [problems, setProblems] = useState<string[]>([]);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const root = useRef<HTMLDivElement | null>(null);
  const valueInput = useRef<HTMLInputElement | null>(null);
  const { anchor, onClose } = props;

  // El menú se mide ya dibujado para que quepa en el scope.
  useLayoutEffect(() => {
    const element = root.current;
    const parent = element?.offsetParent;
    if (element === null || element === undefined || !(parent instanceof HTMLElement)) return;
    setPosition(
      placeMenu(anchor, { w: element.offsetWidth, h: element.offsetHeight }, { w: parent.clientWidth, h: parent.clientHeight }),
    );
  }, [anchor, tab]);

  // Hasta medirlo el menú está oculto y no puede recibir el foco: se le da cuando ya tiene lugar.
  const placed = position !== null;
  useEffect(() => {
    if (!placed) return;
    valueInput.current?.focus();
    valueInput.current?.select();
  }, [tab, placed]);

  const update = (patch: Partial<MenuDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblems([]);
  };

  const setNumeric = (field: NumericField, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setProblems([]);
  };

  const send = (action: MenuAction) => {
    if (props.callsign === null) return;
    const result = props.onSubmit(lineFor(props.callsign, draft, action));
    if (result.ok) onClose();
    else setProblems(problemMessages(result, t));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    send({ kind: 'TAB', tab });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    onClose();
  };

  /** Campo numérico con flechas: el valor que el menú arma. */
  const numeric = (field: NumericField, label: string, unit: string, maxLength: number) => (
    <label className={styles.value}>
      <span className={styles.valueLabel}>{label}</span>
      <input
        ref={valueInput}
        className={styles.input}
        value={draft[field]}
        inputMode="numeric"
        maxLength={maxLength}
        autoComplete="off"
        onChange={(e) => setNumeric(field, e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          setNumeric(field, stepValue(field, draft[field], e.key === 'ArrowUp' ? 1 : -1, FALLBACK[field]));
        }}
      />
      <span className={styles.unit}>{unit}</span>
    </label>
  );

  const choice = (pressed: boolean, label: string, onPick: () => void) => (
    <button type="button" className={styles.choice} aria-pressed={pressed} onClick={onPick}>
      {label}
    </button>
  );

  const body = () => {
    switch (tab) {
      case 'HEADING':
        return (
          <>
            <div className={styles.choices} role="group" aria-label={t('labelMenu.headingMode')}>
              {choice(draft.headingMode === 'HEADING', t('labelMenu.modes.HEADING'), () => update({ headingMode: 'HEADING' }))}
              {choice(draft.headingMode === 'TURN', t('labelMenu.modes.TURN'), () =>
                // Virar unos grados exige sentido: por defecto, a la izquierda.
                update({ headingMode: 'TURN', turn: draft.turn ?? 'LEFT' }),
              )}
            </div>
            {draft.headingMode === 'HEADING'
              ? numeric('heading', t('labelMenu.heading'), props.magnetic ? '°M' : '°V', 3)
              : numeric('turnDegrees', t('labelMenu.turnDegrees'), '°', 3)}
            <div className={styles.choices} role="group" aria-label={t('labelMenu.turn')}>
              {choice(draft.turn === 'LEFT', t('labelMenu.turns.LEFT'), () => update({ turn: 'LEFT' }))}
              {draft.headingMode === 'HEADING'
                ? choice(draft.turn === null, t('labelMenu.turns.SHORTEST'), () => update({ turn: null }))
                : null}
              {choice(draft.turn === 'RIGHT', t('labelMenu.turns.RIGHT'), () => update({ turn: 'RIGHT' }))}
            </div>
          </>
        );
      case 'LEVEL':
        return (
          <>
            <div className={styles.choices} role="group" aria-label={t('labelMenu.reference')}>
              {choice(draft.reference === 'FL', t('labelMenu.references.FL'), () => update({ reference: 'FL' }))}
              {choice(draft.reference === 'ALT', t('labelMenu.references.ALT'), () => update({ reference: 'ALT' }))}
            </div>
            {numeric('level', draft.reference === 'FL' ? 'FL' : 'A', t('labelMenu.hundredsFt'), 3)}
          </>
        );
      case 'SPEED':
        return (
          <>
            {numeric('speed', t('labelMenu.speed'), 'kt', 3)}
            <button type="button" className={styles.action} onClick={() => send({ kind: 'SPEED_RESUME' })}>
              {t('labelMenu.speedResume')}
            </button>
          </>
        );
      case 'ROUTE':
        return (
          <>
            {props.context.routeFixes.length > 0 ? (
              <div className={styles.fixes} role="group" aria-label={t('labelMenu.routeFixes')}>
                {props.context.routeFixes.map((fix) => (
                  <button key={fix} type="button" className={styles.fix} onClick={() => send({ kind: 'DIRECT', fix })}>
                    {fix}
                  </button>
                ))}
              </div>
            ) : null}
            <label className={styles.value}>
              <span className={styles.valueLabel}>{t('labelMenu.direct')}</span>
              <input
                ref={valueInput}
                className={styles.input}
                value={draft.fix}
                maxLength={7}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => update({ fix: e.target.value.toUpperCase() })}
              />
            </label>
            <button type="button" className={styles.action} onClick={() => send({ kind: 'RESUME_OWN_NAVIGATION' })}>
              {t('labelMenu.resumeNavigation')}
            </button>
          </>
        );
      case 'HOLD':
        return (
          <>
            {props.context.holdFixes.length > 0 ? (
              <div className={styles.fixes} role="group" aria-label={t('labelMenu.holdFixes')}>
                {props.context.holdFixes.map(({ fix, published }) => (
                  <button
                    key={fix}
                    type="button"
                    className={published ? styles.fixPublished : styles.fix}
                    aria-pressed={draft.holdFix === fix}
                    title={published ? t('labelMenu.holdPublished') : undefined}
                    onClick={() => update({ holdFix: fix })}
                  >
                    {fix}
                  </button>
                ))}
              </div>
            ) : null}
            <label className={styles.value}>
              <span className={styles.valueLabel}>{t('labelMenu.holdAt')}</span>
              <input
                ref={valueInput}
                className={styles.input}
                value={draft.holdFix}
                maxLength={7}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => update({ holdFix: e.target.value.toUpperCase() })}
              />
            </label>
            <div className={styles.choices} role="group" aria-label={t('labelMenu.turn')}>
              {choice(draft.holdTurn === null, t('labelMenu.holdTurns.PUBLISHED'), () => update({ holdTurn: null }))}
              {choice(draft.holdTurn === 'LEFT', t('labelMenu.turns.LEFT'), () => update({ holdTurn: 'LEFT' }))}
              {choice(draft.holdTurn === 'RIGHT', t('labelMenu.turns.RIGHT'), () => update({ holdTurn: 'RIGHT' }))}
            </div>
            <label className={styles.value}>
              <span className={styles.valueLabel}>{t('labelMenu.holdInbound')}</span>
              <input
                className={styles.input}
                value={draft.holdInbound}
                inputMode="numeric"
                maxLength={3}
                autoComplete="off"
                placeholder={t('labelMenu.holdInboundPlaceholder')}
                onChange={(e) => setNumeric('holdInbound', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                  e.preventDefault();
                  setNumeric('holdInbound', stepValue('holdInbound', draft.holdInbound, e.key === 'ArrowUp' ? 1 : -1, FALLBACK.holdInbound));
                }}
              />
              <span className={styles.unit}>{props.magnetic ? '°M' : '°V'}</span>
            </label>
            <p className={styles.hint}>{t('labelMenu.holdNote')}</p>
          </>
        );
      case 'CODE':
        return (
          <>
            <label className={styles.value}>
              <span className={styles.valueLabel}>{t('labelMenu.code')}</span>
              <input
                ref={valueInput}
                className={styles.input}
                value={draft.code}
                inputMode="numeric"
                maxLength={4}
                autoComplete="off"
                onChange={(e) => update({ code: e.target.value })}
              />
            </label>
            <button type="button" className={styles.action} onClick={() => send({ kind: 'IDENT' })}>
              {t('labelMenu.ident')}
            </button>
          </>
        );
      case 'FREQUENCY':
        return (
          <label className={styles.value}>
            <span className={styles.valueLabel}>{t('labelMenu.frequency')}</span>
            <input
              ref={valueInput}
              className={styles.input}
              value={draft.frequency}
              inputMode="decimal"
              maxLength={7}
              autoComplete="off"
              placeholder="119.7"
              onChange={(e) => update({ frequency: e.target.value })}
            />
            <span className={styles.unit}>MHz</span>
          </label>
        );
    }
  };

  return (
    <div
      ref={root}
      className={styles.menu}
      role="dialog"
      aria-label={t('labelMenu.title', { callsign: props.callsign ?? '' })}
      // Hasta medirlo, se dibuja donde va a ir pero invisible: así no salta.
      style={position === null ? { left: anchor.x, top: anchor.y + anchor.h + 4, visibility: 'hidden' } : position}
      onKeyDown={onKeyDown}
    >
      <div className={styles.head}>
        <span className={styles.callsign}>{props.callsign ?? t('labelMenu.noCallsignShort')}</span>
        <button type="button" className={styles.close} aria-label={t('labelMenu.close')} onClick={onClose}>
          ×
        </button>
      </div>
      {props.callsign === null ? (
        <p className={styles.note}>{t('labelMenu.noCallsign')}</p>
      ) : (
        <>
          <div className={styles.tabs} role="group" aria-label={t('labelMenu.tabsLabel')}>
            {MENU_TABS.map((id) => (
              <button
                key={id}
                type="button"
                className={styles.tab}
                aria-pressed={id === tab}
                onClick={() => {
                  setTab(id);
                  setProblems([]);
                }}
              >
                {t(`labelMenu.tabs.${id}`)}
              </button>
            ))}
          </div>
          <form className={styles.form} onSubmit={submit}>
            {body()}
            <div className={styles.footer}>
              <span className={styles.equivalent} title={t('labelMenu.equivalentHint')}>
                {lineFor(props.callsign, draft, { kind: 'TAB', tab })}
              </span>
              <button type="submit" className={styles.send}>
                {t('labelMenu.send')}
              </button>
            </div>
          </form>
          {problems.length > 0 ? (
            <ul className={styles.problems} role="alert">
              {problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}
