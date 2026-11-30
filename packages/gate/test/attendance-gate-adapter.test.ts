import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTurnstileSimulator, type RunningSimulator } from '../../../apps/turnstile-simulator/src/server.ts';
import { createAttendanceGatePorts, createGatePorts, type AttendanceGateCommand } from '../src/index.ts';

let sim: RunningSimulator;
beforeAll(async () => {
  sim = await startTurnstileSimulator({ enableControl: true, config: { delayMs: 1500 } });
});
afterAll(() => sim.close());

const mode = (m: string, extra: object = {}) =>
  fetch(`${sim.url}/control/config`, { method: 'PUT', body: JSON.stringify({ mode: m, ...extra }) });

function tv1Command(over: Partial<AttendanceGateCommand> = {}): AttendanceGateCommand {
  return {
    commandId: randomUUID(),
    attemptId: randomUUID(),
    eventId: randomUUID(),
    stationId: 'BD-IN-01',
    controllerId: 'CTRL-BD-01',
    direction: 'IN',
    status: 'DISPATCHING',
    expiresAt: new Date(Date.now() + 2000).toISOString(),
    dispatchedAt: new Date().toISOString(),
    resolvedAt: null,
    errorCode: null,
    ...over,
  };
}

describe('createAttendanceGatePorts — khớp port của TV1', () => {
  it('executed → {status: EXECUTED} không có errorCode', async () => {
    await mode('executed', { queryEnabled: true });
    const { dispatcher } = createAttendanceGatePorts(await createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, queryStatus: 'auto' }));
    expect(await dispatcher.dispatch(tv1Command(), { deadlineMs: 1000 })).toEqual({ status: 'EXECUTED' });
  });

  it('tôn trọng deadlineMs của TV1: controller chậm 1,5 s, deadline 200 ms → UNKNOWN/GATE_TIMEOUT trong < 600 ms', async () => {
    await mode('delayed');
    const { dispatcher } = createAttendanceGatePorts(await createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, timeoutMs: 1500, queryStatus: true }));
    const t0 = performance.now();
    const r = await dispatcher.dispatch(tv1Command(), { deadlineMs: 200 });
    expect(r).toEqual({ status: 'UNKNOWN', errorCode: 'GATE_TIMEOUT' });
    expect(performance.now() - t0).toBeLessThan(600);
  });

  it('RecoverGateCommands của TV1: queryStatus sau response-lost → EXECUTED; lệnh lạ → FAILED/GATE_NOT_FOUND', async () => {
    await mode('response-lost', { queryEnabled: true });
    const p = createAttendanceGatePorts(await createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, queryStatus: 'auto' }));
    const cmd = tv1Command();
    expect((await p.dispatcher.dispatch(cmd, { deadlineMs: 1000 })).status).toBe('UNKNOWN');
    expect(await p.statusQuery!.queryStatus(cmd.commandId)).toEqual({ status: 'EXECUTED' });
    expect(await p.statusQuery!.queryStatus(randomUUID())).toEqual({ status: 'FAILED', errorCode: 'GATE_NOT_FOUND' });
    expect(sim.state.commands.get(cmd.commandId)?.open_count).toBe(1);
  });

  it('controller không có API tra cứu → statusQuery undefined (TV1 giữ UNKNOWN, chuyển bảo vệ)', async () => {
    await mode('executed', { queryEnabled: false });
    const p = createAttendanceGatePorts(await createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, queryStatus: 'auto' }));
    expect(p.statusQuery).toBeUndefined();
    await mode('executed', { queryEnabled: true });
  });

  it('lệnh TV1 đã quá expiresAt → REJECTED/GATE_COMMAND_EXPIRED, cổng không mở', async () => {
    await mode('executed');
    const { dispatcher } = createAttendanceGatePorts(await createGatePorts({ kind: 'http-turnstile', baseUrl: sim.url, queryStatus: true }));
    const cmd = tv1Command({ expiresAt: new Date(Date.now() - 1).toISOString() });
    expect(await dispatcher.dispatch(cmd, { deadlineMs: 1000 })).toEqual({ status: 'REJECTED', errorCode: 'GATE_COMMAND_EXPIRED' });
    expect(sim.state.commands.get(cmd.commandId)?.open_count).toBe(0);
  });
});
