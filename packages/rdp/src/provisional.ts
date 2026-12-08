/**
 * ⚠ VALORES PROVISIONALES ⚠
 *
 * Ninguno de estos números viene del ATC ni de la base de ATCsimS: son órdenes de magnitud de
 * radares de área terminal para que la vigilancia funcione mientras no haya datos de los equipos
 * de Santiago (RNF-11). Se reemplazan cuando el ATC entregue los valores; el instructor puede
 * cambiar los de detección por sensor (PLAN.md §4.6). No se usan fuera de `rdp`.
 */

export const PROVISIONAL_SOURCE = 'Provisional del radar: pendiente de validar con el ATC';

/** Comportamiento de un sensor. Cada sensor lleva su copia, que el instructor puede cambiar. */
export interface DetectionParams {
  /** Probabilidad de detección junto a la antena. */
  readonly pdNear: number;
  /** Probabilidad de detección en el alcance máximo; entre ambas varía en línea recta con la distancia. */
  readonly pdFar: number;
  /** Desvío típico del error en distancia, en NM. */
  readonly rangeSigmaNm: number;
  /** Desvío típico del error en azimut, en grados. */
  readonly azimuthSigmaDeg: number;
  /** Ecos falsos por vuelta de antena, repartidos al azar en la cobertura. */
  readonly falsePlotsPerScan: number;
  /** Más cerca que esto no hay detección: en el PSR, ancho de pulso y clutter cercano. */
  readonly minRangeNm: number;
  /** Ángulo de elevación sobre el que la antena no ve: el cono de silencio, en grados. */
  readonly coneOfSilenceDeg: number;
}

export const PSR_DEFAULTS: DetectionParams = {
  pdNear: 0.98,
  pdFar: 0.85,
  rangeSigmaNm: 0.03,
  azimuthSigmaDeg: 0.1,
  falsePlotsPerScan: 4,
  minRangeNm: 0.5,
  coneOfSilenceDeg: 40,
};

/** El SSR casi no pierde respuestas ni produce ecos falsos: el transpondedor contesta. */
export const SSR_DEFAULTS: DetectionParams = {
  pdNear: 0.995,
  pdFar: 0.98,
  rangeSigmaNm: 0.015,
  azimuthSigmaDeg: 0.07,
  falsePlotsPerScan: 0,
  minRangeNm: 0,
  coneOfSilenceDeg: 40,
};

/** Parámetros del tracker α-β. */
export const TRACKER = {
  /** Peso de la medición en la posición. */
  alpha: 0.5,
  /** Peso de la medición en la velocidad. */
  beta: 0.3,
  /** Barridos con plot para confirmar una pista tentativa. */
  confirmScans: 2,
  /** Barridos sin plot que una pista confirmada sigue en memoria antes de darse de baja. */
  coastScans: 3,
  /** Radio de la ventana de asociación de una pista con velocidad conocida, en NM. */
  gateNm: 1,
  /** Lo que crece la ventana por cada segundo sin plot (maniobra no prevista), en NM. */
  gateGrowthNmPerS: 0.02,
  /**
   * Parte fija de la ventana de combinación: dos plots de sensores distintos en el mismo barrido
   * son de la misma aeronave si están a menos de esto más `gateSigmas` veces su error típico
   * combinado. La misma ventana vale para una pista de un solo barrido. En NM.
   */
  combineNm: 0.1,
  /** Errores típicos que cubre la ventana de combinación: con 4, se sale uno de cada 3000 plots. */
  gateSigmas: 4,
  /** Velocidad máxima que se supone a una pista con un solo plot, para su ventana, en nudos. */
  maxSpeedKt: 600,
  /** Diferencia de modo C que se tolera entre una pista y un plot sin contar el tiempo, en pies. */
  verticalGateFt: 500,
  /** Régimen vertical máximo que se supone, para la ventana vertical: 6000 ft/min. */
  maxVerticalFtPerS: 100,
  /**
   * Régimen de modo C desde el que la pista se marca en ascenso o descenso, en ft/min, medido en
   * una ventana de `verticalTrendWindowS`. El modo C va de 100 en 100 ft: en 20 s, un cambio de una
   * sola unidad ya son 300 ft/min, y una aeronave nivelada no cambia ninguna.
   */
  verticalTrendFpm: 200,
  verticalTrendWindowS: 20,
  /**
   * Dos plots más cerca que esto en el tiempo son del mismo barrido (el PSR y el SSR de un mismo
   * sitio, o dos sensores que pasaron casi a la vez): actualizan la posición pero no cuentan como
   * barrido nuevo ni cambian la velocidad.
   */
  sameScanS: 1,
} as const;
