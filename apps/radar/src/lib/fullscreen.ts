/**
 * Pantalla completa de la posición radar (N-15).
 *
 * Se pide sobre el elemento de la posición y no sobre el documento: así, al dejarla (terminar el
 * ejercicio, volver a la preparación o cerrar la sesión del puesto) el navegador sale solo, porque
 * el elemento deja de estar en la página. Mientras dura, la cabecera de la aplicación queda fuera
 * de la pantalla, y la posición muestra ella misma la advertencia de finalidad formativa (RNF-15).
 *
 * El navegador solo la concede dentro de un gesto del usuario o poco después («activación
 * transitoria»): el clic en «Comenzar el ejercicio» alcanza para la posición que se monta enseguida.
 * Si la rechaza, el modo queda apagado y el botón de la barra sigue disponible.
 */

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import { localKey } from './localKeys.js';

const KEY = localKey('position.fullScreen');

/** Si el navegador la permite aquí: dentro de un iframe sin el permiso, no. */
export function fullScreenAvailable(): boolean {
  return typeof document !== 'undefined' && document.fullscreenEnabled;
}

/** La preferencia «pantalla completa al comenzar», encendida mientras no se apague. */
export function storedFullScreen(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    // Sin localStorage (navegación privada estricta): el modo queda encendido.
    return true;
  }
}

export function storeFullScreen(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // La elección vale para esta sesión aunque no se pueda guardar.
  }
}

export interface FullScreenMode {
  readonly available: boolean;
  readonly active: boolean;
  /** Entra o sale, y guarda la elección para el próximo ejercicio. */
  readonly toggle: () => void;
}

/**
 * El modo de la posición montada en `host`. Al montar entra si la preferencia lo pide; salir con
 * Esc no la cambia, porque es la salida del ejercicio en curso y no una elección sobre el próximo.
 */
export function useFullScreen(host: RefObject<HTMLElement | null>): FullScreenMode {
  const [available] = useState(fullScreenAvailable);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const onChange = () => setActive(host.current !== null && document.fullscreenElement === host.current);
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [host]);

  // Una vez por posición: el ejercicio que comienza en pantalla completa.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !available || !storedFullScreen()) return;
    asked.current = true;
    // Sin activación vigente el navegador la rechaza y lo advierte en la consola: no se pide. Uno
    // que no informa la activación (`undefined`) se prueba igual.
    if (navigator.userActivation?.isActive === false) return;
    request(host.current);
  }, [available, host]);

  const toggle = useCallback(() => {
    const entering = document.fullscreenElement === null;
    storeFullScreen(entering);
    if (entering) request(host.current);
    // Salir no puede fallar, pero el navegador rechaza la promesa si ya no estaba.
    else void document.exitFullscreen().catch(() => undefined);
  }, [host]);

  return { available, active, toggle };
}

/** El rechazo (sin gesto del usuario, o el usuario que lo niega) no es un error de la aplicación. */
function request(element: HTMLElement | null): void {
  if (element !== null) void element.requestFullscreen().catch(() => undefined);
}
