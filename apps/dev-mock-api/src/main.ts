import { startMockApi } from './server.ts';

const env = process.env;
const api = await startMockApi({
  port: Number(env.MOCK_PORT ?? 7080),
  host: env.MOCK_HOST ?? '127.0.0.1',
  enableDevControl: env.MOCK_ENABLE_DEV_CONTROL !== '0',
  gate: {
    kind: 'http-turnstile',
    baseUrl: env.GATE_BASE_URL ?? 'http://127.0.0.1:7070',
    timeoutMs: Number(env.GATE_TIMEOUT_MS ?? 1200),
    queryStatus: 'auto',
  },
});

console.log(`[dev-mock-api] ${api.url}  (Central + Agent BD/LA giả lập trong RAM — không phải backend thật)`);
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => api.close().then(() => process.exit(0)));
