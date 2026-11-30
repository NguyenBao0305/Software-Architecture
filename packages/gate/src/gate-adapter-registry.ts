import { FakeGateAdapter, FakeGateAdapterWithQuery } from './fake-gate-adapter.ts';
import {
  fetchTurnstileCapabilities,
  HttpTurnstileSender,
  HttpTurnstileSenderWithQuery,
} from './http-turnstile-adapter.ts';
import type { Clock, GatePorts } from './ports.ts';

export type GateAdapterConfig =
  | {
      kind: 'http-turnstile';
      baseUrl: string;
      timeoutMs?: number;
      queryStatus?: boolean | 'auto';
    }
  | { kind: 'fake'; queryStatus?: boolean };

type Factory = (config: GateAdapterConfig, clock?: Clock) => Promise<GatePorts>;

const factories = new Map<GateAdapterConfig['kind'], Factory>();

export function registerGateAdapter(kind: GateAdapterConfig['kind'], factory: Factory): void {
  factories.set(kind, factory);
}

registerGateAdapter('http-turnstile', async (config, clock) => {
  if (config.kind !== 'http-turnstile') throw new Error('config mismatch');
  let query = config.queryStatus ?? 'auto';
  if (query === 'auto') query = (await fetchTurnstileCapabilities(config.baseUrl))?.query_status ?? false;
  const opts = { baseUrl: config.baseUrl, ...(config.timeoutMs ? { timeoutMs: config.timeoutMs } : {}), ...(clock ? { clock } : {}) };
  if (query) {
    const a = new HttpTurnstileSenderWithQuery(opts);
    return { name: 'http-turnstile+query', sender: a, statusQuery: a, capabilities: { query_status: true } };
  }
  return { name: 'http-turnstile', sender: new HttpTurnstileSender(opts), capabilities: { query_status: false } };
});

registerGateAdapter('fake', async (config, clock) => {
  const withQuery = config.kind === 'fake' && config.queryStatus === true;
  const opts = clock ? { clock } : {};
  if (withQuery) {
    const a = new FakeGateAdapterWithQuery(opts);
    return { name: 'fake+query', sender: a, statusQuery: a, capabilities: { query_status: true } };
  }
  return { name: 'fake', sender: new FakeGateAdapter(opts), capabilities: { query_status: false } };
});

export async function createGatePorts(config: GateAdapterConfig, clock?: Clock): Promise<GatePorts> {
  const f = factories.get(config.kind);
  if (!f) throw new Error(`Chưa đăng ký gate adapter: ${config.kind}`);
  return f(config, clock);
}
