# RadarSimSquare

Simulador de control de tránsito aéreo con vigilancia radar primaria y secundaria (PSR/SSR) para el
**TMA Santiago (SCEL)**. Herramienta de instrucción: **no apta para uso operacional ni para la
navegación**.

Proyecto hermano de [ATCsimS](https://github.com/brunosilva9/ATCsimS): comparte su proyecto
Firebase (cuentas, roles y base de navegación) y usa sus paquetes
`@brunosilva9/atcsims-core` y `@brunosilva9/atcsims-navdata`.

- Requisitos, stack y entidades compartidas: [docs/REQUISITOS.md](docs/REQUISITOS.md)
- Diseño técnico y orden de trabajo: [docs/PLAN.md](docs/PLAN.md)
- Lo planificado: [docs/BACKLOG.md](docs/BACKLOG.md)
- Instrucciones para agentes de código: [AGENTS.md](AGENTS.md)

## Empezar

Hace falta **Node 24** (`.nvmrc`), git y una cuenta con acceso a ATCsimS.

### 1. Node 24

| Windows (PowerShell) | Linux (bash) |
|---|---|
| `winget install Schniz.fnm`, abrir una terminal nueva y `fnm install 24` | [nvm](https://github.com/nvm-sh/nvm): `nvm install 24` |
| En la carpeta del repo: `fnm use` | En la carpeta del repo: `nvm use` |

### 2. Token para los paquetes de ATCsimS

GitHub Packages pide un token aunque los paquetes sean públicos. El `.npmrc` del repo lo lee de la
variable `NODE_AUTH_TOKEN`; el token nunca se escribe en un archivo.

Con [GitHub CLI](https://cli.github.com/), una sola vez se agrega el permiso `read:packages` a la
sesión (abre el navegador):

```bash
gh auth refresh -h github.com -s read:packages
```

y en cada terminal donde se instale:

| Windows (PowerShell) | Linux (bash) |
|---|---|
| `$env:NODE_AUTH_TOKEN = gh auth token` | `export NODE_AUTH_TOKEN=$(gh auth token)` |

Sin GitHub CLI: crear un token personal (classic) con el permiso `read:packages` y ponerlo en la
misma variable.

### 3. Configuración de Firebase

Copiar `apps/radar/.env.example` a `apps/radar/.env.local` y completarlo con los valores del
proyecto de ATCsimS (son los mismos de `apps/web/.env` de ese repo). Sin este archivo la aplicación
dice qué variables faltan.

### 4. Instalar y levantar

```bash
npm install
npm run dev          # http://localhost:5173
```

Se entra con la misma cuenta de ATCsimS. La pantalla **Datos** (`#/datos`) muestra lo que el radar
leyó de la base y lo que le falta. **Individual** (`#/individual`) es la presentación radar con
tránsito de demostración; mientras la base no tenga la posición de las antenas, ofrece sensores de
prueba en el centro del plano. **Multipuesto** (`#/instructor`) prepara el mismo ejercicio, abre una
sesión y entrega los enlaces de los otros puestos: `#/controlador?s=…` y `#/pseudopiloto?s=…`, cada
uno en su equipo. Abrir una sesión requiere el rol de instructor en ATCsimS. En los dos modos, el
tránsito puede salir del generador de ATCsimS o de un ejercicio que armó el instructor allá: el
enlace, el archivo `.json` o, con cuenta de instructor, una receta del banco. Con cuenta admin
aparece además **Backlog** (`#/backlog`): lo planificado, con los comentarios de cada ítem y la
sección «Sugerencias y errores», donde el ATC deja recomendaciones, sugerencias y errores.

### 5. Credencial de administrador (opcional)

Solo para las herramientas de diagnóstico de `tools/`, como los comentarios del backlog. En
Consola Firebase › Configuración del proyecto › **Cuentas de servicio** › Generar nueva clave
privada, y el `.json` que descarga se guarda tal cual como `tools/serviceAccountKey.json`, sin
abrirlo ni editarlo ni completarlo a mano. El repositorio no trae un ejemplo de ese archivo: el
análisis de secretos de GitHub bloquea el push de cualquier JSON con esa forma, aunque sus valores
sean de relleno. No es la config del SDK web (`VITE_FIREBASE_*`) ni la cuenta con
la que se entra a la aplicación: es una identidad de máquina con permisos totales sobre la base
compartida, que no pasa por `firestore.rules`. No se versiona (el `.gitignore` la cubre) y se
revoca en esa misma pantalla.

```bash
node tools/backlog-comments.mjs            # todo: «Sugerencias y errores» y cada ítem
node tools/backlog-comments.mjs --nuevos   # solo lo que no se había leído
node tools/backlog-comments.mjs --leido    # darlo todo por leído sin listarlo
node tools/backlog-comments.mjs N-13       # solo los de un ítem
```

Lee `radarBacklogComments` y no escribe nada. Lo que ya se leyó queda anotado en
`tools/.backlog-comments-read.json`, que es de cada máquina y no se versiona: una entrada aparece
como «NUEVO» si no estaba o si el ATC la editó después. Pedir un ítem suelto no mueve esa marca.
Lo mismo se ve sin credencial en `#/backlog` con la cuenta admin.

## Comandos

```bash
npm run dev          # servidor de desarrollo de apps/radar
npm run typecheck    # TypeScript estricto en todos los paquetes
npm test             # pruebas
npm run build        # build de producción en apps/radar/dist
npm run test:firefox -w @atcsims-radar/session   # prueba de referencia del motor en Firefox
npm run test:browser -w @atcsims-radar/scope     # dibujo del scope y su tiempo por cuadro
npm run test:browser -w @atcsims-radar/app       # sesión en el Web Worker
npm run test:emulator -w @atcsims-radar/app      # multipuesto contra el emulador de Firestore, en Node y en Firefox
```

`typecheck`, `test` y `build` son los mismos pasos del workflow de CI. Las pruebas en Firefox no
corren en CI: se ejecutan antes de cambiar el motor o el dibujo y necesitan una vez
`npx playwright install firefox`. La del scope deja una captura en
`packages/scope/test/__screenshots__/` para revisarla a ojo.

`test:emulator` tampoco corre en CI: necesita firebase-tools (`npm install -g firebase-tools`),
Java y Firefox. Levanta el emulador de Firestore con el proyecto `demo-radarsim`, que nunca toca la
base real, y corre dos pruebas: la de los documentos y las reglas en Node, y la de los puestos
completos (cada uno con su Web Worker) en Firefox. Las reglas son las del `firestore.rules` de
ATCsimS, que la prueba descarga de su rama `main`; para probar un cambio antes de subirlo,
`ATCSIMS_RULES=<ruta al archivo local>`.

## Estructura

| Ruta | Contenido |
|---|---|
| `apps/radar` | Aplicación React + Vite |
| `packages/sim` | Motor de vuelo y modelo de piloto (determinista) |
| `packages/rdp` | Sensores PSR/SSR, seguimiento de pistas y safety nets (determinista) |
| `packages/fdp` | Planes de vuelo, autorizaciones y correlación (determinista) |
| `packages/session` | Reloj, eventos, *snapshots* y repetición (determinista) |
| `packages/comms` | Fraseología, parser de instrucciones y voz |
| `packages/scope` | Presentación radar con PixiJS |

## Publicación

Cada push a `main` corre `.github/workflows/deploy.yml`: instala, revisa tipos, prueba, construye
y publica en GitHub Pages (`https://brunosilva9.github.io/RadarSimSquare/`). En un pull request
solo comprueba. Antes del primer despliegue hay que configurar el repositorio una vez:

1. **Pages:** Settings › Pages › Source: **GitHub Actions**.
2. **Firebase:** Settings › Secrets and variables › Actions, los seis secrets
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID` y `VITE_FIREBASE_APP_ID`,
   con los mismos valores que en ATCsimS.
3. **Paquetes:** el workflow instala con su propio token. Si `npm ci` falla con 403, en la página
   de cada paquete de ATCsimS (Package settings › Manage Actions access) se agrega el repositorio
   `RadarSimSquare` con permiso de lectura, o se crea el secret `NODE_AUTH_TOKEN` con un token
   personal con `read:packages`.

El sitio se sirve en el mismo origen que ATCsimS, así que la sesión iniciada en una aplicación vale
en la otra. El dominio `brunosilva9.github.io` ya está autorizado en Firebase Auth.
