---
name: backlog
description: Gestionar docs/BACKLOG.md del simulador radar. Usar para agregar un ítem nuevo, pasar un ítem de Maybe a Next, cambiar su alcance, cerrarlo al completar el trabajo o consultar qué está planificado. También antes de empezar cualquier tarea, para ubicar a qué ítem corresponde.
---

# Backlog del simulador radar

`docs/BACKLOG.md` es la única referencia de lo planificado. Leerlo completo antes de modificarlo.
Es el mismo método que usa ATCsimS, para que los dos proyectos se lean igual.

## Reglas

- Dos niveles: **Next** (comprometido) y **Maybe** (evaluado, no comprometido).
- Cada ítem de Next abre con **Estado**, que dice si se puede empezar: «Listo», «Listo en parte»
  (con los puntos del alcance que sí se pueden hacer) o «En verificación» (el código está hecho y
  falta comprobarlo). Se revisa cuando cambia lo que dice, en el mismo commit. Para ver el cuadro de
  todos: `grep -n "^### \|^\*\*Estado" docs/BACKLOG.md`.
- Identificadores estables: `N-xx` en Next y `M-xx` en Maybe, correlativos. Nunca se reutiliza un
  identificador, aunque el ítem se haya cerrado o eliminado: antes de asignar uno nuevo, revisar el
  historial con `git log --all --oneline | grep -E "N-[0-9]+|M-[0-9]+"`.
- Los identificadores son de este repo. Para citar un ítem de ATCsimS se escribe con prefijo:
  `ATCsimS N-07`.
- Tono profesional e impersonal, con independencia del tono de la conversación.
- Un ítem Maybe no se implementa sin una decisión explícita del usuario que lo pase a Next.

## Agregar un ítem

**Next**, con esta plantilla:

```markdown
### N-xx · Título breve en sustantivo

**Estado.** Listo | Listo en parte | En verificación — qué falta, de quién depende y, si es parcial,
qué puntos del alcance sí se pueden hacer.

**Cubre.** CU-xx, EO-xx de docs/REQUISITOS.md.

**Contexto.** El problema actual y por qué importa, con datos concretos (archivos, cantidades).

**Alcance.**

1. Pasos numerados, cada uno verificable.

**Criterios de aceptación.**

- Condiciones observables que permiten dar el ítem por terminado. Siempre que se pueda, como
  prueba automática contra el motor.

**Decisiones pendientes.**

- Lo que debe decidir el usuario antes o durante el trabajo.

**Depende de.** N-yy, o `ATCsimS N-zz` si necesita algo del proyecto hermano.
```

**Maybe**: título, el problema y el valor esperado en dos o tres líneas.

Antes de escribir el contexto, verificar los datos en el código o en la base; no describir el
estado actual de memoria.

## Trabajo que pertenece a ATCsimS

Si un ítem necesita un dato de navegación, un tipo o un campo nuevo en `core`, una regla de
Firestore o una pantalla de `/admin`, eso se hace en ATCsimS:

1. Redactar el ítem para ATCsimS con su plantilla (es la misma) y entregárselo al usuario para que
   lo agregue allá. No se edita el repo de ATCsimS desde aquí.
2. En el ítem de este repo, anotarlo en **Depende de** (`ATCsimS N-zz`, o «pendiente de crear en
   ATCsimS» mientras no tenga número).

## Pasar de Maybe a Next

Solo con una decisión explícita del usuario. El ítem recibe el siguiente `N-xx` y conserva el
anterior entre paréntesis (`N-12 (M-03)`). Se completa con la plantilla de Next y se elimina de
Maybe.

## Trabajar un ítem

1. Releer su alcance y sus criterios de aceptación, y los casos de uso que cubre en
   `docs/REQUISITOS.md`.
2. Leer sus comentarios: `node tools/backlog-comments.mjs N-xx` (solo lectura; necesita
   `tools/serviceAccountKey.json` o `GOOGLE_APPLICATION_CREDENTIALS`). El ATC los deja desde
   `#/backlog` con las fuentes, los valores y las dudas del ítem. Si un comentario cambia el
   alcance o resuelve una decisión pendiente, registrarlo en el ítem.
   Para no releer lo mismo: `node tools/backlog-comments.mjs --nuevos` muestra solo lo que no se
   había leído o el ATC editó después. La marca es local y solo avanza al listarlas todas, así que
   pedir un ítem suelto no da por leído el resto.
3. Revisar también «Sugerencias y errores»: `node tools/backlog-comments.mjs general`. Ahí deja el
   ATC lo que no es de un ítem, marcado como recomendación, sugerencia o error. Un error se
   corrige o se registra; una recomendación o sugerencia que pide trabajo se propone como ítem.
4. Si aparece trabajo fuera del alcance, proponer un ítem nuevo en lugar de hacerlo.
5. Si una decisión pendiente se resuelve en la conversación, registrarla en el ítem (y, si es una
   de las decisiones D-xx de `docs/REQUISITOS.md` §23, también allá).

## Cerrar un ítem

Un ítem con el código completo pero con criterios sin comprobar no se cierra: su **Estado** pasa a
«En verificación» y dice qué falta y quién lo hace (el usuario en pantalla, el ATC en la sala).

1. Comprobar cada criterio de aceptación y decirle al usuario cuáles se cumplen.
2. Eliminar el ítem de `docs/BACKLOG.md` en el mismo commit que completa el trabajo.
3. Citar el identificador en el mensaje del commit, por ejemplo: `Agrega el sensor PSR (N-03)`.
4. Si otros ítems dependían de él, actualizar su línea **Depende de**.
