import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Lo usa un worker que se abre a pedido: sin esto, el servidor de desarrollo recarga la página al descubrirlo.
  optimizeDeps: { include: ['read-excel-file/web-worker'] },
  server: { port: 5183, strictPort: true },
});
