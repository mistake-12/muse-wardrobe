import { assertIsolation } from './packages/domain/isolation.mjs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { unplugin as stylex } from '@stylexjs/unplugin';

export default defineConfig(({ mode }) => {
  const a = assertIsolation({
    ...loadEnv(mode, process.cwd(), ''),
    ...process.env,
  });
  const server = {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.local/**'],
    },
    host: a.viteHost,
    port: a.vitePort,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://' + a.apiHost + ':' + a.apiPort,
        changeOrigin: false,
      },
    },
  };
  return {
    envDir: false,
    envPrefix: [],
    define: {
      __MUSE_ARCH_ID__: JSON.stringify(a.archId),
      __MUSE_BUILD_ID__: JSON.stringify(a.buildId),
    },
    server,
    preview: server,
    optimizeDeps: {
      exclude: ['@lenso/ui', '@lenso/tokens', '@lenso/glass'],
      include: [
        'use-sync-external-store/shim',
        'use-sync-external-store/shim/with-selector',
      ],
    },
    plugins: [
      stylex.vite({
        dev: false,
        runtimeInjection: false,
        useCSSLayers: false,
        lightningcssOptions: { exclude: 4 },
        unstable_moduleResolution: {
          type: 'commonJS',
          rootDir: import.meta.dirname,
        },
      }),
      react(),
      {
        name: 'arch-a-isolation',
        enforce: 'post',
        configResolved(config) {
          // npm dev/preview previously supplied --host 0.0.0.0; env is authoritative.
          for (const target of [config.server, config.preview]) {
            if (target.port !== a.vitePort)
              throw new Error('arch-a: use VITE_PORT');
            target.host = a.viteHost;
            target.strictPort = true;
          }
        },
        transformIndexHtml() {
          return [
            {
              tag: 'meta',
              attrs: { name: 'muse-arch', content: a.archId + ' ' + a.buildId },
              injectTo: 'head',
            },
          ];
        },
      },
    ],
  };
});
