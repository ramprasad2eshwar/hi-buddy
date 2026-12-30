import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function staticPreviewEntry(): Plugin {
  const devEntryPath = path.resolve(process.cwd(), 'index.dev.html');
  const distDevEntryPath = path.resolve(process.cwd(), 'dist/index.dev.html');
  const distIndexPath = path.resolve(process.cwd(), 'dist/index.html');
  const rootIndexPath = path.resolve(process.cwd(), 'index.html');
  let isBuild = false;

  return {
    name: 'static-preview-entry',
    configResolved(config) {
      isBuild = config.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url ?? '/').split('?')[0];
        if (urlPath === '/' || urlPath === '/index.html') {
          try {
            const raw = fs.readFileSync(devEntryPath, 'utf-8');
            const html = await server.transformIndexHtml(req.url ?? '/', raw);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(html);
            return;
          } catch (err) {
            return next(err);
          }
        }
        next();
      });
    },
    closeBundle() {
      if (!isBuild) return;
      if (fs.existsSync(distDevEntryPath)) {
        fs.renameSync(distDevEntryPath, distIndexPath);
      }
      if (fs.existsSync(distIndexPath)) {
        const built = fs.readFileSync(distIndexPath, 'utf-8');
        const rootHtml = built.replace(/(["'])\.\/assets\//g, '$1./dist/assets/');
        fs.writeFileSync(rootIndexPath, rootHtml, 'utf-8');
      }
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), staticPreviewEntry()],
  optimizeDeps: {
    entries: ['index.dev.html'],
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': {
        target: process.env.VITE_BACKEND_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      input: {
        index: path.resolve(process.cwd(), 'index.dev.html'),
      },
      output: {
        manualChunks: {
          echarts: ['echarts'],
          xlsx: ['xlsx'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
});
