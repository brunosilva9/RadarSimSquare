import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// HashRouter y no BrowserRouter: GitHub Pages no reescribe rutas, así que un F5 en /datos daría
// 404. Con el hash, el servidor solo ve index.html. Es la misma decisión de ATCsimS.
import { HashRouter } from 'react-router-dom';

import './i18n/index.js';
import './styles/tokens.css';
import { ConfigMissing } from './components/ConfigMissing.js';
import { missingFirebaseKeys } from './lib/firebaseConfig.js';

const container = document.getElementById('root');
if (!container) throw new Error('Falta <div id="root"> en index.html.');
const root = createRoot(container);

const missing = missingFirebaseKeys(import.meta.env);
if (missing.length > 0) {
  root.render(
    <StrictMode>
      <ConfigMissing keys={missing} />
    </StrictMode>
  );
} else {
  // La aplicación importa Firebase al cargarse: solo se trae cuando la configuración está completa.
  void import('./App.js').then(({ App }) => {
    root.render(
      <StrictMode>
        <HashRouter>
          <App />
        </HashRouter>
      </StrictMode>
    );
  });
}
