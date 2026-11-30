import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

const agent = process.env.TMC_AGENT_URL ?? 'http://127.0.0.1:7080';
const sim = process.env.TMC_SIM_URL ?? 'http://127.0.0.1:7070';

export default defineConfig({
  plugins: [vue()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/agent': agent,
      '/dev': agent,
      '/sim': { target: sim, rewrite: (p) => p.replace(/^\/sim/, '') },
    },
  },
});
