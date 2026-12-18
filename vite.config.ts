import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

// Vireo React 19 edition — Vite + React + Tailwind v4.
//
// The proxy supports same-origin /api requests and shares the frontend's API
// host, configured through VITE_API_URL.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const backend = (
    env.VITE_API_URL ||
    'https://phishingsimulation.webandappdevelopmenttech.com'
  ).replace(/\/+$/, '').replace(/\/api$/i, '');

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      proxy: {
        '/api': {
          target: backend,
          changeOrigin: true,
          secure: true,
          // Only proxy requests that carry an Authorization header OR are not
          // plain GET page navigations. This lets React Router handle frontend
          // routes that share the /api prefix.
          bypass(req) {
            if (req.method === 'GET' && !req.headers['authorization']) {
              return req.url ?? '/';
            }
          },
        },
      },
    },
  };
});
