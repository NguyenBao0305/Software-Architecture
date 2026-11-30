import { defineConfig } from 'vite';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8080',
      '/bd': { target: 'http://127.0.0.1:8081', rewrite: path => path.replace(/^\/bd/, '') },
      '/la': { target: 'http://127.0.0.1:8082', rewrite: path => path.replace(/^\/la/, '') },
    },
  },
});
