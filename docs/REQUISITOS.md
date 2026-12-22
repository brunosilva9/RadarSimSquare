# Documento de requerimientos, casos de uso y stack tecnológico

## Simulador de Control de Tránsito Aéreo con vigilancia radar primaria y secundaria (PSR/SSR)

**Proyecto:** Simulador radar ATC para formación y entrenamiento (*RadarSimSquare*)\
**Proyecto hermano:** [ATCsimS](https://github.com/brunosilva9/ATCsimS) — simulador didáctico de fichas de progreso y horas de paso\
**Escenario principal:** Área de Control Terminal de Santiago (TMA Santiago), Chile — SCEL\
**Plataforma objetivo:** Aplicación web accesible desde computadores personales\
**Versión del documento:** 0.4 — 2026-12-08 (contrasta las secciones 16, 17 y 21 con el código de ATCsimS y con Firestore; agrega requisitos no funcionales, reglas de determinismo entre navegadores y decisiones D-07 a D-09). El plan de desarrollo está en [PLAN.md](PLAN.md).

> **Finalidad exclusivamente formativa.** Este simulador no es un sistema certificado para
> prestar servicios de tránsito aéreo y sus datos no son aptos para la navegación.

### Cómo leer este documento

| Parte | Secciones | Origen |
|---|---|---|
| Requerimientos funcionales y casos de uso | 1 a 14 | Documento de la contraparte ATC (sin cambios de fondo; solo formato) |
| Relación con ATCsimS, stack, entidades, voz, arquitectura, datos y requisitos no funcionales | 15 a 25 | Agregado para el desarrollo |

---

## 1. Objetivo general

Diseñar e implementar un simulador interactivo de control de tránsito aéreo basado en vigilancia
radar primaria (PSR) y secundaria (SSR), que permita reproducir las funciones esenciales de un
sistema RDP/FDP, integrando la presentación radar, gestión de planes de vuelo electrónicos,
etiquetas radar, herramientas de control y alertas de seguridad, para apoyar la formación,
entrenamiento y evaluación de controladores de tránsito aéreo.

El simulador deberá reproducir, con fines de instrucción, un entorno de trabajo similar al de una
dependencia de control de aproximación radar, utilizando como escenario principal el TMA Santiago
de Chile.

La experiencia de uso toma como referencia simuladores de aproximación tipo
*ATC Radar Simulator* (atcradarsimulator.com): pantalla radar oscura sobre aeropuertos reales,
interacción directa sobre etiquetas y comunicaciones con voz. A diferencia de esos juegos, este
simulador reproduce el procesamiento RDP/FDP y la operación del TMA Santiago.

## 2. Componentes fundamentales

1. **RDP (Radar Data Processor):** procesamiento, presentación, asociación y seguimiento de los
   datos provenientes de los radares primario y secundario.
2. **FDP (Flight Data Processor):** gestión de los planes de vuelo, progresión de los vuelos y
   procesamiento de la información aeronáutica asociada.
3. **HMI (Human Machine Interface):** interfaz de interacción del controlador con la presentación
   radar, etiquetas, planes de vuelo, herramientas de control y alertas.

## 3. Características generales del simulador

El sistema deberá:

- Ser accesible desde cualquier computador personal mediante un navegador web, sin requerir
  instalaciones complejas.
- Funcionar en navegadores modernos, tales como Chrome, Edge y Firefox.
- Disponer de una interfaz gráfica que reproduzca una presentación radar de control de aproximación.
- Utilizar como escenario geográfico principal el TMA Santiago de Chile, incluyendo el aeropuerto
  Arturo Merino Benítez (SCEL), aeródromos relevantes, radioayudas, puntos de notificación,
  aerovías, rutas ATS, SID, STAR y procedimientos de aproximación.
- Permitir la configuración de escenarios de tránsito aéreo, condiciones meteorológicas y
  situaciones operacionales.
- Integrar las funciones de procesamiento de datos radar (RDP) y procesamiento de datos de planes
  de vuelo (FDP).
- Permitir la utilización simultánea de puestos de controlador, pseudopiloto e instructor.
- Disponer de herramientas para crear, modificar, guardar, ejecutar y reproducir ejercicios de
  simulación.
- Comunicaciones con voz sintética en **español** por defecto, con opción de **inglés** (ver §19).

## 4. Actores del sistema

| Actor | Función principal |
|---|---|
| Controlador ATC | Interactúa con el tránsito y gestiona las aeronaves. |
| Pseudopiloto | Ejecuta las instrucciones del controlador y modifica la trayectoria de las aeronaves. |
| Instructor | Configura, supervisa y evalúa los ejercicios. |
| Administrador | Gestiona usuarios, escenarios, parámetros y configuraciones. |

Los roles son los mismos de ATCsimS (`admin`, `instructor`) más dos nuevos: `pseudopiloto` y
`alumno` (ver §17.4).

---

# 5. Casos de uso principales

Los casos de uso se identifican mediante códigos para facilitar su priorización, desarrollo,
trazabilidad y validación. La §22 asigna cada uno a un módulo del código.

## CU-01. Visualización de la presentación radar

**Descripción:** El sistema deberá proporcionar una presentación radar interactiva que represente
el espacio aéreo del TMA Santiago.

**Requerimientos funcionales:**

- Mostrar una representación geográfica del espacio aéreo, con posibilidad de acercamiento y
  alejamiento (Zoom In/Zoom Out).
- Permitir desplazamiento de la presentación (Pan).
- Incorporar límites del TMA, sectores de control, aeropuertos, radioayudas, puntos de
  notificación, rutas ATS, aerovías, SID, STAR y procedimientos de aproximación.
- Permitir activar y desactivar capas de información geográfica.
- Permitir seleccionar escalas de presentación radar.
- Incorporar líneas de rumbo y distancia (Bearing and Distance).
- Permitir medir distancias entre aeronaves y puntos geográficos.
- Mostrar información de identificación, nivel, velocidad, rumbo y otros datos asociados a las
  aeronaves.

## CU-02. Simulación de radar primario (PSR)

**Descripción:** El sistema deberá simular la detección de aeronaves mediante radar primario,
representando los ecos generados por la reflexión de las ondas electromagnéticas sobre la
estructura de las aeronaves.

**Requerimientos funcionales:**

- Generar blancos radar primarios independientes de la información del transpondedor.
- Representar gráficamente los ecos primarios mediante un símbolo claramente diferenciado de los
  símbolos SSR.
- Permitir configurar el alcance y las características de cobertura del radar.
- Simular la actualización periódica de los blancos conforme al intervalo de exploración
  configurado.
- Permitir simular pérdida de detección, interferencias, ruido y ecos espurios.
- Permitir que una aeronave sea detectada por PSR sin disponer de información SSR.
- Permitir que el controlador identifique y siga un blanco primario mediante las herramientas
  disponibles para identificación radar.

## CU-03. Simulación de radar secundario (SSR)

**Descripción:** El sistema deberá simular la detección de aeronaves mediante radar secundario,
reproduciendo las respuestas de los transpondedores.

**Requerimientos funcionales:**

- Simular respuestas SSR en los modos A, C y S.
- Permitir la asignación y modificación de códigos SSR.
- Permitir que el pseudopiloto cambie el código SSR asignado a una aeronave.
- Simular la transmisión de identificación de aeronave (Aircraft Identification), cuando
  corresponda.
- Representar la información de altitud derivada del transpondedor en modo C o S.
- Simular condiciones de pérdida de respuesta SSR.
- Permitir la presentación de blancos SSR sin detección PSR.
- Permitir simular respuestas duplicadas de códigos SSR (Duplicate Codes).
- Diferenciar gráficamente los blancos SSR de los blancos PSR.

## CU-04. Integración y asociación de información PSR/SSR

**Prioridad:** Crítica.

**Descripción:** El RDP deberá integrar los datos provenientes de los sensores primario y
secundario, permitiendo identificar y diferenciar los blancos detectados por cada sistema.

| Tipo de detección | Representación esperada |
|---|---|
| PSR únicamente | Símbolo de blanco primario. |
| SSR únicamente | Símbolo de blanco secundario. |
| PSR + SSR | Símbolo de pista combinada o fusionada. |

**Requerimientos funcionales:**

- Permitir la asociación automática de blancos PSR y SSR correspondientes a una misma aeronave.
- Permitir la asociación y desasociación manual de blancos.
- Mantener la identificación del blanco cuando se produzcan variaciones temporales en la detección.
- Evitar la duplicación de pistas cuando los sensores detecten una misma aeronave.
- Permitir visualizar el origen de la información radar.
- Mantener la continuidad de la pista radar durante la transición entre condiciones de detección.
- Permitir simular la pérdida de uno de los sensores sin que necesariamente desaparezca la pista si
  el otro sensor continúa detectando la aeronave.

**Criterio de aceptación:** El controlador deberá poder distinguir visualmente una aeronave
detectada exclusivamente por PSR, exclusivamente por SSR y aquella detectada simultáneamente por
ambos sensores.

## CU-05. Gestión de pistas radar (Radar Tracking)

**Descripción:** El sistema deberá realizar el seguimiento de las aeronaves detectadas, generando
pistas radar y manteniendo información de su evolución.

**Requerimientos funcionales:**

- Generar una pista radar asociada a cada aeronave detectada.
- Incorporar historial de posiciones (History Trail) configurable entre 1 y 5 posiciones.
- Permitir activar y desactivar el historial.
- Incorporar vector de velocidad o vector de proyección.
- Permitir configurar la longitud temporal del vector.
- Actualizar automáticamente la posición de las aeronaves.
- Mantener la identificación de las pistas radar.
- Permitir la selección individual de cada blanco.
- Incorporar indicación de calidad o estado de la pista radar.
- Simular pérdida de pista, adquisición de pista y recuperación de pista.

## CU-06. Gestión de etiquetas radar (Radar Labels)

**Descripción:** El sistema deberá permitir la interacción directa del controlador con las
etiquetas asociadas a las pistas radar.

**Requerimientos funcionales:**

- Mostrar etiquetas radar asociadas a cada aeronave.
- Permitir seleccionar, desplazar y reorganizar las etiquetas para evitar superposiciones.
- Permitir modificar el formato y contenido de las etiquetas.
- Mostrar, según configuración, los siguientes datos:
  - Identificación de la aeronave.
  - Código SSR.
  - Nivel de vuelo o altitud.
  - Velocidad respecto al suelo o velocidad seleccionada para presentación.
  - Rumbo magnético o verdadero, según configuración.
  - Nivel autorizado.
  - Próximo punto de notificación.
  - Información de destino.
  - Estado de coordinación o transferencia.
- Diferenciar la información obtenida directamente de los sensores de aquella proveniente del FDP.
- Incorporar indicaciones visuales de discrepancia entre nivel autorizado y nivel reportado.
- Permitir asociar una etiqueta de plan de vuelo con una pista radar.
- Permitir recuperar la información completa de una aeronave mediante la selección de su etiqueta.

## CU-07. Gestión de planes de vuelo electrónicos (FDP)

**Descripción:** El sistema deberá incorporar un procesador de datos de planes de vuelo que
permita gestionar información de vuelo y asociarla con las pistas radar.

**Requerimientos funcionales:**

- Crear, modificar, consultar y eliminar planes de vuelo electrónicos.
- Incorporar información de los campos correspondientes al formato de plan de vuelo OACI (FPL).
- Permitir ingresar identificación de aeronave, tipo, reglas de vuelo, aeródromo de salida,
  destino, ruta, nivel de vuelo, velocidad y otros datos relevantes.
- Mostrar una lista de planes de vuelo activos.
- Permitir correlacionar automáticamente los datos del plan de vuelo con las pistas radar.
- Permitir asociación manual cuando no exista correlación automática.
- Mostrar la progresión del vuelo y sus puntos de notificación.
- Permitir modificar la ruta autorizada.
- Registrar los cambios realizados por el controlador.
- Permitir visualizar los planes de vuelo pendientes, activos, transferidos y finalizados.
- Incorporar alertas ante discrepancias entre la ruta del plan de vuelo y la trayectoria observada.

## CU-08. Interacción entre FDP y RDP

**Descripción:** El sistema deberá integrar los datos de vuelo proporcionados por el FDP con las
pistas radar generadas por el RDP.

**Requerimientos funcionales:**

- Asociar automáticamente las pistas radar con los planes de vuelo.
- Presentar los datos del plan de vuelo en las etiquetas radar.
- Actualizar la información de las etiquetas cuando se modifique el plan de vuelo.
- Permitir identificar aeronaves no correlacionadas.
- Permitir identificar pistas radar sin plan de vuelo asociado.
- Detectar discrepancias entre información radar y datos del plan de vuelo.
- Mantener la continuidad de la información cuando se realice una transferencia entre dependencias.

## CU-09. Control de rumbo y guía vectorial radar

**Descripción:** El sistema deberá permitir que el controlador modifique la trayectoria de las
aeronaves mediante instrucciones de rumbo.

**Requerimientos funcionales:**

- Seleccionar una aeronave mediante su símbolo o etiqueta radar.
- Ingresar un rumbo asignado utilizando una guía vectorial radar.
- Modificar el rumbo mediante selección gráfica o ingreso numérico.
- Mostrar gráficamente el rumbo asignado.
- Permitir que el controlador seleccione rumbos hacia puntos geográficos específicos.
- Simular la respuesta de la aeronave a las instrucciones de cambio de rumbo.
- Permitir configurar el régimen de viraje de las aeronaves.
- Mostrar la trayectoria proyectada después de la modificación del rumbo.
- Permitir instrucciones de viraje a la izquierda o derecha.
- Permitir establecer restricciones o condiciones para la ejecución de los vectores.

**Criterio de aceptación:** Al asignar un nuevo rumbo, la aeronave deberá modificar
progresivamente su trayectoria, respetando los parámetros de performance establecidos para el
modelo de vuelo.

## CU-10. Autorizaciones de control de tránsito aéreo

**Descripción:** El sistema deberá permitir al controlador emitir instrucciones y autorizaciones
que modifiquen el perfil vertical y horizontal de las aeronaves.

**Requerimientos funcionales:**

- Autorizar ascensos a niveles superiores.
- Autorizar descensos a niveles inferiores.
- Asignar niveles de vuelo específicos.
- Asignar rumbos.
- Autorizar rutas directas hacia puntos de notificación (Direct To).
- Autorizar cambios de ruta.
- Autorizar procedimientos SID y STAR.
- Autorizar aproximaciones instrumentales.
- Permitir asignar velocidades.
- Permitir establecer restricciones de nivel y velocidad.
- Permitir mantener una aeronave en un nivel determinado.
- Permitir que el pseudopiloto acepte y ejecute las instrucciones recibidas.
- Actualizar la trayectoria y los datos de vuelo conforme a las autorizaciones.

El sistema deberá distinguir entre:

- **Nivel autorizado:** nivel asignado por el controlador.
- **Nivel reportado:** nivel obtenido mediante la información SSR.
- **Nivel que mantiene la aeronave:** estado real de la aeronave dentro del modelo de simulación.

Esta diferenciación es fundamental para simular situaciones de incumplimiento de instrucciones ATC.

## CU-11. Transferencia de control (Handover)

**Descripción:** El sistema deberá permitir realizar transferencias de identificación,
comunicaciones y control entre posiciones o sectores de control.

**Requerimientos funcionales:**

- Permitir seleccionar una aeronave para iniciar el proceso de transferencia.
- Mostrar la dependencia o sector al cual será transferida.
- Permitir transferir la identificación radar.
- Permitir realizar la coordinación previa a la transferencia.
- Incorporar indicaciones visuales del estado de la transferencia.
- Permitir aceptar o rechazar una transferencia desde el puesto receptor.
- Mantener la información de la etiqueta y del plan de vuelo durante la transferencia.
- Permitir simular transferencias entre sectores del TMA Santiago.
- Permitir configurar transferencia automática o manual de acuerdo con los parámetros del ejercicio.

## CU-12. Redes de seguridad (Safety Nets)

**Prioridad:** Crítica.

**Descripción:** El sistema deberá incorporar funciones de seguridad que permitan identificar
situaciones potencialmente peligrosas y generar alertas visuales y, opcionalmente, sonoras.

### CU-12.1. STCA (Short Term Conflict Alert)

- Detectar situaciones de proximidad potencialmente peligrosa entre aeronaves.
- Generar alertas cuando se prevea una pérdida de separación.
- Considerar separación horizontal y vertical.
- Permitir configurar los parámetros de activación.
- Permitir establecer anticipación de las alertas.
- Mostrar gráficamente las aeronaves involucradas.
- Identificar las alertas activas y las ya resueltas.
- Evitar alertas innecesarias mediante parámetros configurables.

### CU-12.2. MSAW (Minimum Safe Altitude Warning)

- Detectar aeronaves que se aproximen a terrenos u obstáculos a altitudes potencialmente peligrosas.
- Incorporar un modelo digital de elevación del terreno.
- Incorporar obstáculos relevantes para la simulación.
- Permitir establecer altitudes mínimas de seguridad por área.
- Generar alertas visuales y sonoras.
- Mostrar la aeronave involucrada y la condición que origina la alerta.

### CU-12.3. Alerta de desviación de ruta (Route Deviation Alert)

- Comparar la trayectoria real de la aeronave con la ruta autorizada.
- Detectar desviaciones significativas.
- Generar alertas cuando la aeronave se aleje de su trayectoria autorizada.
- Permitir configurar tolerancias de desviación.
- Diferenciar desviaciones autorizadas de aquellas no autorizadas.

### CU-12.4. Alerta de discrepancia de nivel (Cleared Level Deviation)

- Comparar el nivel autorizado con el nivel reportado por la aeronave.
- Detectar ascensos o descensos no autorizados.
- Generar alertas cuando exista una discrepancia superior a los parámetros establecidos.
- Identificar aeronaves que no cumplen las restricciones verticales.
- Permitir configurar tolerancias y tiempos de activación.

### CU-12.5. Otras redes de seguridad recomendadas

- **APW (Area Proximity Warning):** alerta por proximidad o ingreso no autorizado a áreas
  restringidas o sectores definidos.
- **Duplicate SSR Code Alert:** detección de aeronaves que utilizan simultáneamente el mismo código SSR.
- **STCA predictivo:** identificación anticipada de conflictos según las trayectorias proyectadas.
- **Alerta de aproximación a altitud mínima:** advertencia ante aproximación a altitudes mínimas de
  sector o procedimientos.
- **Alerta de pérdida de pista:** advertencia de pérdida de información de seguimiento radar.

Las alertas deberán ser configurables por el instructor y sus parámetros podrán modificarse según
el objetivo pedagógico del ejercicio.

## CU-13. Simulación de trayectoria y performance de aeronaves

**Descripción:** El simulador deberá contar con un modelo de movimiento de aeronaves que permita
representar de forma realista la respuesta a las instrucciones ATC.

**Requerimientos funcionales:**

- Incorporar diferentes tipos de aeronaves.
- Permitir definir velocidades, regímenes de ascenso y descenso.
- Simular cambios de rumbo y virajes.
- Simular aceleraciones y desaceleraciones.
- Permitir configurar velocidades máximas y mínimas.
- Simular trayectorias horizontales y verticales.
- Permitir establecer velocidades de ascenso y descenso.
- Incorporar modelos diferenciados de performance según el tipo de aeronave.
- Permitir que las aeronaves respondan a instrucciones del controlador de acuerdo con su performance.

## CU-14. Simulación de comunicaciones ATC

**Descripción:** El sistema deberá permitir reproducir las comunicaciones entre el controlador y
los pilotos.

**Requerimientos funcionales:**

- Incorporar un panel de comunicaciones.
- Permitir enviar instrucciones mediante mensajes de texto.
- Permitir seleccionar frases normalizadas de radiotelefonía.
- Permitir que el pseudopiloto responda a las instrucciones.
- Registrar las instrucciones emitidas y las respuestas recibidas.
- Permitir incorporar comunicaciones de coordinación entre dependencias.
- Como funcionalidad avanzada, permitir comunicaciones de voz mediante micrófono y audio.
- *(Agregado)* Colacionar (read-back) de pilotos simulados con voz sintética en español o inglés,
  con efecto de radio VHF (ver §19).

## CU-15. Puesto de pseudopiloto

**Descripción:** El sistema deberá disponer de una interfaz independiente para que un operador
pueda controlar las aeronaves simuladas.

**Requerimientos funcionales:**

- Visualizar las aeronaves bajo su responsabilidad.
- Recibir instrucciones del controlador.
- Cambiar códigos SSR.
- Modificar rumbos, velocidades y niveles de vuelo.
- Ejecutar instrucciones de ascenso, descenso y cambios de ruta.
- Simular el cumplimiento o incumplimiento de instrucciones.
- Generar situaciones anormales o de contingencia.
- Permitir controlar múltiples aeronaves simultáneamente.
- *(Agregado)* Modo **piloto automático**: sin pseudopiloto humano, las aeronaves acatan y colacionan
  solas (modo de práctica individual, estilo atcradarsimulator).

## CU-16. Puesto de instructor y administración de ejercicios

**Descripción:** El sistema deberá proporcionar herramientas para crear, configurar y controlar
ejercicios de entrenamiento.

**Requerimientos funcionales:**

- Crear escenarios de tránsito aéreo.
- Incorporar aeronaves y planes de vuelo.
- Configurar horarios y secuencias de ingreso de aeronaves.
- Definir niveles, velocidades, rutas y puntos de entrada y salida.
- Incorporar situaciones de conflicto.
- Generar fallas de radar PSR y SSR.
- Generar pérdida de comunicaciones.
- Simular cambios de código SSR.
- Insertar aeronaves sin plan de vuelo.
- Generar situaciones de emergencia.
- Pausar, reiniciar y acelerar el ejercicio.
- Permitir modificar el escenario durante su ejecución.
- Registrar las acciones del controlador.
- *(Agregado)* Importar un ejercicio del banco de ATCsimS (`scenarios`) como punto de partida (ver §18).

## CU-17. Registro, reproducción y evaluación del ejercicio

**Descripción:** El sistema deberá disponer de herramientas para revisar el desarrollo de los
ejercicios y evaluar el desempeño de los alumnos.

**Requerimientos funcionales:**

- Registrar todas las instrucciones emitidas por el controlador.
- Registrar cambios de rumbo, nivel, velocidad y ruta.
- Registrar transferencias realizadas.
- Registrar las alertas generadas por las redes de seguridad.
- Almacenar la evolución de las pistas radar.
- Permitir reproducir un ejercicio desde su inicio.
- Permitir avanzar y retroceder en la reproducción.
- Permitir consultar el historial de cada aeronave.
- Generar informes de desempeño.
- Identificar errores operacionales y situaciones de pérdida de separación.
- Permitir comparar las acciones del alumno con los objetivos establecidos para el ejercicio.

---

# 6. Requerimientos adicionales recomendados

| Funcionalidad | Aplicación en el simulador |
|---|---|
| Filtros de presentación radar | Seleccionar qué información se visualiza en pantalla. |
| Filtros de códigos SSR | Mostrar u ocultar determinados códigos o categorías de tránsito. |
| Identificación radar | Simular procedimientos de identificación mediante SSR, PSR y otros métodos. |
| Correlación automática | Asociar pistas radar con planes de vuelo. |
| Función IDENT | Simular la identificación del blanco mediante transpondedor. |
| Función SPI | Representar la condición de identificación especial del transpondedor. |
| Control de velocidad | Asignar velocidades y restricciones de velocidad. |
| Herramientas de separación radar | Incorporar medición de distancia y herramientas de separación. |
| Áreas de responsabilidad | Definir sectores, límites y transferencias. |
| Alertas de coordinación | Advertir sobre transferencias pendientes o no aceptadas. |
| Meteorología | Incorporar información meteorológica básica. |
| Condiciones de baja visibilidad | Crear escenarios con condiciones meteorológicas adversas. |
| Emergencias | Simular fallas de comunicaciones, emergencias y solicitudes de prioridad. |
| Modo instructor | Permitir intervenir en tiempo real sobre el escenario. |

---

# 7. Requerimientos técnicos y tecnológicos

## 7.1. Arquitectura de funcionamiento

- Aplicación basada en tecnología web.
- Acceso mediante navegadores modernos (Chrome, Edge y Firefox).
- No requerir instalación de programas especializados en el computador del alumno.
- Procesamiento centralizado o distribuido de la simulación.
- Comunicación en tiempo real entre los puestos de controlador, pseudopiloto e instructor.
- Almacenamiento de escenarios, planes de vuelo y registros de ejercicios.
- Capacidad de funcionamiento en red local o mediante Internet.
- Interfaz adaptable a diferentes resoluciones de pantalla.

La solución concreta está en §20.

## 7.2. Capacidad de operación simultánea

El simulador debería admitir, como mínimo, los siguientes puestos:

1. **Servidor central de simulación:** procesamiento RDP/FDP, base de datos y motor de simulación.
2. **Puesto de controlador:** presentación radar y herramientas de control.
3. **Puesto de pseudopiloto:** control de aeronaves y ejecución de instrucciones.
4. **Puesto de instructor:** gestión, supervisión y evaluación de ejercicios.

La arquitectura deberá permitir agregar posteriormente otros puestos de controlador, por ejemplo,
un segundo sector de aproximación, una posición de control de área o una posición de coordinación.

## 7.3. Configuración de parámetros de simulación

El instructor deberá poder configurar:

- Velocidad de simulación: tiempo real, acelerado y pausado.
- Intervalo de actualización de los datos radar.
- Alcance de los sensores PSR y SSR.
- Parámetros de cobertura de los sensores.
- Número de posiciones de historial radar.
- Longitud del vector de velocidad.
- Parámetros de las redes de seguridad.
- Tipos de aeronaves y sus características de performance.
- Cantidad de aeronaves simultáneas.
- Densidad y complejidad del tránsito.
- *(Agregado)* Idioma de las comunicaciones (español / inglés) y voz sintética activada o no.

---

# 8. Requerimientos específicos del escenario TMA Santiago

El escenario deberá representar el entorno operacional del Área de Control Terminal de Santiago,
considerando:

- Aeropuerto Arturo Merino Benítez (SCEL).
- Límites y sectores del TMA Santiago.
- Aeródromos y puntos de notificación relevantes.
- Radioayudas y ayudas para la navegación.
- Rutas ATS y aerovías.
- Procedimientos SID y STAR.
- Procedimientos de aproximación instrumental.
- Rutas de llegada y salida.
- Espacio aéreo controlado y áreas de uso especial.
- Terreno y obstáculos relevantes para las funciones MSAW.

**Fuente de información:** documentación aeronáutica oficial vigente de la DGAC Chile,
particularmente la AIP Chile y sus cartas aeronáuticas aplicables. El mecanismo de actualización
ya existe: la base de navegación se edita en el panel `/admin` de ATCsimS y ambos proyectos la
leen desde la misma base (ver §16). Lo que falta cargar está en §21.

---

# 9. Casos de uso de escenarios operacionales para entrenamiento

| Código | Escenario de entrenamiento | Objetivo |
|---|---|---|
| EO-01 | Tránsito detectado exclusivamente por PSR | Identificación y seguimiento de blancos primarios. |
| EO-02 | Tránsito detectado exclusivamente por SSR | Identificación mediante información del transpondedor. |
| EO-03 | Detección simultánea PSR/SSR | Asociación y correlación de pistas. |
| EO-04 | Cambio de código SSR | Reconocimiento y actualización de identificación. |
| EO-05 | Pérdida de cobertura SSR | Continuidad del seguimiento mediante PSR. |
| EO-06 | Pérdida de cobertura PSR | Continuidad del seguimiento mediante SSR. |
| EO-07 | Conflicto entre aeronaves | Resolución mediante guía vectorial radar. |
| EO-08 | Desviación de nivel autorizado | Detección y resolución de discrepancias verticales. |
| EO-09 | Desviación de ruta | Detección y corrección de desviaciones. |
| EO-10 | Transferencia entre sectores | Aplicación del procedimiento de handover. |
| EO-11 | Aproximación radar | Vectorización, secuenciamiento y autorización de aproximación. |
| EO-12 | Activación STCA | Reconocimiento y resolución de conflictos. |
| EO-13 | Activación MSAW | Reconocimiento de riesgo de proximidad con el terreno. |
| EO-14 | Aeronave sin plan de vuelo | Identificación y tratamiento de tránsito no correlacionado. |
| EO-15 | Emergencia en vuelo | Gestión de prioridades y coordinación operacional. |
| EO-16 | Tránsito de alta densidad | Gestión de carga de trabajo y secuenciamiento. |

Estos escenarios permitirían utilizar el mismo simulador en diferentes cursos de formación inicial,
habilitación, actualización y entrenamiento recurrente.

---

# 10. Requerimientos de aceptación del producto

El producto debería demostrar, como mínimo, que:

1. Una aeronave puede aparecer en pantalla mediante detección PSR sin información SSR.
2. Una aeronave puede aparecer mediante detección SSR sin detección PSR.
3. Una aeronave detectada por ambos sensores puede ser presentada como una única pista combinada.
4. El controlador puede cambiar el código SSR y observar la actualización correspondiente.
5. El controlador puede modificar rumbos mediante guía vectorial.
6. Las aeronaves pueden ejecutar instrucciones de ascenso y descenso.
7. El sistema puede correlacionar planes de vuelo con pistas radar.
8. El controlador puede visualizar y modificar etiquetas radar.
9. El sistema puede ejecutar transferencias de control.
10. Las redes de seguridad pueden detectar y advertir situaciones de conflicto.
11. El instructor puede generar escenarios y modificar sus condiciones.
12. El sistema puede registrar y reproducir los ejercicios.

Cada criterio se automatiza como prueba (Vitest) contra el motor, sin interfaz, igual que ATCsimS
prueba su motor contra los números de las planillas.

---

# 11. Priorización recomendada para el desarrollo

## Etapa 1 — Imprescindible: simulador radar funcional básico

- Presentación radar TMA Santiago.
- Simulación PSR y SSR.
- Diferenciación de blancos.
- Asociación y seguimiento de pistas.
- History Trail y vectores.
- Etiquetas radar.
- FDP y planes de vuelo electrónicos.
- Cambio de códigos SSR.
- Vectorización, ascensos y descensos.
- Puesto básico de pseudopiloto.
- *(Agregado)* Comunicaciones por texto con colación por voz sintética en español (§19, nivel 1).

## Etapa 2 — Funcionalidades avanzadas: simulación operacional integrada

- Handover.
- Autorizaciones de rutas directas.
- SID, STAR y aproximaciones.
- STCA y MSAW.
- Desviaciones de ruta y nivel.
- Comunicaciones ATC.
- Múltiples puestos de trabajo.
- Configuración avanzada de escenarios.
- *(Agregado)* Voz en inglés y voces neuronales por piloto (§19, nivel 2).

## Etapa 3 — Desarrollo complementario: entrenamiento y evaluación avanzada

- Reproducción de ejercicios.
- Evaluación automática del desempeño.
- Análisis de separación.
- Registro de errores operacionales.
- Simulación de fallas de sensores.
- Gestión de fatiga y carga de trabajo como variables pedagógicas.
- Estadísticas e informes de entrenamiento.
- *(Agregado)* Instrucciones del controlador por micrófono (§19, nivel 3).

---

# 12. Consideraciones técnicas adicionales

## A. Realismo del procesamiento radar

No basta con dibujar aviones en una pantalla. El sistema debe generar datos de sensores, procesar
detecciones, correlacionarlas y mantener pistas. Es importante que el RDP tenga un motor de
seguimiento independiente del movimiento visual de las aeronaves. *(Se resuelve con la cadena de
§20.2: la pantalla nunca lee la posición verdadera del avión, solo pistas del RDP.)*

## B. Simulación de la cobertura radar

Se debería permitir configurar uno o más sensores PSR y SSR, sus ubicaciones, alcances y zonas de
cobertura, incluyendo zonas sin cobertura o con degradación de señal.

## C. Diferenciación entre datos observados y datos autorizados

El sistema debe separar claramente los datos obtenidos por vigilancia radar de los datos
provenientes del plan de vuelo y de las instrucciones impartidas por el controlador. Esto es
fundamental para reproducir discrepancias operacionales.

## D. Configuración del comportamiento de las aeronaves

Las aeronaves no deberían cambiar instantáneamente de rumbo, nivel o velocidad. Deben tener un
modelo de comportamiento que considere performance, inercia, régimen de viraje, ascenso y descenso.

## E. Seguridad y confiabilidad

Se debe considerar control de acceso, identificación de usuarios, respaldo de ejercicios y
protección de la información almacenada.

## F. Finalidad formativa

El simulador debe estar claramente identificado como una herramienta de instrucción y
entrenamiento, no como un sistema certificado para proporcionar servicios operacionales de
tránsito aéreo.

---

# 13. Requerimientos prioritarios desde la perspectiva de instrucción ATC

1. **Simulación real de PSR y SSR:** no solamente presentar símbolos diferentes, sino generar
   detecciones independientes, pérdida de cobertura, asociación y fusión de pistas.
2. **Interacción real RDP/FDP:** que el controlador pueda trabajar simultáneamente con información
   radar y planes de vuelo electrónicos, tal como sucede en una dependencia ATC.
3. **Etiquetas radar dinámicas:** que permitan visualizar información, cambiar códigos SSR, asignar
   niveles, modificar rumbos y ejecutar autorizaciones.
4. **Safety Nets funcionales:** que las alertas respondan a la evolución real de las aeronaves y no
   sean simplemente mensajes predeterminados.
5. **Arquitectura multipuesto:** que un instructor pueda crear un ejercicio, un pseudopiloto
   controlar las aeronaves y uno o varios alumnos trabajar en posiciones radar independientes.

Se recomienda que el desarrollo contemple desde el inicio la posibilidad de incorporar
posteriormente vigilancia ADS-B, además de PSR y SSR. *(Ver la interfaz `Sensor` en §20.2.)*

---

# 14. Matriz de requerimientos para el desarrollo

| Campo | Contenido |
|---|---|
| ID | Identificador único del requerimiento. |
| Módulo | RDP, FDP, HMI, Safety Nets, Instructor, etc. (los de §22). |
| Requerimiento | Funcionalidad que debe desarrollar el sistema. |
| Descripción | Comportamiento esperado. |
| Prioridad | Crítica, alta, media o baja. |
| Criterio de aceptación | Prueba que demuestra su cumplimiento. |
| Observaciones | Condiciones técnicas o pedagógicas. |

La matriz vive en `docs/BACKLOG.md` del repo nuevo, con el mismo formato de ATCsimS (ítems `N-xx`
con contexto, alcance, criterios de aceptación y decisiones pendientes).

---
---

# 15. Relación con ATCsimS

## 15.1. Qué es cada proyecto

| | ATCsimS | RadarSimSquare (este documento) |
|---|---|---|
| Qué simula | El ejercicio de papel: fichas de progreso, horas de paso, conflictos por punto | La posición radar APP: pantalla PSR/SSR, pistas, etiquetas, vectores |
| Tiempo | Discreto: horas de paso calculadas por fix (ETO) | Continuo: el avión se mueve cada fracción de segundo |
| Quién trabaja | Alumno solo, instructor corrige después | Controlador, pseudopiloto e instructor a la vez, en vivo |
| Repositorio | `brunosilva9/ATCsimS` | `brunosilva9/RadarSimSquare` |

## 15.2. Directrices del proyecto hermano

1. **Repositorio aparte**, con el mismo stack y las mismas convenciones de ATCsimS.
2. **Misma base de datos:** el mismo proyecto Firebase (Auth + Firestore). Un usuario entra a los
   dos con la misma cuenta y el mismo rol.
3. **Retroalimentación en los dos sentidos:** lo que se corrige en uno mejora el otro (§18).
4. **Centrado en SCEL / TMA Santiago.**
5. **Experiencia cercana a atcradarsimulator.com:** pantalla radar oscura, interacción sobre la
   etiqueta, ritmo de juego, voces. Es una referencia de género: no se reproducen su nombre, sus
   gráficos, sonidos, textos ni escenarios. Ante una duda de diseño, manda el realismo operacional
   de una posición APP.
6. **Voces sintéticas en español, con opción en inglés** (§19).

## 15.3. Reglas de convivencia

- **ATCsimS es dueño de la base de navegación.** El radar la lee y nunca la escribe. Si al radar le
  falta un dato (una coordenada, un umbral), se agrega desde `/admin` de ATCsimS.
- **Las reglas de Firestore (`firestore.rules`) viven en un solo lugar: el repo de ATCsimS.** Las
  colecciones nuevas del radar se declaran ahí, para que un deploy de un proyecto no pise las
  reglas del otro.
- **Los tipos compartidos viven en `@brunosilva9/atcsims-core`.** Un cambio de forma de una entidad
  compartida se hace en ATCsimS, se publica una versión nueva del paquete y el radar la actualiza.
- **Las colecciones propias del radar llevan prefijo `radar`** (`radarSessions`, `radarRuns`…), para
  que se distingan a simple vista en la consola de Firebase.

---

# 16. Stack tecnológico

## 16.1. Base: el mismo stack de ATCsimS

| Capa | Tecnología | Versión en ATCsimS | Uso en el radar |
|---|---|---|---|
| Lenguaje | TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | ^5.7 | Igual, mismo `tsconfig.base.json` |
| Runtime de herramientas | Node.js | ≥ 20 (migra a una LTS vigente en ATCsimS N-12) | Node 24 desde el inicio: Node 20 no tiene soporte desde abril de 2026 |
| Organización del repo | npm workspaces (`apps/*`, `packages/*`) | — | Igual (§16.3) |
| Build y servidor de desarrollo | Vite | ^6 | Igual, con `base: './'` |
| Interfaz | React + React Router | 19 / 7 | Igual, con `HashRouter`: GitHub Pages no reescribe rutas. Paneles, listas de planes de vuelo, puesto de instructor |
| Estado | zustand | ^5 | Igual. Estado de la HMI (selección, filtros, capas) |
| Estilos | CSS Modules + `styles/tokens.css` | — | Igual; se copian los tokens para que los dos se vean de la misma familia, más un tema oscuro de radar |
| Pruebas | Vitest | ^3 | Igual. Los 12 criterios de §10 como pruebas del motor |
| Autenticación | Firebase Auth (email y contraseña, cuentas creadas a mano) | firebase ^11 | **La misma instancia** |
| Base de datos | Cloud Firestore | firebase ^11 | **La misma base** (§17) |
| Enlaces para compartir | lz-string | ^1.5 | Igual, para compartir un escenario o una repetición por enlace |
| Publicación | GitHub Actions → GitHub Pages | — | Igual: no se publica nada que no pase typecheck y pruebas |

## 16.2. Paquetes compartidos

Publicados por ATCsimS en GitHub Packages:

| Paquete | Versión | Qué aporta al radar |
|---|---|---|
| `@brunosilva9/atcsims-core` | 0.3.0 | Tipos del dominio (`Fix`, `Procedure`, `ProcedureLeg`, `Runway`, `HoldingPattern`, `AircraftType`, `PerformanceTable`, `CategoryProfile`, `SeparationMinimum`, `Flight`, `Scenario`, `Weather`, `Instruction`) y, desde 0.3.0, los de las colecciones que el motor no calcula (`Radar`, `Aerodrome`, `Operator`, `Approach`, `SsrBlock`, `Tma`, `ControlUnit`), con los campos de vigilancia de ATCsimS N-13; performance por nivel, tipo y categoría (`groundSpeedAt`, `verticalRateAt`, `profileFor`, `speedRangeOf`, `aircraftSpeedCap`); nivel de transición por QNH (`transitionLevelFor`); mínimas radar **provisionales** de OACI (`PROVISIONAL_RADAR`, `PROVISIONAL_VERTICAL_FT`, pendientes de P-03 con ATC); generador de tránsito (`generateTraffic`); formato del enlace y del archivo del ejercicio (`decodePayload`, `parsePayload`) y receta del banco (`buildScenario`), desde 0.2.0; revisión de integridad (`checkIntegrity`). De geometría solo trae `distanceNm` (ortodrómica) |
| `@brunosilva9/atcsims-navdata` | 0.3.0 | Lista de exclusiones (`sanitize`), búsqueda de fixes y procedimientos y una copia de `data/*.json` para pruebas. Esa copia es anterior a las ediciones de `/admin` (107 fixes frente a 112 en Firestore): no sirve como base en ejecución |

Los tipos de radares, aeródromos, operadores, dependencias, aproximaciones y el documento `tma`
están en `core` desde 0.3.0 (ATCsimS N-14). El radar solo agrega en su capa de carga el ID de cada
sensor, el `rpn` de los radares que todavía no se guardan desde `/admin` y `airspaces`, que
ATCsimS no tiene (skill `base-compartida`).

Instalación (aunque los paquetes sean públicos, GitHub Packages pide un token para instalar):

```ini
# .npmrc del repo del radar (se commitea así, sin el token)
@brunosilva9:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

- En local: token personal con `read:packages` en la variable `NODE_AUTH_TOKEN`.
- En GitHub Actions: `NODE_AUTH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`. Los paquetes son públicos, así
  que probablemente no haga falta más; si la instalación falla en CI, se da acceso de lectura al
  repo del radar en la configuración de cada paquete (*Manage Actions access*).

**Qué no se reusa de `core`:** el motor de horas de paso (`eto`), la detección de conflictos por
punto (`conflicts`) y la corrección de pruebas (`exam`) son del ejercicio de fichas. El radar
necesita un motor de tiempo continuo propio (`packages/sim`). Sí se reusan sus tablas de
performance y sus mínimas, para que los dos proyectos no den números distintos para el mismo avión.

**Geometría:** `distanceNm` usa `Math.sin` y `Math.cos`, que pueden diferir en el último bit entre
motores de JavaScript (§20.3). El motor del radar necesita su propia geometría determinista sobre
un plano local, en `packages/sim`; no es una copia de `core`, porque resuelve otro requisito. La
geometría para mostrar (rumbo y distancia entre fixes en pantalla) puede venir de `core` cuando
ATCsimS agregue las funciones de su plan de mapa (ATCsimS N-05, PLAN_MAPA.md §8).

## 16.3. Estructura del repo del radar

```
atcsims-radar/
├── apps/
│   └── radar/            Vite + React: puestos de controlador, pseudopiloto e instructor
├── packages/
│   ├── sim/              Motor de vuelo en tiempo continuo (verdad del escenario). Sin dependencias de UI.
│   ├── rdp/              Sensores PSR/SSR(/ADS-B), plots, seguimiento, asociación, safety nets
│   ├── fdp/              Planes de vuelo FPL, estados, correlación con pistas, progresión
│   ├── session/          Une sim, rdp y fdp: reloj, registro de eventos, snapshots, rehecho y repetición
│   ├── comms/            Fraseología ES/EN, parser de instrucciones, TTS y efecto de radio
│   └── scope/            Dibujo de la pantalla radar (PixiJS), sin lógica de dominio
├── tools/                Preprocesado de terreno (MSAW), mapas de video, validaciones
└── docs/                 REQUISITOS (este documento), PLAN, BACKLOG, decisiones (ADR)
```

`sim`, `rdp`, `fdp` y `session` son TypeScript puro, sin navegador: corren igual en el navegador
del instructor o en un servidor Node (§20.3), y se prueban con Vitest sin abrir la interfaz.
`session` existe porque el *snapshot*, el rehecho ante un evento tardío y la repetición abarcan el
estado de las tres capas a la vez; dejarlo en la aplicación impediría probarlo sin interfaz.

`comms` se diseña desde el principio para poder publicarse aparte: fraseología en español es lo
que menos existe en código abierto.

## 16.4. Librerías nuevas que necesita el radar

| Necesidad | Elección | Alternativa | Comentario |
|---|---|---|---|
| Pantalla radar | **PixiJS v8** (WebGL) | Canvas 2D a mano | Cientos de blips, estelas y etiquetas a 60 fps; zoom/pan fluidos. |
| Fondo geográfico (opcional) | **MapLibre GL JS v5 + deck.gl** | Solo mapa de video vectorial | Es la misma elección del plan de mapa de ATCsimS (ATCsimS N-05), así se comparte el estilo. En una posición radar real basta el mapa de video, así que es opcional. |
| Mapa de video | **Natural Earth** (costa, límites) + polígonos del TMA y sectores desde Firestore | OpenStreetMap | Preprocesado en `tools/` a GeoJSON liviano. |
| Terreno para MSAW | **Copernicus DEM GLO-30** (o SRTM 30 m) recortado al TMA | — | Se preprocesa en `tools/` a una grilla de altitudes mínimas; el navegador no descarga el DEM. |
| Tiempo real multipuesto | **Simulación determinista + eventos por Firestore** (mismo proyecto) | Firebase Realtime Database, Colyseus en Node | Cada puesto calcula las posiciones; solo viajan las instrucciones. Ver §20.3. |
| Voz sintética (TTS) | **Web Speech API** (nivel 1) → **Piper en el navegador** (`piper-tts-web`) | Kokoro (`kokoro-js`) | §19. |
| Efecto de radio | **Web Audio API** (sin librería) | Tone.js | Filtro pasa-banda, distorsión, estática y squelch. |
| Reconocimiento de voz (etapa 3) | **Web Speech API** `SpeechRecognition` (`es-CL`, `en-US`) | **vosk-browser** (offline, gramática restringida) | §19. |
| Idiomas de la interfaz | **i18next + react-i18next** | — | Español por defecto, inglés opcional; la fraseología usa los mismos recursos. |
| Filtro de seguimiento | Filtro α-β propio en `rdp` | Kalman | No requiere librería. |
| Aleatoriedad reproducible | PRNG con semilla propio (por ejemplo, mulberry32) en `sim` | — | Ruido radar, ecos falsos y fallas salen de la semilla del ejercicio: mismo ejercicio, mismo resultado (§20.3). |
| Matemática determinista | Funciones trigonométricas propias en `sim`, hechas solo con suma, resta, multiplicación, división y raíz | `Math.sin`, `Math.atan2` | Las operaciones básicas dan el mismo resultado en todos los navegadores; las trascendentes de `Math` no lo garantizan (§20.3). |

Las voces neuronales (Piper, Kokoro) tienen licencias distintas por voz: cada voz se revisa antes de
incluirla.

## 16.5. Referencias de código abierto

| Proyecto | Licencia | Qué tomar |
|---|---|---|
| openScope | MIT | Modelo de aeronave, parser de comandos, render del scope, formato de aeródromos. Se puede reutilizar código citando la fuente. |
| BlueSky (TU Delft) | GPL v3 | Solo como referencia de algoritmos (performance, conflictos). Está en Python y su licencia obligaría a liberar el código si se copia. |
| AirTrafficSim (HKUST) | — | Referencia de FMS, holdings y aproximaciones. |

---

# 17. Entidades compartidas entre proyectos

## 17.1. Base de navegación (dueño: ATCsimS; el radar solo lee)

Todas viven en Firestore, se editan en `/admin` de ATCsimS y cualquier usuario con sesión puede
leerlas (las escribe solo el rol `admin`). Estado verificado en Firestore el 2026-12-08:

| Colección Firestore | Tipo en `core` | Hoy | Uso en el radar | ¿Qué le falta al radar? |
|---|---|---|---|---|
| `fixes` | `Fix` | 112 fixes; 58 con coordenadas. En el ámbito TMA, 46 de 57 | Puntos de notificación en pantalla, Direct To, rutas | **Coordenadas de 54 fixes.** De los 51 que usan los procedimientos SUR faltan 18: 7 waypoints, 10 puntos DME sin radial ni distancia y un punto de altitud (`4000FT`, que no es una posición). Tres coordenadas erróneas, registradas en ATCsimS N-03: DEP y TEGEB2 con latitud positiva y TOY con la longitud igual a la latitud |
| `procedures` | `Procedure`, `ProcedureLeg` | 22: 13 SID y 7 STAR de la configuración SUR (17L), 1 STAR NORTE y 1 SID sin configuración (NEBEG7A, de la 17L; ATCsimS N-03). 145 tramos: 79 con ventana de altitud y 20 con velocidad máxima | SID/STAR en pantalla y en el FMS simulado | Tramos que terminan en una altitud y puntos DME: el FMS los resuelve en la etapa 2. Los mismos fixes sin coordenadas |
| `approaches` | — | 9 cartas IAC (ILS, VOR, RNP) con IAF y DA/MDA en 7 | Aproximaciones instrumentales, intercepción ILS | **Curso de aproximación final, FAF/FAP, ángulo de senda y elevación del umbral** |
| `airways` | `Airway` | 17 aerovías del entorno del TMA | Aerovías en pantalla, rutas de plan de vuelo | Coordenadas de 35 de los 60 fixes que citan |
| `runways` | `Runway` | 4 pistas de SCEL con rumbo magnético, largo, ILS y RNAV | Pistas en pantalla, aterrizaje | **Coordenadas de umbrales y elevación** |
| `holdings` | `HoldingPattern` | 9 esperas; niveles en 7 | Esperas en pantalla y en el modelo de vuelo | **Rumbo de acercamiento, sentido de viraje y tiempo o distancia de alejamiento** |
| `aerodromes` | — | 48 (15 chilenos), solo con OACI y nombre | Aeródromos del TMA, origen/destino de FPL, centro de la vista | **Coordenadas y elevación: ninguno las tiene**, tampoco SCEL |
| `tma` | — (documento `scel`) | Configuraciones NORTE/SUR y pistas de cada una; altitud de transición 10000 ft. El campo `aerodrome` dice «TMA SANTIAGO» y no «SCEL» (ATCsimS N-03): el radar no lo usa | Configuración, altitud y nivel de transición (el nivel sale del QNH con `transitionLevelFor`) | **Polígono del TMA y de los sectores; variación magnética** |
| `separation` | `SeparationMinimum` | 11 mínimas de espaciamiento en aproximación por pista (NM o MIN) | Espaciamiento en final | Las mínimas radar (5 NM y 1000 ft) son provisionales en `core` (P-03): el STCA las usa y lo declara |
| `performance`, `categoryPerformance` | `PerformanceTable`, `CategoryProfile` | 25 niveles de jet con IAS, GS y ft/min; 11 niveles de turbohélice y pistón con todos sus valores | Velocidades y regímenes del modelo de vuelo | Aceleración (valor provisional, §25). Sigue abierto si la columna ft/min de jet es de ascenso o de descenso (ATCsimS N-07) |
| `aircraftTypes` | `AircraftType` | 53 tipos con categoría; velocidades en 47, estela en 42 | Tipo de aeronave, categoría de estela, rango de velocidades | Las velocidades y estelas que faltan |
| `fleet` | — | 91 matrículas con tipo | Matrículas para FPL y Modo S | Dirección Modo S de 24 bits (se genera de forma determinista y se marca como sintética) |
| `operators` | — | 36 operadores con prefijo OACI, nombre y país | Indicativo del vuelo | **Designador radiotelefónico** para la voz (Doc 8585) |
| `ssrBlocks` | — | 48 bloques de códigos | Asignación de códigos SSR, alerta de código duplicado | — |
| `units` | — | 10 dependencias con frecuencia (APP Santiago 129.7) | Dependencias y frecuencias para el handover | Límites de cada sector (en el polígono de `tma` o en `airspaces`) |
| `radars` | — | 3 sensores: PSR Cerro Colorado (80 NM, 15 rpm), MSSR Cerro Colorado (250 NM, 15 rpm) y MSSR Yerbas Buenas (250 NM, 12 rpm). El campo de rotación se llama `rpn` | Sensores del RDP | **Coordenadas y elevación de cada antena.** Sin ellas el radar no genera ningún blanco |
| `flightRoutes`, `sampleFlights` | — | 107 rutas y 211 vuelos de ejemplo con SSR, TAS y tipo | Generación de tránsito realista | — |

La variación magnética no está en ninguna colección. Sin ella, el radar trabaja con rumbos
verdaderos y lo advierte en pantalla.

## 17.2. Ejercicios (compartidos)

| Colección | Tipo | Cómo lo usa el radar |
|---|---|---|
| `scenarios` | `Scenario`, `Flight`, `Weather` | El instructor importa un ejercicio de ATCsimS: configuración, pista en uso, hora de inicio, meteorología y vuelos. Cada `Flight` se convierte en un plan de vuelo y una posición inicial (§18.1). El radar **no modifica** el documento original. |

Las reglas actuales solo dejan leer `scenarios` a instructores y administradores, y hoy la
colección tiene un documento. Importar es una acción del instructor; el alumno recibe el ejercicio
dentro de una sesión o por enlace. Para practicar solo, el alumno genera tránsito en su navegador
con `generateTraffic` de `core`.

## 17.3. Instrucciones (tipo compartido, se amplía)

`Instruction` de `core` hoy tiene `LEVEL_CHANGE`, `SPEED_RESTRICTION`, `VECTOR`, `DIRECT`, `HOLD` y
`TRANSFER`, pensadas para tiempo discreto (por ejemplo, `VECTOR` como millas extra). El radar
necesita además:

- `HEADING` (rumbo absoluto, sentido de viraje), `TURN_BY` (virar N grados),
- `SQUAWK`, `IDENT`,
- `CLEARED_APPROACH`, `CLEARED_SID`, `CLEARED_STAR`,
- `RESUME_OWN_NAVIGATION`, `MAINTAIN`.

**Decisión pendiente (D-02):** ampliar `InstructionKind` en `core` (un solo vocabulario para los dos
proyectos, con valores que ATCsimS ignora) o definir `RadarInstruction` en el radar con una
función de conversión.

La versión 0.3 recomendaba ampliar `core`. Al revisar el código cambia la recomendación: **tipo
propio del radar en la etapa 1**, por tres razones:

- `Instruction.time` está en minutos UTC y `VECTOR` significa millas de más; el radar necesita el
  paso de simulación y un rumbo. Compartir el nombre con otro significado confunde más de lo que
  une.
- ATCsimS recorre `InstructionKind` en `applyInstruction` y en la corrección de pruebas: cada valor
  nuevo lo obliga a cambiar código y a publicar una versión aunque no lo use.
- El vocabulario del radar va a cambiar mucho durante la etapa 1.

Para que ATCsimS pueda leer una corrida de radar (M-08), el radar exporta una conversión al
subconjunto común (`LEVEL_CHANGE`, `SPEED_RESTRICTION`, `DIRECT`, `HOLD`, `TRANSFER`). Cuando el
vocabulario se estabilice, la parte compartida se propone para `core`.

## 17.4. Usuarios y roles (compartidos)

| Colección | Hoy | Cambio para el radar |
|---|---|---|
| `users/{uid}` | `{ role: 'admin' \| 'instructor' }`, asignado a mano; cada usuario lee solo su documento. En las reglas, `isInstructor()` también acepta `admin` | Agregar `pseudopiloto`. El alumno sigue siendo «cualquier usuario con sesión». Las reglas de Firestore están en el `firestore.rules` de ATCsimS (ATCsimS N-16, anexo B de [PLAN.md](PLAN.md)). |

Los dos sitios se publican en el mismo origen (`brunosilva9.github.io`), así que comparten la sesión
de Firebase Auth: quien entra a uno queda dentro del otro. Por la misma razón, toda clave que el
radar guarde en `localStorage` o IndexedDB lleva el prefijo `radar.`.

## 17.5. Colecciones nuevas del radar

| Colección | Contenido | Lee | Escribe |
|---|---|---|---|
| `radarScenarios` | Lo que el escenario de radar agrega a un `scenario`: sensores activos, fallas programadas, eventos (emergencias, pérdida de comunicaciones, aeronaves sin FPL), idioma, parámetros de safety nets. Referencia `scenarioId` si nace de ATCsimS. | Instructor | Instructor |
| `radarSessions` | Sesión en curso: quién ocupa cada puesto, reloj de la simulación (inicio, pausas, velocidad), semilla, versión del motor y la porción de la base de navegación con que se abrió (§20.3). Subcolecciones `events` (cada instrucción y acción del instructor o pseudopiloto con su paso de simulación) y `snapshots`. | Participantes | Participantes (cada uno sus eventos); el instructor, el reloj y los *snapshots* |
| `radarRuns` | Registro final del ejercicio: escenario, semilla, versión del motor, porción de la base usada y lista de eventos, más un resumen calculado (alertas, pérdidas de separación, transferencias). Las posiciones **no** se guardan: se recalculan al reproducir (CU-17). | Instructor y el propio alumno | Quien cierra la sesión |
| `radarSafetyNetProfiles` | Juegos de parámetros de STCA, MSAW, desviación de ruta y nivel, reutilizables entre ejercicios. | Cualquier cuenta: el puesto del alumno calcula las alertas con su perfil | Instructor |
| `radarBacklogComments` | Comentarios del ATC sobre el backlog del radar (`#/backlog`, N-14): por ítem, o en «Sugerencias y errores» con su tipo (recomendación, sugerencia o error). Misma forma que `backlogComments` de ATCsimS. | Admin | Admin, cada uno lo suyo |

La versión 0.3 proponía además cuatro colecciones sin el prefijo `radar`. Quedan así:

| Propuesta en 0.3 | Destino |
|---|---|
| `airspaceVolumes` (TMA, sectores, CTR, áreas restringidas) | ATCsimS ya planificó la colección `airspaces` en ATCsimS N-05 (PLAN_MAPA.md §6) con FIR, TMA y CTR. Se propone ampliar ahí su `type` con sectores y áreas restringidas, peligrosas y prohibidas, en lugar de crear una segunda colección (D-03). |
| `minimumAltitudes` (MSA, MVA) | ATCsimS, editable en `/admin`: es navegación (D-03). |
| `phraseology` | En la etapa 1, recursos versionados en `packages/comms` junto a los textos de i18next: se prueban con Vitest y funcionan sin conexión. Pasa a una colección `radarPhraseology` solo si el ATC necesita editarla sin publicar una versión (D-08). |
| `safetyNetProfiles` | `radarSafetyNetProfiles`, arriba. |

Las reglas de todas, y las de `radarPhraseology`, `airspaces`, `minimumAltitudes` y las reglas de
enrutamiento de ATCsimS (`routingRules`), ya están en el `firestore.rules` de ATCsimS: se publicaron
de una vez, antes de que existan las colecciones (ATCsimS N-16).

Las posiciones de las aeronaves **no se guardan en ninguna parte**: cada puesto las calcula (§20.3).

---

# 18. Retroalimentación entre proyectos

## 18.1. ATCsimS → Radar

- **Base de navegación viva:** toda corrección hecha en `/admin` la ve el radar en la siguiente
  sesión, sin publicar nada.
- **Banco de ejercicios:** un ejercicio de fichas se puede «jugar» en radar. Conversión de cada
  `Flight`: tipo y matrícula → plan de vuelo; primer tramo, hora y velocidad → posición
  inicial interpolada sobre la STAR o la ruta; nivel de crucero → nivel de entrada y nivel
  autorizado (el del perfil del primer fix se declara si difiere, N-16); procedimiento asignado → ruta autorizada. Un vuelo
  cuya `entryTime` es posterior al inicio aparece en su fix de entrada a esa hora. Un vuelo cuyo
  primer fix no tiene coordenadas no se crea: se lista junto con el motivo.
- **Motor y mínimas:** las mismas tablas de performance y de separación, a través de `core`.

## 18.2. Radar → ATCsimS

- **Calidad de datos:** el radar es el primer consumidor que necesita coordenadas para *todo*.
  Al cargar, lista lo que falta (fixes sin coordenadas, pistas sin umbral, radares sin antena) y lo
  muestra al admin con enlace a la ficha correspondiente en `/admin` de ATCsimS. También rechaza
  coordenadas imposibles: la revisión del 2026-12-08 encontró a TOY con la longitud igual a su
  latitud (-30,28), un error que ATCsimS no había detectado.
- **Corridas de radar en `/runs`:** ATCsimS puede mostrar un `radarRun` junto a las corridas de fichas
  del mismo alumno (misma colección de usuarios, mismo `scenarioId`).
- **Validación del motor:** comparar las horas de paso que calcula ATCsimS con las que resultan de
  volar el mismo ejercicio en el motor continuo. Las diferencias señalan tablas de performance
  incompletas o mal cargadas.
- **Ampliaciones del modelo:** lo que el radar agrega y es navegación (tipos nuevos en `airspaces`,
  `minimumAltitudes`, campos nuevos en `radars`, `runways`, `holdings`, `approaches`, `operators`)
  se propone como ítem del
  backlog de ATCsimS para que quede editable en `/admin`.

## 18.3. Nota sobre la evolución de ATCsimS

El backlog de ATCsimS contempla que **Firestore sea la única fuente de datos en tiempo de
ejecución** y que `data/*.json` quede como respaldo o fixture. Por eso el radar lee la base desde
Firestore y usa la copia de `atcsims-navdata` solo para pruebas y como respaldo sin conexión.

---

# 19. Comunicaciones y voz

## 19.1. Requisitos

- Idioma por defecto **español**, con **inglés** como opción. La fraseología y la voz de los
  pilotos siguen el idioma de la interfaz (D-10): no hay un idioma aparte por ejercicio ni por
  usuario.
- Cada aeronave colaciona con una voz propia (varias voces, variación de tono y velocidad) y con
  efecto de radio VHF, al estilo de las voces sintéticas tipo «Loquendo».
- Fraseología según OACI Doc 4444/9432 y la normativa DGAC (a validar con un controlador), con
  números dichos como en radio: «nivel de vuelo uno dos cero», «rumbo dos siete cero», «squawk
  cuatro uno dos tres», y su equivalente en inglés («flight level one two zero», «tree», «fife»,
  «niner»).
- Indicativos con designador radiotelefónico del operador (`operators`), no el código OACI leído
  letra por letra.

## 19.2. Niveles de implementación

| Nivel | Etapa | Qué hace | Tecnología |
|---|---|---|---|
| 1 | 1 | El controlador da la instrucción con clic en la etiqueta o por texto; el piloto colaciona con voz | Web Speech API `speechSynthesis` + efecto de radio. Costo cero; la calidad depende del navegador y del sistema operativo, y no siempre hay voz con acento chileno. |
| 2 | 2 | Voces neuronales offline, una por piloto, mismas en todos los equipos | Piper en el navegador (`piper-tts-web`), voces `es_ES`, `es_MX` y `en_US`. Los modelos se descargan una vez y quedan en caché. |
| 3 | 3 | El controlador habla por micrófono (push-to-talk) y el sistema entiende la instrucción | `SpeechRecognition` (Chrome/Edge, requiere red) o `vosk-browser` (offline, con gramática restringida a la fraseología, más preciso). |

## 19.3. Efecto de radio (Web Audio API)

Cadena: voz → filtro pasa-banda ~300–3400 Hz → leve distorsión (`WaveShaperNode`) → ruido de fondo
→ clic de squelch al inicio y al final. Configurable por ejercicio (más o menos ruido) y con opción
de bloqueos (dos transmisiones simultáneas) en etapas avanzadas.

## 19.4. Fraseología como datos

Las plantillas son datos, separados de la lógica: en la etapa 1, archivos versionados en
`packages/comms`; más adelante, si el ATC necesita editarlas, la colección `radarPhraseology`
(D-08). La misma plantilla sirve en los dos sentidos: generar la colación del piloto y reconocer la
instrucción del controlador. Ejemplo de entrada:

```json
{
  "kind": "HEADING",
  "es": "{callsign}, vire {direction} rumbo {heading}",
  "en": "{callsign}, turn {direction} heading {heading}",
  "readbackEs": "{direction} rumbo {heading}, {callsign}",
  "readbackEn": "{direction} heading {heading}, {callsign}"
}
```

---

# 20. Arquitectura de la simulación

## 20.1. Tres verdades separadas (§12-C y CU-10)

| Capa | Qué contiene | Quién la escribe |
|---|---|---|
| **Verdad del escenario** (`sim`) | Dónde está realmente cada aeronave, qué nivel mantiene, su transpondedor real | Motor de vuelo y pseudopiloto |
| **Observado** (`rdp`) | Plots y pistas que producen los sensores, con ruido, pérdidas y retardo de barrido. Nivel reportado por Modo C/S | Sensores simulados |
| **Autorizado** (`fdp`) | Plan de vuelo, nivel autorizado, ruta y restricciones | Controlador |

La pantalla del controlador **solo** lee de *observado* y *autorizado*. Las discrepancias (nivel,
ruta, código) salen de comparar esas dos capas, nunca de la verdad.

## 20.2. Cadena de vigilancia

```
sim (verdad, paso fijo de 0,25 s)
  → Sensor (interfaz común: PSR | SSR | ADS-B futuro)
      · posición, elevación y alcance de la antena (colección `radars`)
      · barrido según su rotación (15 rpm = un barrido cada 4 s): cada blanco se detecta cuando
        la antena pasa por su azimut, no todos a la vez
      · probabilidad de detección, ruido, ecos falsos
      · fallas programadas por el instructor
  → plots por barrido
  → tracker (α-β): crea, mantiene, pierde y recupera pistas
  → asociación PSR + SSR → pista combinada
  → correlación con FDP (por código SSR / identificación Modo S)
  → safety nets (STCA, MSAW, APW, desviaciones, código duplicado)
  → HMI
```

## 20.3. Tiempo real multipuesto: simulación determinista por eventos

**Idea central:** las posiciones no se transmiten ni se guardan; se calculan. Con el mismo
escenario, la misma semilla y las mismas instrucciones en el mismo instante, el motor siempre da el
mismo resultado. Por eso basta compartir lo que *cambia* el ejercicio, que son pocos datos:

| Qué viaja por Firestore | Cuándo | Volumen típico |
|---|---|---|
| Escenario + semilla + hora de inicio | Al abrir la sesión | 1 documento |
| Instrucción del controlador o del pseudopiloto (con su instante de simulación) | Cada vez que se da una | Unas pocas por minuto |
| Acción del instructor (pausa, velocidad, falla de radar, emergencia) | Cuando ocurre | Ocasional |
| Fotografía del estado (*snapshot*) para corregir derivas | Cada 30–60 s, solo la escribe el instructor | ~100 por hora |

Cada puesto (controlador, pseudopiloto, instructor) escucha la subcolección `events` de la sesión
con `onSnapshot` y corre su propia copia de `sim`/`rdp`/`fdp`. Un ejercicio de una hora con 20
aeronaves queda en unos cientos de escrituras, muy lejos del límite gratuito.

**Reglas que esto le impone al motor** (se prueban con Vitest):

- Paso de tiempo fijo (por ejemplo, 0,25 s de simulación); nunca se usa el reloj del equipo dentro
  del motor.
- Nada de `Math.random()` ni `Date.now()` dentro de `sim`/`rdp`: todo lo aleatorio sale del PRNG
  con la semilla del ejercicio.
- Un evento se aplica en el paso de simulación que indica, no cuando llega por la red. Si llega
  tarde (latencia), el puesto rehace los pasos desde el último *snapshot*.
- El instructor es la referencia: su *snapshot* corrige cualquier diferencia acumulada en otro equipo.
- **Matemática igual en todos los navegadores.** La especificación de JavaScript fija el resultado de
  `+`, `−`, `×` y `÷` (IEEE-754), pero deja que cada motor aproxime `Math.sin`, `Math.cos`,
  `Math.atan2`, `Math.exp`, `Math.log` y `Math.pow`. Chrome, Firefox y Safari pueden diferir en el
  último bit, y en una simulación esa diferencia crece. Dentro del motor esas funciones se
  reemplazan por implementaciones propias hechas con operaciones básicas, y una prueba impide usar
  las de `Math`.
- **Misma versión del motor.** La sesión guarda la versión de la aplicación que la abrió. Un puesto
  con otra versión (por ejemplo, porque se publicó el sitio a mitad de clase) no entra y pide
  recargar.
- **Misma base.** El instructor guarda en la sesión la porción de la base de navegación con que la
  abrió, y los demás puestos la leen de ahí, no de las colecciones. Así, una edición en `/admin` a
  mitad de la sesión no hace que dos puestos vean cosas distintas, y la repetición usa la base de
  ese día.

**La latencia queda oculta por el piloto.** Una instrucción del controlador no cambia la aeronave
al instante: el piloto (automático o pseudopiloto) la colaciona y la ejecuta segundos después. El
evento que cambia la verdad es la ejecución, y se programa para un paso futuro que casi siempre
llega antes por la red. El rehecho desde el *snapshot* queda para los casos raros.

**Repetición gratis (CU-17):** reproducir un ejercicio es volver a simularlo con su semilla y sus
eventos. Se puede adelantar, retroceder (re-simulando desde el *snapshot* anterior) y consultar el
historial de cualquier aeronave sin haber guardado una sola posición.

**Alternativas, por si la sesión crece:**

| Opción | Cuándo conviene |
|---|---|
| Firebase Realtime Database para los eventos | Si la latencia de Firestore (unos cientos de ms) se nota al dar instrucciones. |
| Servidor Node (por ejemplo, Colyseus) con el mismo motor | Si el curso pide un servidor central en red local o muchos puestos. `sim`/`rdp`/`fdp` corren sin cambios. |

*Decisión pendiente D-01: se recomienda partir con eventos por Firestore.*

## 20.4. Modo individual

Sin pseudopiloto ni instructor conectados: todo corre en el navegador del alumno y las aeronaves
acatan solas (piloto automático, CU-15). No se escribe nada en la base hasta guardar el registro al
final. Es el modo «juego» cercano a atcradarsimulator, y el que permite practicar sin conexión
después de la primera carga.

---

# 21. Brechas de datos (tarea cero)

Sin estos datos no se puede dibujar un radar. Todos se cargan en ATCsimS (`/admin`) desde la AIP
Chile. Estado verificado en Firestore el 2026-12-08, en orden de prioridad:

| # | Dato | Estado actual | Bloquea | Fuente | Ítem en ATCsimS |
|---|---|---|---|---|---|
| 1 | Antenas radar (lat/lon, elevación) | No existen en los 3 sensores de `radars` | **Cualquier blanco en pantalla** (N-04) | Dependencia (ATC); AIP ENR 1.6 | N-13 |
| 2 | Punto de referencia y elevación de SCEL | `aerodromes` no tiene coordenadas en ninguno de sus 48 registros | Centro de la vista y del plano local | AIP AD 2 SCEL | N-13 |
| 3 | Coordenadas de fixes | 54 de 112 sin coordenadas; en los procedimientos SUR faltan 18 de 51 (7 waypoints, 10 puntos DME, 1 punto de altitud) | Mapa de video completo, directos | AIP ENR 4.4, cartas SID/STAR | N-13 (los 18 de SUR) |
| 4 | Coordenadas erróneas | DEP y TEGEB2 con latitud positiva; TOY con longitud -30,28 | Esos tres fixes | AIP ENR 4.1 / 4.4 | N-03 |
| 5 | Puntos DME | 10 puntos (D25AMB, D26VTN, D32DGO, D36TBN, D43AMB, EL220, EL250, EL370, EL401, EL449) sin radial ni distancia | Su posición, que se calcula desde la radioayuda | Cartas SID/STAR | N-13 |
| 6 | Umbrales de pista (lat/lon, elevación) | No existen | Pistas en pantalla, aproximaciones, salidas | AIP AD 2 SCEL | N-13 |
| 7 | Variación magnética | No existe | Rumbos magnéticos (sin ella se trabaja en verdaderos y se avisa) | AIP AD 2 SCEL | N-13 |
| 8 | Polígono del TMA y sectores | No existe (`tma` solo trae configuración) | Límites en pantalla, handover | AIP ENR 2.1 | N-05 (TMA) y M-14 (sectores) |
| 9 | Geometría de esperas | 9 esperas con niveles, sin rumbo de acercamiento, sentido de viraje ni tiempo de alejamiento | Esperas en pantalla y en el modelo de vuelo | Cartas STAR / ENR | N-27 (M-11) |
| 10 | Geometría de aproximaciones | 9 cartas con IAF y DA/MDA, sin curso final, FAF/FAP ni ángulo de senda | Intercepción del ILS (etapa 2) | AIP AD 2 SCEL, cartas IAC | M-11 |
| 11 | Designador radiotelefónico de operadores | No existe en `operators` | Voz con indicativo correcto (se lee el código OACI mientras tanto) | Doc 8585 OACI | N-15 |
| 12 | Áreas restringidas / peligrosas | No existen | APW | AIP ENR 5.1 | N-23 |
| 13 | Altitudes mínimas (MSA, MVA) | No existen | MSAW por área | Carta de altitudes mínimas de vigilancia ATC (MRVAC SCEL) | N-23 |
| 14 | Terreno | No aplica a ATCsimS | MSAW por terreno | Copernicus DEM / SRTM (preprocesado en el radar) | — |

Las filas 2, 3, 6 y 8 coinciden con la etapa 1 del mapa de ATCsimS (ATCsimS N-05, PLAN_MAPA.md §4–§6), que
ya propone las mismas fuentes (OurAirports para aeródromos, pistas y radioayudas; AIP para fixes y
espacios aéreos). Por eso ATCsimS N-13 usa el modelo de datos de PLAN_MAPA.md §6: así no se hace el
trabajo dos veces.

---

# 22. Mapa de casos de uso a módulos

| Caso de uso | Paquete / módulo | Etapa |
|---|---|---|
| CU-01 Presentación radar | `scope`, `apps/radar` | 1 |
| CU-02 PSR · CU-03 SSR | `rdp/sensors` | 1 |
| CU-04 Asociación PSR/SSR | `rdp/association` | 1 |
| CU-05 Seguimiento de pistas | `rdp/tracker` | 1 |
| CU-06 Etiquetas | `scope/labels`, `apps/radar` | 1 |
| CU-07 FDP | `fdp` | 1 |
| CU-08 Correlación FDP/RDP | `fdp/correlation` | 1 |
| CU-09 Vectores · CU-10 Autorizaciones | `sim/aircraft`, `sim/fms` | 1 (rumbo, nivel, velocidad) / 2 (SID, STAR, aproximaciones) |
| CU-11 Handover | `fdp/coordination`, `apps/radar` | 2 |
| CU-12 Safety nets | `rdp/safety` | 2 (STCA, MSAW, desviaciones) |
| CU-13 Performance | `sim/performance` (tablas de `core`) | 1 |
| CU-14 Comunicaciones | `comms` | 1 (texto + TTS) / 2 / 3 (voz) |
| CU-15 Pseudopiloto | `sim/pilot`, `apps/radar` (ruta `/pseudopiloto`) | 1 |
| CU-16 Instructor | `session`, `apps/radar` (ruta `/instructor`) | 1 básico / 2 avanzado |
| CU-17 Registro y repetición | `session/replay`, `radarRuns` | 3 (los eventos se guardan desde la etapa 1) |

---

# 23. Decisiones pendientes

| ID | Decisión | Recomendación |
|---|---|---|
| D-01 | Arquitectura multipuesto: eventos por Firestore, RTDB o servidor Node | Simulación determinista con eventos por Firestore (§20.3) |
| D-02 | Ampliar `InstructionKind` en `core` o tipo propio del radar | Tipo propio en la etapa 1, con conversión al subconjunto de `core`; la parte común se propone a `core` cuando se estabilice (§17.3). Cambia la recomendación de la versión 0.3. **Adoptada en N-03, revisable:** `RadarInstruction` en `sim`, con los nombres de `core` donde coinciden (`LEVEL_CHANGE`, `SPEED_RESTRICTION`, `DIRECT`); la conversión se escribe cuando algo la use |
| D-03 | Espacios aéreos y altitudes mínimas: ¿en ATCsimS o en el radar? | En ATCsimS, editables en `/admin`: espacios aéreos en la colección `airspaces` de ATCsimS N-05, ampliando su `type` (§17.5) |
| D-04 | Nombre del repositorio y del producto | **Decidida:** el producto se llama igual que el repositorio, `RadarSimSquare`. Paquetes internos: `@atcsims-radar/*` |
| D-05 | Fondo con MapLibre o solo mapa de video | Solo mapa de video en etapa 1; MapLibre opcional. **Adoptada en N-05, revisable:** solo mapa de video |
| D-06 | Fraseología española de referencia (DGAC) y quién la valida | Validar con un controlador del TMA Santiago. **Adoptada en N-07, revisable:** la de OACI Doc 4444 y 9432 en español e inglés, marcada como provisional en `packages/comms` hasta que la valide un controlador del TMA Santiago |
| D-07 | Cómo se interpreta una velocidad asignada | La tabla de performance de ATCsimS trae IAS y GS por nivel sin una atmósfera coherente (FL190: IAS 280 kt, GS 330 kt). Se recomienda convertir la IAS asignada con la razón GS/IAS de la tabla en ese nivel: reproduce los números de ATCsimS y no inventa una atmósfera. Alternativa: atmósfera ISA, más realista pero con números distintos de ATCsimS. **Adoptada en N-03, revisable:** razón GS/IAS de la tabla; sin IAS en la tabla (turbohélice y pistón), la asignada se toma como GS y se declara |
| D-08 | Dónde viven las plantillas de fraseología | En `packages/comms`, versionadas, durante la etapa 1; colección `radarPhraseology` solo si el ATC necesita editarlas sin publicar (§17.5). **Adoptada en N-07, revisable:** `packages/comms/src/phraseology.ts`, una plantilla de instrucción y otra de colación por idioma |
| D-10 | Idioma de la fraseología y de la voz | **Decidida (9 de diciembre de 2026):** siguen siempre el idioma de la interfaz, el del selector ES/EN. Reemplaza la elección aparte por ejercicio y por usuario de N-07 y N-08: el ejercicio ya no guarda un idioma, y el registro guarda el de la interfaz al cerrar |
| D-09 | Símbolos y formato de etiqueta de referencia | Los del sistema que usa hoy la dependencia, descritos por el ATC; mientras tanto, formas genéricas distinguibles sin color (skill `interfaz-radar`). **Adoptada en N-05, revisable:** aspa × (PSR) y cuadrado cruzado por el aspa (combinada), como en la dependencia (decisión del usuario del 2026-12-10); cuadrado (SSR) y rombo (en memoria), provisionales; con IDENT (SPI), el blanco pulsa en rojo una vez por segundo mientras dura, además del ID de la etiqueta (decisión del usuario del 2026-12-10); etiqueta de tres líneas (PLAN.md §4.9) |

---

# 24. Riesgos

| Riesgo | Mitigación |
|---|---|
| Faltan coordenadas y geometría (§21) | Es la tarea cero; el radar muestra qué falta en vez de inventar posiciones. |
| Los dos proyectos divergen en tipos o números | Tipos y tablas en `core`; versión fija del paquete; prueba que compara horas de paso de ATCsimS con el motor continuo. |
| Un deploy de un proyecto pisa reglas de Firestore del otro | Reglas solo en el repo de ATCsimS (§15.3). |
| `npm run data:firestore` de ATCsimS reescribe colecciones enteras | No se corre sin avisar; el radar no depende de que la base esté «limpia», valida al cargar. |
| Cuotas del plan gratuito de Firebase | Solo viajan eventos y *snapshots*, nunca posiciones; medir uso en la etapa 1. |
| Dos puestos ven tráficos distintos (motor no determinista) | Reglas de §20.3 con pruebas: misma semilla y eventos ⇒ mismo estado, bit a bit. |
| Dos navegadores distintos (Chrome y Firefox) calculan distinto el mismo paso | Matemática propia con operaciones básicas (§20.3); una prueba de referencia fija el resultado de un escenario de 10 minutos y debe dar igual en Node y en Firefox. |
| Se publica el sitio a mitad de una clase | La sesión guarda la versión del motor; un puesto con otra versión no entra (§20.3). |
| El admin edita la base durante una sesión, o antes de ver una repetición | La sesión y el registro guardan la porción de la base que usaron (§20.3). |
| Faltan las coordenadas de las antenas | Sin ellas no hay blancos en la aplicación. Es el primer dato que se pide al ATC (§21, fila 1); el motor se prueba mientras tanto con sensores de prueba que solo existen en las pruebas. |
| La cordillera tapa la cobertura y la etapa 1 no lo modela | Se declara como limitación; el enmascaramiento por terreno usa el mismo modelo de elevación que el MSAW (M-04). |
| Voz sintética desigual entre navegadores | Nivel 2 con Piper: mismas voces en todos los equipos. |
| `atcsims-navdata` es público y lleva datos derivados de planillas del curso | Confirmar con la institución que esos datos pueden ser públicos. Un paquete público de GitHub no se puede volver privado: habría que borrarlo y publicarlo de nuevo con el repositorio de ATCsimS privado, y aun así esos datos ya están publicados en ese repositorio. |
| Uso fuera de la instrucción | Advertencia visible «Herramienta de instrucción — no apto para uso operacional ni navegación». |

---

# 25. Requisitos no funcionales

La conclusión de este documento pide requisitos no funcionales; los de las secciones 3, 7 y 12 están
escritos como intenciones. Aquí quedan con un criterio que se puede comprobar. Los valores
numéricos son metas iniciales y se ajustan con mediciones de la etapa 1.

| ID | Requisito | Criterio de aceptación | Etapa |
|---|---|---|---|
| RNF-01 | **Determinismo.** Mismo escenario, semilla y eventos producen el mismo estado en cualquier puesto. | Pruebas de reproducibilidad, *snapshot*, evento tardío e independencia de flujos (skill `motor-determinista`). Una prueba de referencia fija el resumen numérico del estado tras 10 minutos de un escenario y da el mismo valor en Node y en Firefox. | 1 |
| RNF-02 | **Rendimiento del motor.** El rehecho y la repetición no se notan. | Rehacer 60 s de simulación con 30 aeronaves y 3 sensores toma menos de 50 ms; volver a simular una hora, menos de 10 s, en un portátil común. | 1 |
| RNF-03 | **Rendimiento de la pantalla.** Zoom, desplazamiento y arrastre de etiquetas fluidos. | 60 cuadros por segundo con 30 pistas, mapa de video completo y etiquetas, en un portátil de 1366×768 con gráficos integrados. Los blancos se actualizan por barrido, no en cada cuadro. | 1 |
| RNF-04 | **Latencia multipuesto.** Una instrucción se ve en los demás puestos antes de que el piloto la ejecute. | El evento llega a los demás puestos en menos de 1 s en el 95 % de los casos (medido en la etapa 1); por encima de eso, el puesto rehace desde el *snapshot* sin intervención. | 1 |
| RNF-05 | **Cuotas de Firebase.** El plan gratuito alcanza para un curso. | Una sesión de una hora con 20 aeronaves y tres puestos queda bajo 500 escrituras. Abrir una sesión lee la base de navegación una sola vez por puesto. | 1 |
| RNF-06 | **Compatibilidad.** Funciona en los equipos de la sala y en el portátil del alumno. | Chrome, Edge y Firefox en sus dos últimas versiones; pantallas de 1920×1080 y 1366×768. Safari no es requisito. | 1 |
| RNF-07 | **Sin conexión.** El modo individual sirve en una sala sin red. | Después de una primera carga con conexión, el modo individual abre y funciona sin red, con la última base descargada y avisando su antigüedad. | 2 |
| RNF-08 | **Seguridad.** Mismas cuentas y roles que ATCsimS, aplicados por la base y no por la interfaz. | Toda lectura exige sesión; cada permiso de §17.5 está en `firestore.rules` de ATCsimS; ningún archivo versionado contiene tokens ni credenciales. | 1 |
| RNF-09 | **Integridad de la base compartida.** El radar no puede dañar los datos de ATCsimS. | El radar no tiene ninguna ruta de código que escriba en colecciones de ATCsimS; las reglas lo impiden también para un usuario `admin` que use el radar. | 1 |
| RNF-10 | **Supuestos visibles.** Lo que el motor supone o le falta se muestra. | Cada dato ausente o valor provisional aparece en la interfaz junto al elemento afectado y queda en el registro de la corrida. | 1 |
| RNF-11 | **Valores provisionales aislados.** Ningún número que no venga del ATC se confunde con dato real. | Aceleración, ruido de los sensores, probabilidad de detección y mínimas provisionales viven en un archivo por paquete con encabezado de advertencia y viajan con su origen, como `provisionalMinima.ts` de ATCsimS. | 1 |
| RNF-12 | **Accesibilidad.** Usable por cualquier alumno del curso. | Contraste de texto de al menos 4.5:1, también en el scope; símbolos PSR, SSR y combinados distinguibles sin color; atajos de teclado para las instrucciones frecuentes; foco visible. | 1 |
| RNF-13 | **Idioma.** Español por defecto, inglés opcional. | Ningún texto visible escrito en un componente: todo pasa por i18next, incluida la fraseología. | 1 |
| RNF-14 | **Calidad continua.** No se publica nada roto. | El workflow ejecuta `typecheck`, `test` y `build` antes de publicar; los 12 criterios de §10 son pruebas del motor. | 1 |
| RNF-15 | **Finalidad formativa.** | Advertencia permanente en todas las pantallas: «Herramienta de instrucción — no apto para uso operacional ni navegación». | 1 |

---

## Conclusión

El proyecto debe concebirse como una herramienta de entrenamiento que reproduzca las funciones
esenciales de un sistema de vigilancia y procesamiento de datos aeronáuticos RDP/FDP, con capacidad
de entrenamiento en el entorno operacional del TMA Santiago, construida como proyecto hermano de
ATCsimS: mismo stack, misma base de datos y los mismos tipos, para que lo que se corrige en uno
mejore el otro.

La especificación de requerimientos de software (ERS/SRS) deberá incluir casos de uso detallados,
diagramas de interacción, requisitos funcionales y no funcionales, prioridades y criterios de
aceptación.

**Nota:** Los parámetros operacionales, criterios de separación, cobertura, alertas y
procedimientos deberán definirse y validarse con la documentación aeronáutica vigente y con
especialistas competentes. El simulador tendrá finalidad exclusivamente formativa.
