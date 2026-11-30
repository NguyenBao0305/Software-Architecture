import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTurnstileSimulator, type RunningSimulator } from '../../apps/turnstile-simulator/src/server.ts';
import { createAttendanceGatePorts, createGatePorts } from '../../packages/gate/src/index.ts';
import { executeScanWithTv4Qr, PreverifiedQrVerifier } from '../../packages/agent-wiring/src/index.ts';
import { fileUrl, locate } from './locate.ts';

const TV1 = locate('TMC_TV1_ROOT', 'packages/attendance/src/index.ts');
const TV4 = locate('TMC_TV4_ROOT', 'packages/qr/dist/central.js');

describe.skipIf(!TV1 || !TV4)('End-to-end: QR TV4 → cầu nối TV5 → use case TV1 → cổng TV5 → simulator', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let A: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let issuer: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let store: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let policy: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let bridge: PreverifiedQrVerifier<any>;
  let sim: RunningSimulator;
  let dir: string;
  let agentOffsetMs = 0;
  let policyAvailable = true;

  const clock = { now: () => new Date(Date.now() + agentOffsetMs), isTrusted: () => true };
  const tv4Clock = { read: () => ({ nowSeconds: Math.floor((Date.now() + agentOffsetMs) / 1000), trusted: true }) };

  function useCase(dispatcher: unknown) {
    return new A.ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: bridge,
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: store,
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher: dispatcher,
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function scan(stationId: string, requestId: string, qrToken: string): Promise<any> {
    const gate = createAttendanceGatePorts(await createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, queryStatus: 'auto' }));
    return executeScanWithTv4Qr({ useCase: useCase(gate.dispatcher), bridge, input: { stationId, requestId, qrToken }, factoryId: stationId.slice(0, 2) });
  }
  const issue = async (emp: string, factory = 'BD'): Promise<string> => (await issuer.issue(emp, factory)).token;

  beforeAll(async () => {
    A = await import(fileUrl(TV1!, 'packages/attendance/src/index.ts'));
    const central = await import(fileUrl(TV4!, 'packages/qr/dist/central.js'));
    const agent = await import(fileUrl(TV4!, 'packages/qr/dist/agent.js'));
    const keys = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
    issuer = new central.CentralQrIssuer('urn:tmc:central', 'e2e-1', keys.privateKey, tv4Clock);
    const verifier = new agent.AgentQrVerifier('urn:tmc:central', tv4Clock);
    const now = Math.floor(Date.now() / 1000);
    policy = { factoryId: 'BD', issuedAt: now - 60, expiresAt: now + 3600, publicKeys: new Map([['e2e-1', keys.publicKey]]) };
    bridge = new PreverifiedQrVerifier(verifier, () => (policyAvailable ? policy : null));
    sim = await startTurnstileSimulator({ enableControl: true });
  });
  afterAll(() => sim.close());
  beforeEach(async () => {
    agentOffsetMs = 0;
    policyAvailable = true;
    await fetch(`${sim.url}/control/reset`, { method: 'POST' });
    dir = mkdtempSync(join(tmpdir(), 'tmc-e2e-'));
    store = new A.SqliteAttendanceStore(join(dir, 'agent-bd.sqlite'));
    store.seedDefaultData();
  });
  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('token thật của TV4 → TV1 ghi công EMP0001, cổng EXECUTED, simulator mở 1 lần', async () => {
    const r = await scan('BD-IN-01', 'e2e-1', await issue('EMP0001'));
    expect(r.httpStatus).toBe(200);
    expect(r.attendance).toBe('RECORDED');
    expect(r.employee_id).toBe('EMP0001');
    expect(r.gate).toBe('EXECUTED');
    expect(sim.state.totalOpens()).toBe(1);
    expect(bridge.pendingCount()).toBe(0);
  });

  it('replay cùng token bằng request mới → REPLAY_DETECTED (sổ qr_redemptions của TV1), không lệnh mới', async () => {
    const t = await issue('EMP0001');
    await scan('BD-IN-01', 'e2e-a', t);
    const r = await scan('BD-OUT-01', 'e2e-b', t);
    expect(r.reason_code).toBe('REPLAY_DETECTED');
    expect(sim.state.commands.size).toBe(1);
  });

  it('T05: Agent đã qua exp, retry đúng request cũ → snapshot cũ; request mới cùng token → QR_EXPIRED', async () => {
    const t = await issue('EMP0002');
    const first = await scan('BD-IN-01', 'e2e-old', t);
    agentOffsetMs = 60_000;
    const again = await scan('BD-IN-01', 'e2e-old', t);
    expect(again.is_retry_replay).toBe(true);
    expect(again.event_id).toBe(first.event_id);
    const fresh = await scan('BD-IN-01', 'e2e-new', t);
    expect(fresh.reason_code).toBe('QR_EXPIRED');
    expect(sim.state.totalOpens()).toBe(1);
  });

  it('token cấp cho LA quét ở BD → WRONG_FACTORY; token bị sửa → QR_INVALID', async () => {
    const la = await issue('EMP0001', 'LA');
    expect((await scan('BD-IN-01', 'e2e-la', la)).reason_code).toBe('WRONG_FACTORY');
    const [h, p, s] = (await issue('EMP0001')).split('.');
    const claims = JSON.parse(Buffer.from(p!, 'base64url').toString());
    claims.sub = 'EMP0002';
    const forged = `${h}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${s}`;
    expect((await scan('BD-IN-01', 'e2e-forged', forged)).reason_code).toBe('QR_INVALID');
    expect(sim.state.commands.size).toBe(0);
  });

  it('policy không còn → 503 POLICY_UNAVAILABLE, use case TV1 không chạy, không công/lệnh', async () => {
    policyAvailable = false;
    const r = await scan('BD-IN-01', 'e2e-halt', await issue('EMP0001'));
    expect(r.httpStatus).toBe(503);
    expect(r.reason_code).toBe('POLICY_UNAVAILABLE');
    expect(await new A.QueryScanRetryUseCase(store, store).execute('BD-IN-01', 'e2e-halt')).toBeNull();
    expect(sim.state.commands.size).toBe(0);
  });
});
