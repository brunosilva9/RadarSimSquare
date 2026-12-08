/** Idiomas de la fraseología: español por defecto, inglés como opción (RNF-13, REQUISITOS.md §19.1). */
export type Language = 'es' | 'en';

export const LANGUAGES: readonly Language[] = ['es', 'en'];

export const DEFAULT_LANGUAGE: Language = 'es';
