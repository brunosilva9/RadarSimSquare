# ATCsimS Radar (nombre provisional)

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

> La estructura de la aplicación se crea en el ítem N-01 del backlog.

Los paquetes de ATCsimS se instalan desde GitHub Packages, que pide un token aunque sean públicos:

1. Crear un token personal (classic) con el permiso `read:packages`.
2. Exportarlo antes de instalar: `export NODE_AUTH_TOKEN=<token>` en bash, o
   `$env:NODE_AUTH_TOKEN = "<token>"` en PowerShell (`setx NODE_AUTH_TOKEN <token>` lo deja fijo
   para las terminales nuevas).
3. `npm install`.

El `.npmrc` del repo ya apunta a GitHub Packages y lee el token del entorno. El token nunca se
escribe en un archivo.
