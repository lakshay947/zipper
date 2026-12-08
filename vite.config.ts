import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';
import { handleNodeMetadataRequest } from './src/server/metadataHandler';
import { handleNodeKeepaliveRequest } from './src/server/keepaliveHandler';

function metadataMiddlewarePlugin(): Plugin {
  const attach = (
    middlewares: {
      use: (
        route: string,
        fn: (req: IncomingMessage, res: ServerResponse) => void
      ) => void;
    }
  ) => {
    middlewares.use('/api/metadata', (req, res) => {
      void handleNodeMetadataRequest(req, res);
    });
    middlewares.use('/api/keepalive', (req, res) => {
      void handleNodeKeepaliveRequest(req, res);
    });
  };

  return {
    name: 'zipper-metadata-middleware',
    configureServer(server) {
      attach(server.middlewares);
    },
    configurePreviewServer(server) {
      attach(server.middlewares);
    }
  };
}

export default defineConfig({
  plugins: [
    metadataMiddlewarePlugin(),
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      manifest: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,webp,png,ico,webmanifest}'],
        globIgnores: ['splash/**'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024
      },
      devOptions: {
        enabled: false
      }
    }),
    ...(process.env.ANALYZE === 'true'
      ? [
        visualizer({
          filename: 'coverage/bundle-stats.html',
          gzipSize: true,
          open: false
        })
      ]
      : [])
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom']
        }
      }
    }
  }
});
