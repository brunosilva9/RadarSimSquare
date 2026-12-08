/**
 * Textos de la interfaz en español, el idioma por defecto.
 *
 * Es la referencia de las claves: `en.ts` tiene que tener exactamente las mismas, y el tipo
 * `Messages` hace que TypeScript lo exija. Los plurales siguen la convención de i18next
 * (`_one`, `_other`) y se eligen con `count`.
 */
export const es = {
  app: {
    name: 'ATCsimS Radar',
    tagline: 'Simulador radar — TMA Santiago',
    documentTitle: 'ATCsimS Radar — TMA Santiago',
    logoAlt: 'ATC Chile',
  },
  notice: {
    training: 'Herramienta de instrucción — no apta para uso operacional ni para la navegación.',
  },
  language: {
    label: 'Idioma',
    es: 'Español',
    en: 'English',
  },
  nav: {
    label: 'Secciones',
    home: 'Inicio',
    data: 'Datos',
  },
  account: {
    signOut: 'Cerrar sesión',
  },
  login: {
    email: 'Email',
    password: 'Contraseña',
    submit: 'Entrar',
    submitting: 'Entrando…',
    forgot: 'Olvidé mi contraseña',
    resetSent: 'Te enviamos un email para restablecer la contraseña.',
    resetNeedsEmail: 'Escribe tu email y vuelve a pulsar «Olvidé mi contraseña».',
    hint: 'Se entra con la misma cuenta de ATCsimS. Si no tienes una, pídesela al instructor.',
  },
  authErrors: {
    invalidEmail: 'El email no es válido.',
    userDisabled: 'Esta cuenta está deshabilitada.',
    invalidCredential: 'Email o contraseña incorrectos.',
    tooManyRequests: 'Demasiados intentos. Prueba de nuevo en unos minutos.',
    generic: 'No se pudo completar la operación. Prueba de nuevo.',
  },
  config: {
    missingTitle: 'Falta la configuración de Firebase',
    missingBody:
      'Copia apps/radar/.env.example a apps/radar/.env.local con los valores del proyecto de ATCsimS y reinicia el servidor de desarrollo. Faltan estas variables:',
  },
  loading: {
    navdata: 'Cargando la base de navegación…',
    error: 'No se pudo cargar la base de navegación.',
    retry: 'Reintentar',
  },
  home: {
    eyebrow: 'TMA Santiago · SCEL',
    title: 'Simulador radar',
    lead: 'Posición radar de aproximación con vigilancia primaria y secundaria, sobre la misma base de navegación que ATCsimS.',
    dataTitle: 'Estado de los datos',
    dataSummary_one: '{{complete}} de {{count}} grupos de datos está completo.',
    dataSummary_other: '{{complete}} de {{count}} grupos de datos están completos.',
    noTargets: 'Todavía no puede haber blancos en pantalla: falta la posición de las antenas radar.',
    dataLink: 'Ver qué falta',
    positionsTitle: 'Puestos',
    positionsNote:
      'Los puestos de controlador, pseudopiloto e instructor se agregan en las próximas versiones.',
  },
  data: {
    eyebrow: 'Base de navegación',
    title: 'Datos',
    lead: 'Lo que el radar leyó de la base que comparte con ATCsimS y lo que todavía le falta. Los datos se cargan en ATCsimS, desde Administración: el radar solo los lee.',
    openAdmin: 'Abrir Administración de ATCsimS',
    gapsTitle: 'Lo que le falta al radar',
    gapsNote: 'En orden de prioridad. Lo que falta no se dibuja ni se usa: el radar no inventa datos.',
    complete: 'Completo',
    missing_one: 'Falta {{count}}',
    missing_other: 'Faltan {{count}}',
    checked_one: '{{count}} registro revisado',
    checked_other: '{{count}} registros revisados',
    without: 'Sin esto, {{what}}.',
    atcsimsItem: 'Se carga en ATCsimS {{item}}',
    procedureFixes: 'Procedimientos {{configuration}}: {{missing}} de {{total}} fixes sin coordenadas.',
    unconfiguredProcedures: 'Sin configuración, y por eso fuera de esta cuenta: {{procedures}}.',
    groupInProcedures: 'En procedimientos {{configurations}}',
    groupOther: 'Sin procedimiento',
    loadedTitle: 'Lo cargado',
    collection: 'Colección',
    records: 'Registros',
    notYet: 'No existe todavía',
    gaps: {
      antennas: { title: 'Antenas radar', without: 'no hay ningún blanco en pantalla' },
      aerodrome: {
        title: 'Punto de referencia de SCEL',
        without: 'el centro de la vista y del plano local se aproxima con los fixes del TMA',
      },
      fixes: { title: 'Coordenadas de fixes', without: 'el fix no se dibuja ni sirve para un directo' },
      impossibleCoordinates: {
        title: 'Coordenadas imposibles',
        without: 'el registro se ignora hasta que se corrija',
      },
      thresholds: {
        title: 'Umbrales de pista',
        without: 'la pista no se dibuja y no hay aproximaciones ni salidas',
      },
      magneticVariation: {
        title: 'Variación magnética',
        without: 'se trabaja con rumbos verdaderos y la pantalla lo avisa',
      },
      tmaPolygon: { title: 'Límites del TMA', without: 'el TMA no se dibuja' },
      telephony: {
        title: 'Designador radiotelefónico de los operadores',
        without: 'la voz deletrea el código OACI del operador',
      },
    },
    reasons: {
      noPosition: 'sin coordenadas',
      noElevation: 'sin elevación',
      dmeWithoutDefinition: 'punto DME: falta radioayuda, radial y distancia',
      altitudePoint: 'punto de altitud: no necesita posición',
      noType: 'sin tipo',
      positiveLatitude: 'latitud positiva ({{lat}}, {{lon}})',
      longitudeEqualsLatitude: 'longitud igual a la latitud ({{lat}}, {{lon}})',
      outsideRegion: 'fuera de la región ({{lat}}, {{lon}})',
      noThreshold: 'sin umbral',
      noVariation: 'sin variación magnética',
      collectionMissing: 'la colección no existe todavía',
      collectionEmpty: 'la colección está vacía',
      recordMissing: 'no existe el registro',
      noTmaPolygon: 'sin polígono',
      noTelephony: 'sin designador',
    },
    kinds: {
      fix: 'Fix',
      radar: 'Radar',
      aerodrome: 'Aeródromo',
      runway: 'Pista',
    },
  },
} as const;

type Widen<T> = { readonly [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };

/** La forma que tiene que cumplir cada idioma: las mismas claves, con cualquier texto. */
export type Messages = Widen<typeof es>;
