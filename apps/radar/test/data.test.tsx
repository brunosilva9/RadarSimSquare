import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { i18n } from '../src/i18n/index.js';
import { DataView } from '../src/routes/Data.js';
import { base } from './fixtures.js';

// Data.tsx importa el store, que importa Firebase: se evita inicializar el SDK sin configuración.
vi.mock('../src/lib/firebase.js', () => ({ auth: {}, db: {} }));

function render(): string {
  const loaded = [
    { collection: 'fixes', count: 8 },
    { collection: 'airspaces', count: null },
  ];
  return renderToStaticMarkup(
    <MemoryRouter>
      <DataView base={base()} loaded={loaded} />
    </MemoryRouter>
  );
}

/** Texto visible, sin etiquetas: las claves sin traducir aparecerían tal cual («data.gaps…»). */
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ');

describe('pantalla Datos', () => {
  afterEach(async () => {
    await i18n.changeLanguage('es');
  });

  it('lista cada faltante con el nombre de su registro', () => {
    const text = textOf(render());
    expect(text).toContain('Antenas radar');
    expect(text).toContain('Faltan 3');
    expect(text).toContain('PSR Santiago - Cerro Colorado');
    expect(text).toContain('Procedimientos SUR: 4 de 6 fixes sin coordenadas.');
    expect(text).toContain('punto DME: falta radioayuda, radial y distancia');
    expect(text).toContain('punto de altitud: no necesita posición');
    expect(text).toContain('Se carga en ATCsimS N-13');
    expect(text).toContain('No existe todavía');
  });

  it('muestra las coordenadas imposibles con su valor, en el formato del idioma', () => {
    const text = textOf(render());
    expect(text).toContain('Fix TOY');
    expect(text).toContain('longitud igual a la latitud (-30,2764, -30,2764)');
  });

  it('no deja claves sin traducir, en español ni en inglés', async () => {
    for (const language of ['es', 'en']) {
      await i18n.changeLanguage(language);
      const text = textOf(render());
      expect(text, language).not.toMatch(/\b(data|home|app|nav|login)\.[a-zA-Z]/);
    }
  });

  it('cambia de idioma', async () => {
    await i18n.changeLanguage('en');
    const text = textOf(render());
    expect(text).toContain('Radar antennas');
    expect(text).toContain('3 missing');
    expect(text).toContain('longitude equals latitude (-30.2764, -30.2764)');
  });
});
