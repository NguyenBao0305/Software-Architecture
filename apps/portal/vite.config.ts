import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const api = process.env.TMC_CENTRAL_URL ?? 'http://127.0.0.1:7080';

export default defineConfig({
  plugins: [vue()],
  server: {
    host: '127.0.0.1',
    proxy: { '/api': api, '/dev': api },
  },
});
