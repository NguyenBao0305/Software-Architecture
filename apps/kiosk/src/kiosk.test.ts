import { describe, expect, it } from 'vitest';
import type { ScanRequest, ScanResult } from '@tmc/contracts';
import { HidScannerBuffer } from './hid-scanner.ts';
import { present } from './present.ts';
import { ScanClient, type PendingStore } from './scan-client.ts';

function result(over: Partial<ScanResult> = {}): ScanResult {
  return {
    request_id: 'r1',
    attempt_id: 'a1',
    event_id: 'e1',
    command_id: 'c1',
    attendance: 'RECORDED',
    gate: 'EXECUTED',
    sync: 'SYNCED',
    direction: 'IN',
    factory_id: 'BD',
    station_id: 'BD-IN-01',
    employee_id: 'EMP0001',
    occurred_at: '2026-11-24T01:00:00.000Z',
    vn_period: '2026-11',
    reason_code: 'OK',
    is_retry_replay: false,
    ...over,
  };
}

function memStore(): PendingStore & { items: ScanRequest[] } {
  const items: ScanRequest[] = [];
  return {
    items,
    save: (r) => items.push(r),
    remove: (id) => items.splice(0, items.length, ...items.filter((x) => x.request_id !== id)),
    list: () => [...items],
  };
}

type Step = (url: string, init: RequestInit) => Response | 'network';
function scriptedFetch(steps: Step[]) {
  const calls: { url: string; method: string; body?: string }[] = [];
  const f = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, method: init.method ?? 'GET', ...(typeof init.body === 'string' ? { body: init.body } : {}) });
    const step = steps.shift();
    if (!step) throw new Error('unexpected call');
    const out = step(url, init);
    if (out === 'network') throw new TypeError('fetch failed');
    return out;
  }) as unknown as typeof fetch;
  return { f, calls };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function client(f: typeof fetch, store = memStore()) {
  let n = 0;
  return {
    store,
    c: new ScanClient({
      credential: { station_id: 'BD-IN-01', key: 'k' },
      fetchImpl: f,
      store,
      newRequestId: () => `req-${++n}`,
      now: () => new Date('2026-11-24T01:00:00.000Z'),
      sleep: async () => {},
    }),
  };
}

describe('ScanClient — retry và tra cứu (TV5-03)', () => {
  it('thành công ngay: gửi kèm danh tính trạm, xoá request khỏi hàng chờ', async () => {
    const { f, calls } = scriptedFetch([() => json(200, result({ request_id: 'req-1' }))]);
    const { c, store } = client(f);
    const out = await c.submit('  tok  ');
    expect(out.kind).toBe('result');
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]!.body!)).toEqual({ request_id: 'req-1', qr_token: 'tok', kiosk_scanned_at: '2026-11-24T01:00:00.000Z' });
    expect(store.items).toHaveLength(0);
  });

  it('T05 phía kiosk: mất phản hồi → tra cứu theo request_id, lấy kết quả đã lưu, KHÔNG gửi token mới', async () => {
    const { f, calls } = scriptedFetch([
      () => 'network',
      (url) => (url.endsWith('/agent/v1/scans/req-1') ? json(200, result({ request_id: 'req-1', is_retry_replay: true })) : json(500, {})),
    ]);
    const { c } = client(f);
    const out = await c.submit('tok');
    expect(out.kind).toBe('result');
    if (out.kind === 'result') expect(out.recoveredByLookup).toBe(true);
    expect(calls.map((x) => x.method)).toEqual(['POST', 'GET']);
  });

  it('chưa tới Agent (tra cứu 404) → gửi lại NGUYÊN payload với cùng request_id', async () => {
    const { f, calls } = scriptedFetch([() => 'network', () => json(404, { error: 'NOT_FOUND' }), () => json(200, result({ request_id: 'req-1' }))]);
    const { c } = client(f);
    const out = await c.submit('tok');
    expect(out.kind).toBe('result');
    const posts = calls.filter((x) => x.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts[0]!.body).toBe(posts[1]!.body);
  });

  it('mất kết nối kéo dài → uncertain, giữ request để tra cứu sau; không bịa kết quả', async () => {
    const { f } = scriptedFetch(Array.from({ length: 10 }, () => () => 'network' as const));
    const { c, store } = client(f);
    const out = await c.submit('tok');
    expect(out.kind).toBe('uncertain');
    expect(store.items.map((x) => x.request_id)).toEqual(['req-1']);

    const second = scriptedFetch([() => json(200, result({ request_id: 'req-1' }))]);
    const c2 = new ScanClient({ credential: { station_id: 'BD-IN-01', key: 'k' }, fetchImpl: second.f, store, sleep: async () => {} });
    const again = await c2.deliver(store.list()[0]!);
    expect(again.kind).toBe('result');
    expect(JSON.parse(second.calls[0]!.body!).request_id).toBe('req-1');
    expect(store.items).toHaveLength(0);
  });

  it('409 REQUEST_CONFLICT → conflict; 503 CLOCK_UNTRUSTED (TV1) → hiển thị, không coi là đã ghi', async () => {
    const a = client(scriptedFetch([() => json(409, { error: 'REQUEST_CONFLICT', message: 'xung đột' })]).f);
    expect((await a.c.submit('t')).kind).toBe('conflict');
    const halted = result({ attendance: 'REJECTED', reason_code: 'CLOCK_UNTRUSTED', attempt_id: null, event_id: null, command_id: null, gate: 'NOT_APPLICABLE', sync: 'NOT_APPLICABLE' });
    const b = client(scriptedFetch([() => json(503, halted)]).f);
    const out = await b.c.submit('t');
    expect(out.kind).toBe('result');
    if (out.kind === 'result') expect(present(out.result).headline).toBe('Trạm tạm ngừng');
  });

  it('followGate: đọc lại kết quả tới khi cổng chốt, chỉ dùng GET', async () => {
    const { f, calls } = scriptedFetch([
      () => json(200, result({ gate: 'UNKNOWN' })),
      () => json(200, result({ gate: 'EXECUTED' })),
    ]);
    const { c } = client(f);
    const updates: string[] = [];
    const final = await c.followGate(result({ gate: 'DISPATCHING' }), {
      onUpdate: (r) => updates.push(r.gate),
    });
    expect(final.gate).toBe('EXECUTED');
    expect(updates).toEqual(['UNKNOWN', 'EXECUTED']);
    expect(calls.every((x) => x.method === 'GET')).toBe(true);
  });
});

describe('present() — tách công / cổng / sync', () => {
  it('T13: công đã ghi + cổng UNKNOWN → không báo "mời qua cổng", yêu cầu bảo vệ', () => {
    const p = present(result({ gate: 'UNKNOWN' }));
    expect(p.attendance.tone).toBe('ok');
    expect(p.gate.tone).toBe('warn');
    expect(p.headline).not.toBe('Mời qua cổng');
    expect(p.action).toMatch(/Bảo vệ/);
  });

  it('T13: ACCEPTED chưa xác nhận → cảnh báo, không xanh', () => {
    const p = present(result({ gate: 'ACCEPTED' }));
    expect(p.gate.tone).toBe('warn');
    expect(p.headlineTone).toBe('warn');
  });

  it('T10: mất WAN → công đã ghi nhưng sync PENDING hiển thị riêng', () => {
    const p = present(result({ sync: 'PENDING' }), 'LOCAL');
    expect(p.attendance.tone).toBe('ok');
    expect(p.sync.tone).toBe('warn');
    expect(p.sync.title).toMatch(/chờ gửi trung tâm/);
  });

  it('replay → không hợp lệ, hướng dẫn lấy mã mới', () => {
    const p = present(result({ event_id: null, command_id: null, attendance: 'REJECTED', reason_code: 'REPLAY_DETECTED', gate: 'NOT_APPLICABLE', sync: 'NOT_APPLICABLE' }));
    expect(p.headlineTone).toBe('bad');
    expect(p.attendance.detail).toMatch(/đã được sử dụng/);
  });
});

describe('present() — mã riêng của TV1', () => {
  it('SUPPORT_REQUIRED/PREVIOUS_COMMAND_UNKNOWN → cần bảo vệ hỗ trợ, không báo mời qua cổng', () => {
    const p = present(result({ attendance: 'SUPPORT_REQUIRED', reason_code: 'PREVIOUS_COMMAND_UNKNOWN', gate: 'NOT_APPLICABLE' }));
    expect(p.headlineTone).toBe('warn');
    expect(p.attendance.title).toMatch(/hỗ trợ/);
  });

  it('DUPLICATE_IGNORED vẫn có event_id lượt trước (TV1) nhưng không thêm công', () => {
    const p = present(result({ attendance: 'DUPLICATE_IGNORED', reason_code: 'DUPLICATE_WITHIN_10S', gate: 'NOT_APPLICABLE', sync: 'NOT_APPLICABLE' }));
    expect(p.headline).toBe('Đã ghi trước đó');
  });

  it('POLICY_UNAVAILABLE (đề xuất TV5) và DB_UNAVAILABLE → trạm tạm ngừng', () => {
    for (const reason_code of ['POLICY_UNAVAILABLE', 'DB_UNAVAILABLE'] as const) {
      expect(present(result({ attendance: 'REJECTED', reason_code, gate: 'NOT_APPLICABLE' })).headline).toBe('Trạm tạm ngừng');
    }
  });
});

describe('HidScannerBuffer', () => {
  it('chuỗi gõ nhanh + Enter → một lần quét', () => {
    const got: string[] = [];
    const h = new HidScannerBuffer({ onScan: (c) => got.push(c), minLength: 5 });
    'abcdefgh'.split('').forEach((k, i) => h.feed(k, i * 5));
    h.feed('Enter', 45);
    expect(got).toEqual(['abcdefgh']);
  });

  it('người gõ tay chậm không bị coi là quét', () => {
    const got: string[] = [];
    const h = new HidScannerBuffer({ onScan: (c) => got.push(c), minLength: 5 });
    'abcdefgh'.split('').forEach((k, i) => h.feed(k, i * 200));
    h.feed('Enter', 1800);
    expect(got).toEqual([]);
  });
});

describe('Quyết định A1, A3, A4', () => {
  it('A1: Agent chưa có /agent/v1/station (404/501) → station() trả null, không coi là mất kết nối', async () => {
    for (const status of [404, 501]) {
      const { c } = client(scriptedFetch([() => json(status, { error: 'NOT_FOUND' })]).f);
      expect(await c.station()).toBeNull();
    }
    const { c } = client(scriptedFetch([() => json(500, { error: 'INTERNAL' })]).f);
    await expect(c.station()).rejects.toThrow();
  });

  it('A3: mọi HTTP 503 = trạm tạm ngừng, kể cả mã lý do chưa biết', () => {
    const r = result({ attendance: 'REJECTED', reason_code: 'SOMETHING_NEW' as never, gate: 'NOT_APPLICABLE', attempt_id: null, event_id: null, command_id: null });
    expect(present(r, undefined, 503).headline).toBe('Trạm tạm ngừng');
    expect(present(r, undefined, 503).action).toMatch(/CHƯA được ghi công/);
  });

  it('A4: mã lý do lạ với HTTP 200 → không ghi công, hiện nguyên mã, không bao giờ thành công', () => {
    const p = present(result({ attendance: 'REJECTED', reason_code: 'SOMETHING_NEW' as never, gate: 'NOT_APPLICABLE' }), undefined, 200);
    expect(p.headlineTone).toBe('bad');
    expect(p.attendance.detail).toBe('SOMETHING_NEW');
  });
});

describe('result-model — màn kết quả kiosk', () => {
  it('ghi công: định danh = mã NV · chiều · giờ, không có dòng lý do; 3 trạng thái giữ riêng', async () => {
    const { fromScan } = await import('./result-model.ts');
    const r = result({ gate: 'UNKNOWN', sync: 'PENDING' });
    const m = fromScan(r, present(r, 'LOCAL'), { time: '08:00:00', latencyMs: 12 });
    expect(m.identity).toBe('EMP0001  ·  Vào  ·  08:00:00');
    expect(m.reason).toBeNull();
    expect(m.tone).toBe('warning');
    expect(m.statuses.map((s) => [s.key, s.tone])).toEqual([
      ['attendance', 'success'],
      ['gate', 'warning'],
      ['sync', 'warning'],
    ]);
  });

  it('từ chối: có dòng lý do, tông destructive; mất kết nối kiosk → cảnh báo, không báo đã ghi', async () => {
    const { fromScan, uncertain } = await import('./result-model.ts');
    const r = result({ attendance: 'REJECTED', reason_code: 'REPLAY_DETECTED', event_id: null, command_id: null, gate: 'NOT_APPLICABLE', sync: 'NOT_APPLICABLE' });
    const m = fromScan(r, present(r), { time: '08:00:00', latencyMs: null });
    expect(m.tone).toBe('destructive');
    expect(m.reason).toMatch(/đã được sử dụng/);
    const u = uncertain();
    expect(u.tone).toBe('warning');
    expect(u.statuses[0]!.text).toBe('Chưa rõ');
  });
});
