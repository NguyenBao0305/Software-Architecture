import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ScanResult } from '@tmc/contracts';
import { startTurnstileSimulator, type RunningSimulator } from '../../apps/turnstile-simulator/src/server.ts';
import { createAttendanceGatePorts, createGatePorts, type GateDispatcherPort } from '../../packages/gate/src/index.ts';
import { present } from '../../apps/kiosk/src/present.ts';
import { fileUrl, locate } from './locate.ts';

const TV1 = locate('TMC_TV1_ROOT', 'packages/attendance/src/index.ts');

type Tv1Result = ScanResult & { httpStatus: number };

describe.skipIf(!TV1)('TV1 ScanAttendanceUseCase + gate adapter TV5 + simulator', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let A: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let store: any;
  let sim: RunningSimulator;
  let dir: string;

  const clock = { now: () => new Date(), isTrusted: () => true };
  const verifier = {
    verify(qrToken: string, expectedFactoryId: string, now: Date) {
      try {
        const t = JSON.parse(qrToken) as { iss: string; sub: string; aud: string; jti: string; expMs: number };
        if (t.aud !== expectedFactoryId) return { valid: false, reasonCode: 'WRONG_FACTORY', employeeId: t.sub, issuer: t.iss, jti: t.jti };
        if (now.getTime() >= t.expMs) return { valid: false, reasonCode: 'QR_EXPIRED', employeeId: t.sub, issuer: t.iss, jti: t.jti };
        return { valid: true, issuer: t.iss, jti: t.jti, employeeId: t.sub, factoryId: t.aud };
      } catch {
        return { valid: false, reasonCode: 'QR_INVALID' };
      }
    },
  };
  const token = (sub = 'EMP0001') => JSON.stringify({ iss: 'urn:tmc:central', sub, aud: 'BD', jti: randomUUID(), expMs: Date.now() + 30_000 });
  const mode = (m: string, extra: object = {}) => fetch(`${sim.url}/control/config`, { method: 'PUT', body: JSON.stringify({ mode: m, ...extra }) });
  const gatePorts = async () => createAttendanceGatePorts(await createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, queryStatus: 'auto' }));

  function useCase(dispatcher: GateDispatcherPort) {
    return new A.ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: verifier,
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
  const scan = (d: GateDispatcherPort, stationId: string, requestId: string, qrToken: string): Promise<Tv1Result> =>
    useCase(d).execute({ stationId, requestId, qrToken });
  const forUi = (r: Tv1Result): ScanResult => {
    const { httpStatus: _h, ...rest } = r;
    return rest;
  };
  const sendThenHang = (real: GateDispatcherPort): GateDispatcherPort => ({
    async dispatch(cmd, opt) {
      await real.dispatch(cmd, opt);
      return new Promise(() => {});
    },
  });

  beforeAll(async () => {
    A = await import(fileUrl(TV1!, 'packages/attendance/src/index.ts'));
    sim = await startTurnstileSimulator({ enableControl: true, config: { delayMs: 1500 } });
  });
  afterAll(() => sim.close());
  beforeEach(async () => {
    await fetch(`${sim.url}/control/reset`, { method: 'POST' });
    dir = mkdtempSync(join(tmpdir(), 'tmc-compat-'));
    store = new A.SqliteAttendanceStore(join(dir, 'agent-bd.sqlite'));
    store.seedDefaultData();
  });
  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('executed: TV1 ghi công rồi gửi lệnh qua adapter TV5; simulator mở 1 lần; kiosk hiển thị "Mời qua cổng"', async () => {
    const res = await scan((await gatePorts()).dispatcher, 'BD-IN-01', 'r1', token());
    expect(res.httpStatus).toBe(200);
    expect(res.attendance).toBe('RECORDED');
    expect(res.gate).toBe('EXECUTED');
    const cmd = sim.state.commands.get(res.command_id!);
    expect(cmd?.open_count).toBe(1);
    expect(cmd?.station_id).toBe('BD-IN-01');
    expect(present(forUi(res)).headline).toBe('Mời qua cổng');
  });

  it('accepted-only / response-lost: TV1 lưu ACCEPTED / UNKNOWN, kiosk yêu cầu bảo vệ; replay không tạo lệnh mới', async () => {
    const gate = await gatePorts();
    await mode('accepted-only');
    const a = await scan(gate.dispatcher, 'BD-IN-01', 'r-acc', token('EMP0001'));
    expect(a.gate).toBe('ACCEPTED');
    expect(present(forUi(a)).headlineTone).toBe('warn');

    await mode('response-lost');
    const t = token('EMP0002');
    const u = await scan(gate.dispatcher, 'BD-IN-01', 'r-lost', t);
    expect(u.attendance).toBe('RECORDED');
    expect(u.gate).toBe('UNKNOWN');
    expect(sim.state.commands.get(u.command_id!)?.open_count).toBe(1);
    expect(present(forUi(u)).action).toMatch(/Bảo vệ/);

    const before = sim.state.commands.size;
    const replay = await scan(gate.dispatcher, 'BD-OUT-01', 'r-replay', t);
    expect(replay.reason_code).toBe('REPLAY_DETECTED');
    expect(sim.state.commands.size).toBe(before);
    expect(present(forUi(replay)).attendance.detail).toMatch(/đã được sử dụng/);
  });

  it('T14: chết lúc DISPATCHING → RecoverGateCommands (TV1) dùng statusQuery (TV5) → EXECUTED, không gửi lại', async () => {
    const real = await gatePorts();
    void scan(sendThenHang(real.dispatcher), 'BD-IN-01', 'r-crash', token());
    await new Promise((r) => setTimeout(r, 300));
    expect(sim.state.commands.size).toBe(1);
    const commandId = [...sim.state.commands.keys()][0]!;

    const recover = new A.RecoverGateCommandsUseCase({
      clock,
      txManager: store,
      gateCommandRepo: store,
      attemptRepo: store,
      scanStateRepo: store,
      statusQuery: real.statusQuery,
    });
    expect((await recover.recover('startup')).resolvedDispatching).toBe(1);
    const snap = await new A.QueryScanRetryUseCase(store, store).execute('BD-IN-01', 'r-crash');
    expect(snap.command_id).toBe(commandId);
    expect(snap.gate).toBe('EXECUTED');
    expect(sim.state.commands.get(commandId)?.delivery_count).toBe(1);
    expect(sim.state.commands.get(commandId)?.open_count).toBe(1);
  });

  it('T14: controller không có API tra cứu → statusQuery undefined, RecoverGateCommands giữ UNKNOWN', async () => {
    await mode('executed', { queryEnabled: false });
    const real = await gatePorts();
    expect(real.statusQuery).toBeUndefined();
    void scan(sendThenHang(real.dispatcher), 'BD-IN-01', 'r-crash2', token());
    await new Promise((r) => setTimeout(r, 300));
    const recover = new A.RecoverGateCommandsUseCase({ clock, txManager: store, gateCommandRepo: store, attemptRepo: store, scanStateRepo: store });
    await recover.recover('startup');
    const snap = await new A.QueryScanRetryUseCase(store, store).execute('BD-IN-01', 'r-crash2');
    expect(snap.gate).toBe('UNKNOWN');
    await mode('executed', { queryEnabled: true });
  });
});
