import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages sirve el sitio bajo /RadarSimSquare/ y no en la raíz del dominio: con rutas
  // relativas al documento los assets funcionan igual en local y publicados, sin una variable de
  // entorno que alguien pueda olvidar. El rutado va todo en el hash, que no depende del base.
  base: './',
  plugins: [react()],
  // El Web Worker de la sesión importa los paquetes del motor como módulos ES.
  worker: { format: 'es' },
});
