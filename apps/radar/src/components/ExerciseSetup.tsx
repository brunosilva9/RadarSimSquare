/**
 * Preparación del ejercicio (N-08, N-12): el tránsito sale del generador de ATCsimS, con la misma
 * semilla que allá; de un ejercicio que armó el instructor en ATCsimS (enlace, archivo o receta del
 * banco); o de la demostración para revisar los símbolos. Antes de empezar se ve qué vuelos
 * entran, a qué hora y por dónde; cuáles no y por qué; y qué se supuso.
 */

import { useId, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { formatHhmm, type Configuration, type GeneratorRequest, type Payload, type Scenario } from '@brunosilva9/atcsims-core';

import { LANGUAGES, type Language } from '@atcsims-radar/comms';

import type { NavBase } from '../navdata/types.js';
import type { BankState } from '../lib/bank.js';
import { buildRecipe, readFile, readLink, scenarioTraffic } from '../world/atcsims.js';
import type { RadarWorld } from '../world/build.js';
import { atcsimsDefinition, demoDefinition, generatedDefinition, type AtcsimsOrigin, type ExerciseDefinition } from '../world/definition.js';
import { DEMO_COUNTS, demoTraffic } from '../world/demoTraffic.js';
import type { ExerciseTraffic } from '../world/exercise.js';
import { availableTemplates, generateExercise, runwayInUse, type GeneratedExercise } from '../world/generator.js';
import styles from './ExerciseSetup.module.css';

export interface ExerciseSetupProps {
  readonly nav: NavBase;
  readonly world: RadarWorld;
  /** El último ejercicio, para volver a armarlo parecido. */
  readonly previous: ExerciseDefinition | null;
  readonly defaultLanguage: Language;
  /** El banco de ejercicios de ATCsimS: solo una cuenta de instructor lo ve. */
  readonly bank: BankState;
  readonly onStart: (definition: ExerciseDefinition) => void;
}

type Source = 'GENERATED' | 'ATCSIMS' | 'DEMO';

/** Lo elegido como ejercicio de ATCsimS: el `Scenario` del enlace o del archivo, o una receta. */
type AtcsimsChoice =
  | { readonly kind: 'LINK' | 'FILE'; readonly scenario: Scenario; readonly notes: readonly string[] }
  | { readonly kind: 'BANK'; readonly recipeId: string };

/** Un ejercicio de ATCsimS listo para comenzar, con lo que ATCsimS no pudo calcular o supuso. */
interface AtcsimsExercise {
  readonly origin: AtcsimsOrigin;
  readonly scenario: Scenario;
  readonly traffic: ExerciseTraffic;
  /** Vuelos de la receta que ATCsimS no pudo calcular, con su motivo. */
  readonly rejected: readonly string[];
  /** Lo que ATCsimS supuso al calcular las horas de paso, por vuelo. */
  readonly notes: readonly string[];
}

/** Los supuestos que trae el enlace o el archivo, con el indicativo en vez del id del vuelo. */
function payloadNotes(payload: Payload): string[] {
  const callsigns = new Map(payload.scenario.flights.map((f) => [f.id, f.callsign]));
  return (payload.assumptions ?? []).map((a) => `${callsigns.get(a.flightId) ?? a.flightId}: ${a.note}`);
}

function choiceOf(previous: ExerciseDefinition | null): AtcsimsChoice | null {
  if (previous?.source.kind !== 'ATCSIMS') return null;
  const origin = previous.source.origin;
  return origin.kind === 'BANK' ? { kind: 'BANK', recipeId: origin.recipeId } : { kind: origin.kind, scenario: origin.scenario, notes: [] };
}

interface Form {
  readonly seed: string;
  readonly arrivals: string;
  readonly departures: string;
  readonly encounters: string;
  readonly start: string;
  readonly spread: string;
}

/** Los valores de partida del generador de ATCsimS. */
const DEFAULT_FORM: Form = { seed: '', arrivals: '5', departures: '1', encounters: '2', start: '1100', spread: '12' };

function formOf(previous: ExerciseDefinition | null): Form {
  if (previous?.source.kind !== 'GENERATED') return DEFAULT_FORM;
  const r = previous.source.request;
  return {
    seed: r.seed,
    arrivals: String(r.arrivals),
    departures: String(r.departures),
    encounters: String(r.targetEncounters),
    start: formatHhmm(r.startTime),
    spread: String(r.spreadMin),
  };
}

/** HHMM o HH:MM, como en ATCsimS. */
function parseStart(text: string): number | null {
  const m = /^(\d{1,2}):?(\d{2})$/.exec(text.trim());
  if (m === null) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  return hours > 23 || minutes > 59 ? null : hours * 60 + minutes;
}

const count = (text: string, max: number) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : null;
};

export function ExerciseSetup({ nav, world, previous, defaultLanguage, bank, onStart }: ExerciseSetupProps) {
  const { t } = useTranslation();
  const configurations = (nav.tma?.configurations ?? ['SUR', 'NORTE']) as Configuration[];
  const [source, setSource] = useState<Source>(previous?.source.kind ?? 'GENERATED');
  const [configuration, setConfiguration] = useState<Configuration>(
    previous?.source.kind === 'GENERATED' ? previous.source.configuration : (configurations[0] ?? 'SUR'),
  );
  const [form, setForm] = useState<Form>(() => formOf(previous));
  const [language, setLanguage] = useState<Language>(previous?.language ?? defaultLanguage);
  const [demoCount, setDemoCount] = useState<number>(previous?.source.kind === 'DEMO' ? previous.source.count : DEMO_COUNTS[0]);
  const [generated, setGenerated] = useState<{ request: GeneratorRequest; outcome: GeneratedExercise } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [choice, setChoice] = useState<AtcsimsChoice | null>(() => choiceOf(previous));
  const [atcsimsError, setAtcsimsError] = useState<string | null>(null);
  const linkId = useId();

  const available = useMemo(() => availableTemplates(nav), [nav]);

  const atcsims = useMemo((): AtcsimsExercise | null => {
    if (choice === null) return null;
    if (choice.kind !== 'BANK') {
      const { kind, scenario, notes } = choice;
      return { origin: { kind, scenario }, scenario, traffic: scenarioTraffic(nav, world, scenario), rejected: [], notes };
    }
    if (bank.status !== 'READY') return null;
    const recipe = bank.recipes.find((r) => r.id === choice.recipeId);
    if (recipe === undefined) return null;
    const built = buildRecipe(nav, recipe);
    return {
      origin: { kind: 'BANK', recipeId: recipe.id, updatedAt: recipe.updatedAt ?? null },
      scenario: built.scenario,
      traffic: scenarioTraffic(nav, world, built.scenario),
      rejected: built.rejected.map((r) => `${r.callsign} (${r.procedureIdent}): ${r.reason}`),
      notes: built.assumptions.map((a) => `${a.callsign}: ${a.note}`),
    };
  }, [choice, bank, nav, world]);

  const choose = (next: AtcsimsChoice | null, error: string | null = null) => {
    setChoice(next);
    setAtcsimsError(error);
  };

  const readPastedLink = () => {
    if (link.trim() === '') return choose(null, t('setup.atcsims.noLink'));
    const result = readLink(link);
    if (result.ok) choose({ kind: 'LINK', scenario: result.payload.scenario, notes: payloadNotes(result.payload) });
    else choose(null, `${t('setup.atcsims.readError')} ${result.message}`);
  };

  const readChosenFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file === undefined) return;
    file.text().then(
      (json) => {
        const result = readFile(json);
        if (result.ok) choose({ kind: 'FILE', scenario: result.payload.scenario, notes: payloadNotes(result.payload) });
        else choose(null, `${t('setup.atcsims.readError')} ${result.message}`);
      },
      () => choose(null, t('setup.atcsims.fileError')),
    );
  };
  const runway = runwayInUse(nav, configuration);

  const update = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    // Lo generado deja de corresponder al formulario.
    setGenerated(null);
    setFormError(null);
  };

  const generate = (seed: string) => {
    const startTime = parseStart(form.start);
    const arrivals = count(form.arrivals, available.arrivals);
    const departures = count(form.departures, available.departures);
    const encounters = count(form.encounters, 20);
    const spread = count(form.spread, 180);
    if (startTime === null) return setFormError(t('setup.invalidTime'));
    if (arrivals === null || departures === null || encounters === null || spread === null) return setFormError(t('setup.invalidCount'));
    if (arrivals + departures === 0) return setFormError(t('setup.noFlights'));
    const request: GeneratorRequest = { seed, arrivals, departures, targetEncounters: encounters, startTime, spreadMin: spread, focusFix: null, geometry: null };
    const outcome = generateExercise(nav, world, configuration, request);
    if (outcome.ok) setForm((f) => ({ ...f, seed: outcome.result.seed }));
    setGenerated({ request, outcome });
    setFormError(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (source === 'DEMO') {
      const demo = demoTraffic(nav, world, demoCount);
      if (demo.traffic === null) return setFormError(t(`individual.problems.${demo.problem}`));
      onStart(demoDefinition(demo.traffic, demoCount, language));
      return;
    }
    if (source === 'ATCSIMS') {
      // Enter en el campo del enlace lo lee; con un ejercicio listo, comienza.
      if (atcsims === null || atcsims.traffic.placed.length === 0) return readPastedLink();
      onStart(atcsimsDefinition(atcsims.origin, atcsims.scenario, atcsims.traffic, language));
      return;
    }
    if (generated === null || !generated.outcome.ok) return generate(form.seed.trim());
    const { request, outcome } = generated;
    onStart(generatedDefinition(configuration, runway, request, outcome.result, outcome.traffic, language));
  };

  const ready =
    source === 'DEMO' ||
    (source === 'GENERATED' && generated?.outcome.ok === true && generated.outcome.traffic.placed.length > 0) ||
    (source === 'ATCSIMS' && atcsims !== null && atcsims.traffic.placed.length > 0);

  return (
    <div className={styles.setup}>
      <header>
        <p className={styles.eyebrow}>{t('setup.eyebrow')}</p>
        <h1 className={styles.title}>{t('setup.title')}</h1>
        <p className={styles.lead}>{t('setup.lead')}</p>
      </header>

      <form className={styles.form} onSubmit={submit} noValidate>
        <fieldset className={styles.sources}>
          <legend className={styles.legend}>{t('setup.source')}</legend>
          {(['GENERATED', 'ATCSIMS', 'DEMO'] as const).map((s) => (
            <label key={s} className={source === s ? styles.sourceActive : styles.sourceOption}>
              <input type="radio" name="source" value={s} checked={source === s} onChange={() => setSource(s)} />
              <span className={styles.sourceName}>{t(`setup.sources.${s}`)}</span>
              <span className={styles.sourceHint}>{t(`setup.sourceHints.${s}`)}</span>
            </label>
          ))}
        </fieldset>

        {source === 'GENERATED' ? (
          <div className={styles.fields}>
            {nav.sampleFlights.length === 0 ? <p className={styles.warn}>{t('setup.noTemplates')}</p> : null}
            <label className={styles.field}>
              <span>{t('setup.configuration')}</span>
              <select
                value={configuration}
                onChange={(e) => {
                  setConfiguration(e.target.value as Configuration);
                  setGenerated(null);
                }}
              >
                {configurations.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className={styles.hint}>{t('setup.runway', { runway: runway ?? t('setup.noRunway') })}</span>
            </label>
            <label className={styles.field}>
              <span>{t('setup.seed')}</span>
              <input className={styles.data} value={form.seed} placeholder={t('setup.seedPlaceholder')} onChange={(e) => update({ seed: e.target.value })} />
            </label>
            <label className={styles.field}>
              <span>{t('setup.arrivals')}</span>
              <input className={styles.number} inputMode="numeric" value={form.arrivals} onChange={(e) => update({ arrivals: e.target.value })} />
              <span className={styles.hint}>{t('setup.available', { count: available.arrivals })}</span>
            </label>
            <label className={styles.field}>
              <span>{t('setup.departures')}</span>
              <input className={styles.number} inputMode="numeric" value={form.departures} onChange={(e) => update({ departures: e.target.value })} />
              <span className={styles.hint}>{t('setup.available', { count: available.departures })}</span>
            </label>
            <label className={styles.field}>
              <span>{t('setup.encounters')}</span>
              <input className={styles.number} inputMode="numeric" value={form.encounters} onChange={(e) => update({ encounters: e.target.value })} />
            </label>
            <label className={styles.field}>
              <span>{t('setup.start')}</span>
              <input className={styles.number} inputMode="numeric" value={form.start} onChange={(e) => update({ start: e.target.value })} />
              <span className={styles.hint}>UTC</span>
            </label>
            <label className={styles.field}>
              <span>{t('setup.spread')}</span>
              <input className={styles.number} inputMode="numeric" value={form.spread} onChange={(e) => update({ spread: e.target.value })} />
              <span className={styles.hint}>min</span>
            </label>
          </div>
        ) : source === 'ATCSIMS' ? (
          <div className={styles.fields}>
            <div className={`${styles.field} ${styles.wide}`}>
              <label htmlFor={linkId}>{t('setup.atcsims.link')}</label>
              <span className={styles.inline}>
                <input
                  id={linkId}
                  className={styles.data}
                  value={link}
                  placeholder={t('setup.atcsims.linkPlaceholder')}
                  spellCheck={false}
                  onChange={(e) => setLink(e.target.value)}
                />
                <button type="button" className={styles.secondary} onClick={readPastedLink}>
                  {t('setup.atcsims.readLink')}
                </button>
              </span>
            </div>
            <label className={styles.field}>
              <span>{t('setup.atcsims.file')}</span>
              <input type="file" accept=".json,application/json" onChange={readChosenFile} />
            </label>
            {bank.status === 'NONE' ? null : (
              <label className={styles.field}>
                <span>{t('setup.atcsims.bank')}</span>
                {bank.status === 'READY' && bank.recipes.length > 0 ? (
                  <select
                    value={choice?.kind === 'BANK' ? choice.recipeId : ''}
                    onChange={(e) => choose(e.target.value === '' ? null : { kind: 'BANK', recipeId: e.target.value })}
                  >
                    <option value="">{t('setup.atcsims.bankChoose')}</option>
                    {bank.recipes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className={bank.status === 'ERROR' ? styles.warn : styles.hint}>
                    {bank.status === 'LOADING'
                      ? t('setup.atcsims.bankLoading')
                      : bank.status === 'ERROR'
                        ? t(`setup.atcsims.bankErrors.${bank.reason}`)
                        : t('setup.atcsims.bankEmpty')}
                  </span>
                )}
                <span className={styles.hint}>{t('setup.atcsims.bankHint')}</span>
              </label>
            )}
          </div>
        ) : (
          <div className={styles.fields}>
            <label className={styles.field}>
              <span>{t('setup.aircraft')}</span>
              <select value={demoCount} onChange={(e) => setDemoCount(Number(e.target.value))}>
                {DEMO_COUNTS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        <div className={styles.fields}>
          <label className={styles.field}>
            <span>{t('setup.language')}</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {t(`comms.languages.${l}`)}
                </option>
              ))}
            </select>
          </label>
        </div>

        {source === 'ATCSIMS' && atcsimsError !== null ? (
          <p className={styles.error} role="alert">
            {atcsimsError}
          </p>
        ) : null}

        {formError !== null ? (
          <p className={styles.error} role="alert">
            {formError}
          </p>
        ) : null}

        <div className={styles.actions}>
          {source === 'GENERATED' ? (
            <>
              <button type="button" className={styles.secondary} onClick={() => generate(form.seed.trim())}>
                {t('setup.generate')}
              </button>
              <button type="button" className={styles.secondary} onClick={() => generate('')}>
                {t('setup.otherSeed')}
              </button>
            </>
          ) : null}
          <button type="submit" className={styles.primary} disabled={!ready}>
            {t('setup.begin')}
          </button>
        </div>
      </form>

      {source === 'GENERATED' && generated !== null ? <Preview generated={generated.outcome} /> : null}
      {source === 'ATCSIMS' && atcsims !== null ? <AtcsimsPreview exercise={atcsims} /> : null}
    </div>
  );
}

function AtcsimsPreview({ exercise }: { exercise: AtcsimsExercise }) {
  const { t } = useTranslation();
  const { scenario, traffic, rejected, notes, origin } = exercise;
  return (
    <section className={styles.preview} aria-live="polite" aria-label={t('setup.previewLabel')}>
      <p className={styles.summary}>
        {t('setup.atcsims.summary', {
          name: scenario.name,
          origin: t(`setup.atcsims.origins.${origin.kind}`),
          configuration: scenario.configuration,
          runway: scenario.runwayInUse,
          start: formatHhmm(scenario.startTime),
          placed: traffic.placed.length,
          total: scenario.flights.length,
        })}
      </p>
      {traffic.placed.length === 0 ? <p className={styles.warn}>{t('setup.nothingPlaced')}</p> : null}
      {rejected.length > 0 ? (
        <div className={styles.unplaced}>
          <h2 className={styles.subTitle}>{t('setup.atcsims.rejectedTitle', { count: rejected.length })}</h2>
          <ul>
            {rejected.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {notes.length > 0 ? (
        <div className={styles.generatorNotes}>
          <p>{t('setup.atcsims.notes')}</p>
          <ul>
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <TrafficTables traffic={traffic} />
    </section>
  );
}

function Preview({ generated }: { generated: GeneratedExercise }) {
  const { t } = useTranslation();
  if (!generated.ok) {
    return (
      <section className={styles.preview} aria-live="polite">
        <p className={styles.warn}>
          {t('setup.generatorError')} {generated.message}
        </p>
      </section>
    );
  }
  const { result, traffic } = generated;
  return (
    <section className={styles.preview} aria-live="polite" aria-label={t('setup.previewLabel')}>
      <p className={styles.summary}>
        {t('setup.summary', { placed: traffic.placed.length, seed: result.seed, encounters: result.encounters.length })}
      </p>
      {traffic.placed.length === 0 ? <p className={styles.warn}>{t('setup.nothingPlaced')}</p> : null}
      {result.shortfall.length > 0 || result.notes.length > 0 ? (
        <div className={styles.generatorNotes}>
          <p>{t('setup.generatorNotes')}</p>
          <ul>
            {[...result.shortfall, ...result.notes].map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <TrafficTables traffic={traffic} />
    </section>
  );
}

/** Los vuelos que entran, con su hora y sus supuestos, y los que no, con el motivo. */
function TrafficTables({ traffic }: { traffic: ExerciseTraffic }) {
  const { t } = useTranslation();
  return (
    <>
      {traffic.placed.length > 0 ? (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t('setup.columns.entry')}</th>
                <th scope="col">{t('setup.columns.callsign')}</th>
                <th scope="col">{t('setup.columns.kind')}</th>
                <th scope="col">{t('setup.columns.type')}</th>
                <th scope="col">{t('setup.columns.procedure')}</th>
                <th scope="col">{t('setup.columns.level')}</th>
                <th scope="col">{t('setup.columns.assumptions')}</th>
              </tr>
            </thead>
            <tbody>
              {traffic.placed.map((p) => (
                <tr key={p.flight.id}>
                  <td className={styles.data}>{formatHhmm(p.flight.entryTime)}</td>
                  <td className={styles.data}>{p.flight.callsign}</td>
                  <td>{t(`setup.kinds.${p.flight.kind}`)}</td>
                  <td className={styles.data}>{p.flight.icaoType}</td>
                  <td className={styles.data}>{p.flight.procedureIdent ?? '—'}</td>
                  <td className={styles.data}>FL{String(Math.round(p.flight.levelFt / 100)).padStart(3, '0')}</td>
                  <td>
                    {p.assumptions.length === 0 ? (
                      <span className={styles.none}>—</span>
                    ) : (
                      <ul className={styles.assumptions}>
                        {p.assumptions.map((a) => (
                          <li key={a.code}>{t(`setup.assumptions.${a.code}`, { detail: a.detail ?? '' })}</li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {traffic.unplaced.length > 0 ? (
        <div className={styles.unplaced}>
          <h2 className={styles.subTitle}>{t('setup.unplacedTitle', { count: traffic.unplaced.length })}</h2>
          <ul>
            {traffic.unplaced.map((u) => (
              <li key={u.flight.id}>
                <span className={styles.data}>{u.flight.callsign}</span> · {t(`setup.kinds.${u.flight.kind}`)}:{' '}
                {t(`setup.problems.${u.problem}`, { detail: u.detail ?? '' })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
