import { describe, expect, it } from 'vitest';
import type { SimulatorMode } from '@tmc/contracts';
import { startTurnstileSimulator, type RunningSimulator } from '../../../apps/turnstile-simulator/src/server.ts';
import {
  createGatePorts,
  FakeGateAdapter,
  HttpTurnstileSender,
  type GatePorts,
} from '../src/index.ts';
import { cmd, gateContractSuite } from './gate-contract.suite.ts';

let sim: RunningSimulator;
gateContractSuite('http-turnstile + simulator', {
  async setup() {
    sim = await startTurnstileSimulator({ enableControl: true, config: { delayMs: 800 } });
  },
  teardown: () => sim.close(),
  async ports({ query }) {
    await fetch(`${sim.url}/control/config`, { method: 'PUT', body: JSON.stringify({ queryEnabled: query }) });
    return createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, timeoutMs: 300, queryStatus: 'auto' });
  },
  async setMode(mode: SimulatorMode) {
    await fetch(`${sim.url}/control/config`, { method: 'PUT', body: JSON.stringify({ mode }) });
  },
  async opens(id) {
    return sim.state.commands.get(id)?.open_count ?? 0;
  },
});

let fakePorts: GatePorts;
let fakeQueryPorts: GatePorts;
gateContractSuite('fake in-process', {
  async setup() {
    fakePorts = await createGatePorts({ kind: 'fake', queryStatus: false });
    fakeQueryPorts = await createGatePorts({ kind: 'fake', queryStatus: true });
  },
  async teardown() {},
  async ports({ query }) {
    return query ? fakeQueryPorts : fakePorts;
  },
  async setMode(mode) {
    (fakePorts.sender as FakeGateAdapter).mode = mode;
    (fakeQueryPorts.sender as FakeGateAdapter).mode = mode;
  },
  async opens(id) {
    return (fakePorts.sender as FakeGateAdapter).openCount(id) + (fakeQueryPorts.sender as FakeGateAdapter).openCount(id);
  },
});

describe('HttpTurnstileSender — lỗi mạng', () => {
  it('controller không chạy (ECONNREFUSED) → FAILED/UNREACHABLE: chắc chắn cổng không mở', async () => {
    const { createServer } = await import('node:net');
    const port = await new Promise<number>((resolve) => {
      const srv = createServer().listen(0, '127.0.0.1', () => {
        const p = (srv.address() as { port: number }).port;
        srv.close(() => resolve(p));
      });
    });
    const s = new HttpTurnstileSender({ baseUrl: `http://127.0.0.1:${port}`, timeoutMs: 3000 });
    const out = await s.send(cmd());
    expect(out.status).toBe('FAILED');
    expect(out.reason).toBe('UNREACHABLE');
  });

  it('sender không có API tra cứu không lộ phương thức queryStatus (ISP)', () => {
    const s = new HttpTurnstileSender({ baseUrl: 'http://127.0.0.1:1' });
    expect('queryStatus' in s).toBe(false);
  });
});

describe('Simulator — giữ trạng thái qua restart (T14)', () => {
  it('restart với state file: gửi lại command cũ không mở lần 2', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const file = join(mkdtempSync(join(tmpdir(), 'tmc-sim-')), 'state.json');

    const s1 = await startTurnstileSimulator({ stateFile: file });
    const p1 = await createGatePorts({ kind: 'http-turnstile', baseUrl: s1.url, queryStatus: true });
    const c = cmd();
    expect((await p1.sender.send(c)).status).toBe('EXECUTED');
    await s1.close();

    const s2 = await startTurnstileSimulator({ stateFile: file });
    const p2 = await createGatePorts({ kind: 'http-turnstile', baseUrl: s2.url, queryStatus: true });
    expect((await p2.statusQuery!.queryStatus(c.command_id)).status).toBe('EXECUTED');
    expect((await p2.sender.send(c)).status).toBe('EXECUTED');
    expect(s2.state.commands.get(c.command_id)?.open_count).toBe(1);
    expect(s2.state.commands.get(c.command_id)?.delivery_count).toBe(2);
    await s2.close();
  });

  it('/control bị khoá khi không bật profile test', async () => {
    const s = await startTurnstileSimulator({ enableControl: false });
    const r = await fetch(`${s.url}/control/config`, { method: 'PUT', body: '{"mode":"rejected"}' });
    expect(r.status).toBe(403);
    await s.close();
  });
});
