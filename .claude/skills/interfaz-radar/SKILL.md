---
name: interfaz-radar
description: Sistema visual y convenciones de interfaz del simulador radar. Usar al crear o modificar cualquier pantalla, componente, estilo o el dibujo del scope (packages/scope, apps/radar). Tiene prioridad sobre la skill genérica frontend-design.
---

# Interfaz del simulador radar

El radar es de la misma familia visual que ATCsimS: mismos tokens base (`tokens.css` copiado de
ATCsimS), misma tipografía y misma marca. Se agrega un tercer mundo, el **scope**. La skill
`frontend-design` sirve para el proceso y los textos; en lo que contradiga este archivo, manda
este archivo.

## Tres mundos visuales

| Mundo | Qué incluye | Reglas |
|---|---|---|
| **Scope** | Presentación radar, etiquetas, mapa de video, herramientas de medición | Siempre oscuro, no cambia con el tema del sistema: así es una posición radar. Fondo casi negro, mapa de video tenue, blancos y etiquetas legibles. Tokens `--scope-*`. |
| **Chrome** | Paneles, listas de planes de vuelo, puesto de instructor, configuración | Sigue el tema claro u oscuro, igual que ATCsimS. `--font-ui` para texto, `--font-data` para datos. |
| **Papel** | Si se imprimen strips o informes | Igual que en ATCsimS. |

Referencia de experiencia: atcradarsimulator.com (scope oscuro, interacción directa sobre la
etiqueta, poca interfaz alrededor). Referencia de comportamiento: una posición APP real; ante duda,
manda el realismo operacional.

## Scope

- Se dibuja con PixiJS en `packages/scope`, que recibe pistas, planes y alertas ya calculados: no
  contiene lógica de dominio ni lee el estado real del motor.
- **Símbolos distinguibles sin color** (también para daltonismo), según `docs/REQUISITOS.md` CU-04:
  PSR solo, SSR solo y pista combinada con formas distintas. El color refuerza, no reemplaza.
- Estela (1–5 posiciones) y vector de velocidad configurables.
- Etiquetas: datos de sensor y datos del FDP diferenciados visualmente (por ejemplo, nivel
  reportado frente a nivel autorizado); discrepancia de nivel resaltada. Arrastrables, sin tapar el
  blanco.
- Símbolos (D-09): aspa × el primario solo, cuadrado el secundario solo, cuadrado cruzado por el
  aspa la combinada y rombo la pista en memoria. La leyenda los dibuja con el mismo trazo.
- IDENT (SPI): el símbolo pulsa en `--scope-ident` (rojo) mientras dura, con la curva de
  `packages/scope/src/pulse.ts`: un pulso suave, no un parpadeo, para no confundirse con una alerta.
  Es la única animación del scope; con «reducir movimiento» el rojo queda fijo.
- Colores con significado fijo en el scope: alerta (STCA, MSAW) en rojo parpadeante con aviso
  textual; advertencia en ámbar; transferencia entrante/saliente con su propio token. Nunca el rojo
  para decorar.
- Zoom y pan fluidos a 60 fps con cientos de elementos; rótulos que no se encimen al alejar.
- Medición de rumbo y distancia (BRL) siempre disponible.
- Advertencia visible y permanente: «Herramienta de instrucción — no apto para uso operacional».

## Color y tipografía

- Solo tokens; nunca un color fijo, ni en CSS ni en el código PixiJS (que lee los tokens al iniciar).
- Indicativos, niveles, velocidades, rumbos, códigos SSR y distancias en `--font-data` con números
  tabulares. Unidades visibles: NM, ft, kt, FL, °.

## Estructura de la aplicación

- CSS Modules: un `.module.css` por componente o ruta, junto al `.tsx`.
- Rutas (con `HashRouter`, como ATCsimS): `#/datos`, `#/individual`, `#/controlador`,
  `#/pseudopiloto`, `#/instructor`, más `#/repeticion` en la etapa 3.
- El scope y el audio (voz) se cargan bajo demanda con `import()` dinámico.

## Idioma

- Interfaz y fraseología con i18next: español por defecto, inglés opcional. Ningún texto visible
  escrito directamente en un componente.
- Vocabulario del controlador: pista, blanco, etiqueta, squawk, nivel, rumbo, vector, transferencia.

## Calidad mínima

- Chrome probado en tema claro y oscuro; scope probado en las resoluciones de una sala de
  instrucción (1920×1080) y en un portátil (1366×768).
- Foco visible en todo control; atajos de teclado para las instrucciones frecuentes.
- Contraste de texto de al menos 4.5:1, también en el scope.
- Si el motor tuvo que suponer un dato o falta información para dibujar algo, se muestra; nunca se
  oculta.
