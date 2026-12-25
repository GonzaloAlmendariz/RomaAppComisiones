import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Versión web: el archivo que permite abrir la app sin internet, con la lista de lo que se compiló. */
const sinInternet = () => ({
  name: 'sin-internet',
  apply: 'build',
  generateBundle(_, paquete) {
    const archivos = ['/', '/manifest.webmanifest', '/favicon.svg', ...Object.keys(paquete).filter((n) => n !== 'index.html').map((n) => `/${n}`)];
    const huella = createHash('sha256').update(archivos.join()).update(String(paquete['index.html']?.source)).digest('hex').slice(0, 12);
    const fuente = readFileSync(new URL('./src/nube/sin-internet.js', import.meta.url), 'utf8')
      .replace("'__VERSION__'", JSON.stringify(huella)).replace('/* __ARCHIVOS__ */ []', JSON.stringify(archivos));
    this.emitFile({ type: 'asset', fileName: 'sin-internet.js', source: fuente });
    this.emitFile({ type: 'asset', fileName: '_headers', source: readFileSync(new URL('./servidor/_headers', import.meta.url), 'utf8') });
  },
});

/** Con qué cambio se compiló: aparece en el registro de errores. */
const version = () => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'sin versión'; } };

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'web' ? [sinInternet()] : [])],
  define: { __VERSION_APP__: JSON.stringify(version()) },
  // Lo usa un worker que se abre a pedido: sin esto, el servidor de desarrollo recarga la página al descubrirlo.
  optimizeDeps: { include: ['read-excel-file/web-worker'] },
  server: { port: 5183, strictPort: true },
  ...(mode === 'web' ? { build: { outDir: 'dist-web' } } : {}),
}));
