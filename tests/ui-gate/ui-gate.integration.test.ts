import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ScanRequest, SimulatorMode } from '@tmc/contracts';
import { startTurnstileSimulator, type RunningSimulator } from '../../apps/turnstile-simulator/src/server.ts';
import { startMockApi, type RunningMockApi } from '../../apps/dev-mock-api/src/server.ts';
import { createPortalApi, PortalApiError, type PortalApi } from '../../apps/portal/src/api.ts';
import { ScanClient } from '../../apps/kiosk/src/scan-client.ts';

let sim: RunningSimulator;
let api: RunningMockApi;

beforeAll(async () => {
  sim = await startTurnstileSimulator({ enableControl: true, config: { delayMs: 2500 } });
});
afterAll(() => sim.close());

async function startApi(): Promise<RunningMockApi> {
  return startMockApi({
    gate: { kind: 'http-turnstile', baseUrl: sim.url, timeoutMs: 400, queryStatus: 'auto' },
    enableDevControl: true,
    syncIntervalMs: 100,
  });
}

beforeEach(async () => {
  await fetch(`${sim.url}/control/reset`, { method: 'POST' });
  api = await startApi();
});
afterEach(() => api.close());

const setMode = (mode: SimulatorMode) => fetch(`${sim.url}/control/config`, { method: 'PUT', body: JSON.stringify({ mode }) });
const opens = () => sim.state.totalOpens();
const dev = (path: string, body: unknown) => fetch(`${api.url}${path}`, { method: 'POST', body: JSON.stringify(body) });
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function portal(username: string): Promise<PortalApi> {
  let token: string | null = null;
  const p = createPortalApi({ baseUrl: api.url, getAccessToken: () => token });
  token = (await p.login(username, 'demo123')).access_token;
  return p;
}
const kiosk = (station: string) =>
  new ScanClient({ baseUrl: api.url, credential: { station_id: station, key: `dev-key-${station}` }, sleep: (ms) => wait(Math.min(ms, 50)) });

describe('P0 phía UI: đăng nhập → QR → kiosk → cổng → lịch sử', () => {
  it('một lượt hợp lệ: công RECORDED, cổng EXECUTED, simulator mở đúng 1 lần, lịch sử thấy sau sync', async () => {
    const an = await portal('nv.an');
    const qr = await an.issueQrToken('BD');
    expect(Object.keys(qr).sort()).toEqual(['expires_at', 'server_date_ms', 'token']);
    expect(JSON.parse(Buffer.from(qr.token.split('.')[0]!, 'base64url').toString()).typ).toBe('tmc-attendance-qr+jwt');
    const claims = JSON.parse(Buffer.from(qr.token.split('.')[1]!, 'base64url').toString());
    expect(claims.exp - claims.iat).toBe(30);
    expect(claims.sub).toBe('EMP0001');

    const out = await kiosk('BD-IN-01').submit(qr.token);
    expect(out.kind).toBe('result');
    if (out.kind !== 'result') return;
    expect(out.result.attendance).toBe('RECORDED');
    expect(out.result.direction).toBe('IN');
    expect(out.result.gate).toBe('EXECUTED');
    expect(out.result.employee_id).toBe('EMP0001');
    expect(out.result.reason_code).toBe('OK');
    expect(opens()).toBe(1);

    await wait(300);
    const h = await an.history(1, 20);
    expect(h.items.map((i) => i.event_id)).toEqual([out.result.event_id]);
    expect(h.items[0]!.occurred_at).toBe(out.result.occurred_at);
    expect(h.items[0]!.vn_period).toBe(out.result.vn_period);
    expect(h.pagination).toMatchObject({ page: 1, limit: 20, total: 1 });
  });

  it('replay token bằng request mới → REPLAY_DETECTED; quét lặp 10 giây bằng token mới → DUPLICATE_IGNORED; không thêm lệnh', async () => {
    const an = await portal('nv.an');
    const t1 = await an.issueQrToken('BD');
    await kiosk('BD-IN-01').submit(t1.token);
    expect(opens()).toBe(1);

    const replay = await kiosk('BD-OUT-01').submit(t1.token);
    expect(replay.kind === 'result' && replay.result.reason_code).toBe('REPLAY_DETECTED');

    const t2 = await an.issueQrToken('BD');
    const dup = await kiosk('BD-IN-01').submit(t2.token);
    expect(dup.kind === 'result' && dup.result.attendance).toBe('DUPLICATE_IGNORED');
    expect(dup.kind === 'result' && dup.result.reason_code).toBe('DUPLICATE_WITHIN_10S');
    expect(dup.kind === 'result' && dup.result.gate).toBe('NOT_APPLICABLE');
    expect(dup.kind === 'result' && dup.result.command_id).toBeNull();

    const t3 = await an.issueQrToken('BD');
    const out = await kiosk('BD-OUT-01').submit(t3.token);
    expect(out.kind === 'result' && out.result.attendance).toBe('RECORDED');
    expect(opens()).toBe(2);
  });

  it('token nhà máy LA quét tại BD → WRONG_FACTORY; token bị sửa → QR_INVALID (mã TV1)', async () => {
    const binh = await portal('nv.binh');
    const la = await binh.issueQrToken('LA');
    const wrong = await kiosk('BD-IN-01').submit(la.token);
    expect(wrong.kind === 'result' && wrong.result.reason_code).toBe('WRONG_FACTORY');

    const bd = await binh.issueQrToken('BD');
    const [h, p, s] = bd.token.split('.');
    const claims = JSON.parse(Buffer.from(p!, 'base64url').toString());
    claims.exp += 3600;
    const forged = `${h}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.${s}`;
    const bad = await kiosk('BD-IN-01').submit(forged);
    expect(bad.kind === 'result' && bad.result.reason_code).toBe('QR_INVALID');
    expect(opens()).toBe(0);
  });

  it('Portal không xin được mã ở nhà máy không có quyền (403)', async () => {
    const an = await portal('nv.an');
    await expect(an.issueQrToken('LA')).rejects.toMatchObject({ kind: 'forbidden' });
  });
});

describe('Mất kết nối và cổng chưa rõ (T05, T10, T13, T15, T16, T23)', () => {
  it('T10: mất WAN → công ghi cục bộ, sync PENDING, Agent LOCAL; nối lại → SYNCED, Central có đúng 1 công', async () => {
    const binh = await portal('nv.binh');
    await dev('/dev/agents/BD/wan', { up: false });
    const k = kiosk('BD-IN-01');
    expect((await k.station())!.agent_mode).toBe('LOCAL');

    const out = await k.submit((await binh.issueQrToken('BD')).token);
    if (out.kind !== 'result') throw new Error(out.kind);
    expect(out.result.attendance).toBe('RECORDED');
    expect(out.result.sync).toBe('PENDING');
    await wait(300);
    expect((await binh.history(1, 20)).pagination.total).toBe(0);

    await dev('/dev/agents/BD/wan', { up: true });
    await wait(300);
    expect((await k.lookup(out.result.request_id))!.sync).toBe('SYNCED');
    const h = await binh.history(1, 20);
    expect(h.pagination.total).toBe(1);
    expect(h.items[0]!.occurred_at).toBe(out.result.occurred_at);
    expect(h.items[0]!.mode).toBe('OFFLINE');
  });

  it('T05 (phía kiosk): commit rồi mất phản hồi → kiosk tra cứu, nhận kết quả cũ; 1 công, 1 lần mở', async () => {
    const an = await portal('nv.an');
    await dev('/dev/agents/BD/drop-next-response', {});
    const out = await kiosk('BD-IN-01').submit((await an.issueQrToken('BD')).token);
    if (out.kind !== 'result') throw new Error(out.kind);
    expect(out.recoveredByLookup).toBe(true);
    expect(out.result.attendance).toBe('RECORDED');
    expect(api.agents.BD.counts().events).toBe(1);
    expect(opens()).toBe(1);
  });

  it('T05 (phía kiosk): retry cùng request sau khi token hết hạn vẫn trả kết quả cũ; request mới bị từ chối', async () => {
    let offsetMs = 0;
    await api.close();
    api = await startMockApi({
      gate: { kind: 'http-turnstile', baseUrl: sim.url, timeoutMs: 400, queryStatus: 'auto' },
      enableDevControl: true,
      syncIntervalMs: 100,
      now: () => new Date(Date.now() + offsetMs),
    });
    const saved: ScanRequest[] = [];
    const k = new ScanClient({
      baseUrl: api.url,
      credential: { station_id: 'BD-IN-01', key: 'dev-key-BD-IN-01' },
      store: { save: (r) => saved.push(r), remove: () => {}, list: () => saved },
    });
    const an = await portal('nv.an');
    const qr = await an.issueQrToken('BD');
    const first = await k.submit(qr.token);
    if (first.kind !== 'result') throw new Error(first.kind);

    offsetMs = 60_000;
    const again = await k.deliver(saved[0]!);
    if (again.kind !== 'result') throw new Error(again.kind);
    expect(again.result.is_retry_replay).toBe(true);
    expect(again.result.event_id).toBe(first.result.event_id);

    const sameHash = await k.deliver({ ...saved[0]!, kiosk_scanned_at: new Date().toISOString() });
    expect(sameHash.kind === 'result' && sameHash.result.is_retry_replay).toBe(true);
    const other = await an.issueQrToken('BD');
    const conflict = await k.deliver({ ...saved[0]!, qr_token: other.token });
    expect(conflict.kind).toBe('conflict');

    const fresh = await k.submit(qr.token);
    expect(fresh.kind === 'result' && fresh.result.reason_code).toBe('QR_EXPIRED');
    expect(api.agents.BD.counts().events).toBe(1);
    expect(opens()).toBe(1);
  });

  it('T13: controller chỉ ACK tiếp nhận → cổng ACCEPTED, công vẫn RECORDED, không retry mù', async () => {
    await setMode('accepted-only');
    const an = await portal('nv.an');
    const out = await kiosk('BD-IN-01').submit((await an.issueQrToken('BD')).token);
    if (out.kind !== 'result') throw new Error(out.kind);
    expect(out.result.attendance).toBe('RECORDED');
    expect(out.result.gate).toBe('ACCEPTED');
    expect(opens()).toBe(0);
    expect(sim.state.commands.size).toBe(1);
    expect([...sim.state.commands.values()][0]!.delivery_count).toBe(1);
  });

  it('T13: cổng mở nhưng mất phản hồi → UNKNOWN; kiosk đọc lại được EXECUTED qua tra cứu; mở đúng 1 lần', async () => {
    await setMode('response-lost');
    const an = await portal('nv.an');
    const k = new ScanClient({ baseUrl: api.url, credential: { station_id: 'BD-IN-01', key: 'dev-key-BD-IN-01' } });
    const out = await k.submit((await an.issueQrToken('BD')).token);
    if (out.kind !== 'result') throw new Error(out.kind);
    expect(out.result.attendance).toBe('RECORDED');
    expect(out.result.gate).toBe('UNKNOWN');
    const final = await k.followGate(out.result, { intervalMs: 300, maxPolls: 10, onUpdate: () => {} });
    expect(final.gate).toBe('EXECUTED');
    expect(opens()).toBe(1);
  });

  it('T23: controller tắt API tra cứu → Agent không tra cứu; UNKNOWN giữ nguyên để bảo vệ xác minh', async () => {
    await fetch(`${sim.url}/control/config`, { method: 'PUT', body: JSON.stringify({ queryEnabled: false, mode: 'response-lost' }) });
    await api.close();
    api = await startApi();
    const k = kiosk('BD-IN-01');
    expect((await k.station())!.gate_capabilities.query_status).toBe(false);
    const an = await portal('nv.an');
    const out = await k.submit((await an.issueQrToken('BD')).token);
    if (out.kind !== 'result') throw new Error(out.kind);
    expect(out.result.gate).toBe('UNKNOWN');
    await wait(1500);
    expect((await k.lookup(out.result.request_id))!.gate).toBe('UNKNOWN');
    expect(opens()).toBe(1);
    await fetch(`${sim.url}/control/config`, { method: 'PUT', body: JSON.stringify({ queryEnabled: true }) });
  });

  it('T15: policy hết hạn → 503, REJECTED/POLICY_UNAVAILABLE (đề xuất TV5), không công/lệnh', async () => {
    const an = await portal('nv.an');
    await dev('/dev/agents/BD/policy', { expires_in_seconds: 0 });
    const out = await kiosk('BD-IN-01').submit((await an.issueQrToken('BD')).token);
    if (out.kind !== 'result') throw new Error(out.kind);
    expect(out.http).toBe(503);
    expect(out.result.attendance).toBe('REJECTED');
    expect(out.result.reason_code).toBe('POLICY_UNAVAILABLE');
    expect(api.agents.BD.counts().events).toBe(0);
    expect(opens()).toBe(0);
  });

  it('T16: điện thoại không tới được Central → Portal nhận lỗi network (UI chuyển offline/expired, không có mã dự phòng)', async () => {
    const an = await portal('nv.an');
    await dev('/dev/central', { unreachable: true });
    const err = await an.issueQrToken('BD').catch((e) => e);
    expect(err).toBeInstanceOf(PortalApiError);
    expect((err as PortalApiError).kind).toBe('network');
    await dev('/dev/central', { unreachable: false });
  });

  it('kiosk không xác thực được → device-error (không có danh tính trạm giả)', async () => {
    const fake = new ScanClient({ baseUrl: api.url, credential: { station_id: 'BD-IN-01', key: 'wrong' } });
    expect((await fake.submit('x'.repeat(40))).kind).toBe('device-error');
  });
});
