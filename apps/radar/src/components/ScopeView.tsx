/**
 * El scope dentro de React: monta el dibujo de PixiJS, que se carga bajo demanda, y le pasa lo que
 * cambia. React no dibuja el scope ni guarda sus cuadros: solo lo configura (skill
 * `interfaz-radar`, PLAN.md §4.9).
 */

import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
  formatBearing,
  formatDistance,
  rangeOf,
  readPalette,
  type Box,
  type LabelField,
  type Measurement,
  type ScopeFrame,
  type ScopeOptions,
  type ScopePresentation,
  type ScopeTheme,
  type VideoMap,
} from '@atcsims-radar/scope';
import type { ScopeController } from '@atcsims-radar/scope/render';

import styles from './ScopeView.module.css';

export interface ScopeViewProps {
  readonly frame: ScopeFrame | null;
  readonly videoMap: VideoMap;
  readonly options: ScopeOptions;
  /** Iluminación, contraste, ancho de trazo y tamaño del texto (N-18). */
  readonly presentation: ScopePresentation;
  /** Solo para releer los tokens al cambiar: el tema vive en `data-scope-theme` de la raíz. */
  readonly theme: ScopeTheme;
  readonly selected: number | null;
  readonly variationDeg: number | null;
  readonly measureMode: boolean;
  readonly initialRangeNm: number;
  readonly onSelect: (trackId: number | null) => void;
  readonly onRangeChange: (rangeNm: number) => void;
  /** Clic en un campo de la etiqueta: la caja va en píxeles del scope, donde se dibujan los hijos. */
  readonly onLabelField?: (trackId: number, field: LabelField, box: Box) => void;
  /** Lo que va encima del lienzo, como el menú de la etiqueta. */
  readonly children?: ReactNode;
  /** Para los controles de fuera del lienzo: escalas, centrar, borrar la medición. */
  readonly controllerRef: MutableRefObject<ScopeController | null>;
}

type Status = 'loading' | 'ready' | 'error';

export function ScopeView(props: ScopeViewProps) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  // Los callbacks del dibujo leen siempre la versión vigente de las props.
  const latest = useRef(props);
  latest.current = props;
  const { controllerRef } = props;

  useEffect(() => {
    const element = host.current;
    if (element === null) return;
    let cancelled = false;
    let controller: ScopeController | null = null;
    (async () => {
      const style = getComputedStyle(document.documentElement);
      const palette = readPalette((token) => style.getPropertyValue(token));
      const fontFamily = style.getPropertyValue('--font-data').trim();
      // La fuente de mapa de bits se arma con la familia ya cargada; el tamaño no cambia cuál es.
      await document.fonts.load(`13px ${fontFamily}`).catch(() => undefined);
      const { createScope } = await import('@atcsims-radar/scope/render');
      if (cancelled) return;
      controller = await createScope({
        host: element,
        palette,
        fontFamily,
        presentation: latest.current.presentation,
        initialRangeNm: latest.current.initialRangeNm,
        variationDeg: latest.current.variationDeg,
        ariaLabel: t('scope.canvasLabel'),
        formatMeasurement: (m: Measurement) =>
          t('scope.measurement', {
            bearing: formatBearing(m.bearingDeg),
            reference: m.reference === 'TRUE' ? t('scope.trueSuffix') : '',
            distance: formatDistance(m.distanceNm),
          }),
        callbacks: {
          onSelect: (id) => latest.current.onSelect(id),
          onViewChange: (view) => latest.current.onRangeChange(rangeOf(view)),
          onLabelField: (trackId, field, box) => latest.current.onLabelField?.(trackId, field, box),
        },
      });
      if (cancelled) {
        controller.destroy();
        return;
      }
      controllerRef.current = controller;
      latest.current.onRangeChange(rangeOf(controller.view()));
      setStatus('ready');
    })().catch((err: unknown) => {
      if (cancelled) return;
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    });
    return () => {
      cancelled = true;
      controller?.destroy();
      controllerRef.current = null;
    };
    // El scope se crea una vez por montaje; lo que cambia después entra por los efectos de abajo.
  }, []);

  const ready = status === 'ready';
  const controller = controllerRef.current;
  useEffect(() => {
    if (ready) controller?.setVideoMap(props.videoMap);
  }, [ready, controller, props.videoMap]);
  useEffect(() => {
    if (ready) controller?.setOptions(props.options);
  }, [ready, controller, props.options]);
  useEffect(() => {
    if (ready) controller?.setPresentation(props.presentation);
  }, [ready, controller, props.presentation]);
  // Cambió el tema: la raíz ya tiene los tokens del nuevo, así que se releen y se le pasan al
  // dibujo. No se recrea el scope, para no perder el ejercicio en curso ni la vista.
  useEffect(() => {
    if (!ready || controller === null) return;
    const style = getComputedStyle(document.documentElement);
    controller.setPalette(readPalette((token) => style.getPropertyValue(token)));
  }, [ready, controller, props.theme]);
  useEffect(() => {
    if (ready && props.frame !== null) controller?.setFrame(props.frame);
  }, [ready, controller, props.frame]);
  useEffect(() => {
    if (ready) controller?.setSelected(props.selected);
  }, [ready, controller, props.selected]);
  useEffect(() => {
    if (ready) controller?.setMeasureMode(props.measureMode);
  }, [ready, controller, props.measureMode]);

  return (
    <div className={styles.scope}>
      <div ref={host} className={styles.canvasHost} />
      {ready ? props.children : null}
      {status === 'loading' ? <p className={styles.status}>{t('scope.loading')}</p> : null}
      {status === 'error' ? (
        <div className={styles.status} role="alert">
          <p>{t('scope.error')}</p>
          <p className={styles.detail}>{error}</p>
        </div>
      ) : null}
    </div>
  );
}
