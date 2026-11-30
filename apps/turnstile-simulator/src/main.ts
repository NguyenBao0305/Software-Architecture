import { SIMULATOR_MODES, type SimulatorMode } from '@tmc/contracts';
import { startTurnstileSimulator } from './server.ts';

const env = process.env;
const mode = (env.SIM_MODE ?? 'executed') as SimulatorMode;
if (!SIMULATOR_MODES.includes(mode)) {
  console.error(`SIM_MODE không hợp lệ: ${mode}. Cho phép: ${SIMULATOR_MODES.join(', ')}`);
  process.exit(1);
}

const sim = await startTurnstileSimulator({
  port: Number(env.SIM_PORT ?? 7070),
  host: env.SIM_HOST ?? '127.0.0.1',
  enableControl: env.SIM_ENABLE_CONTROL !== '0',
  ...(env.SIM_STATE_FILE ? { stateFile: env.SIM_STATE_FILE } : {}),
  config: {
    mode,
    delayMs: Number(env.SIM_DELAY_MS ?? 3000),
    queryEnabled: env.SIM_QUERY_ENABLED !== '0',
  },
});

console.log(`[turnstile-simulator] ${sim.url} mode=${sim.state.config.mode} query=${sim.state.config.queryEnabled}`);
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => sim.close().then(() => process.exit(0)));
