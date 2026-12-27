import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiProxyTarget =
    env.VITE_API_PROXY_TARGET || 'http://localhost:8080';

  return {
    plugins: [react()],
    server: {
      proxy: {
  '/api': { target: apiProxyTarget, changeOrigin: false },
  '/reports/directory': { target: apiProxyTarget, changeOrigin: false },
  '/reports/filters': { target: apiProxyTarget, changeOrigin: false },
},
    },
    test: {
      environment: 'jsdom',
      setupFiles: './tests/setup.js',
      globals: true,
    },
  };
});
