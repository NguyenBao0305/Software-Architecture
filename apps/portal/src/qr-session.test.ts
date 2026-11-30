import { describe, expect, it } from 'vitest';
import type { FactoryId } from '@tmc/contracts';
import { PortalApiError, type IssuedQr } from './api.ts';
import { QrSession, type QrViewState } from './qr-session.ts';

function harness(issue: (f: FactoryId, n: number) => Promise<IssuedQr>) {
  let now = Date.parse('2026-11-24T08:00:00Z');
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  let calls = 0;
  const states: QrViewState[] = [];
  const session = new QrSession({
    issue: (f) => issue(f, ++calls),
    now: () => now,
    setTimeout: (fn, ms) => {
      timers.set(++seq, { at: now + ms, fn });
      return seq;
    },
    clearTimeout: (h) => timers.delete(h as number),
    onChange: (s) => states.push(s),
    retryMs: 3000,
  });
  async function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].fn();
      await new Promise((r) => setTimeout(r, 0));
    }
    now = end;
    await new Promise((r) => setTimeout(r, 0));
  }
  return { session, advance, states, calls: () => calls, now: () => now };
}

function token(serverNow: number, n: number, ttl = 30): IssuedQr {
  return { token: `tok-${n}`, expires_at: new Date(serverNow + ttl * 1000).toISOString(), server_date_ms: serverNow };
}

describe('createPortalApi — phân loại lỗi', () => {
  it('5xx không phải JSON (proxy không tới được Central) → network; 5xx JSON của API → server', async () => {
    const { createPortalApi } = await import('./api.ts');
    const mk = (res: Response) => createPortalApi({ getAccessToken: () => 't', fetchImpl: (async () => res) as unknown as typeof fetch });
    await expect(mk(new Response('', { status: 500 })).issueQrToken('BD')).rejects.toMatchObject({ kind: 'network' });
    await expect(
      mk(new Response(JSON.stringify({ reason_code: 'QR_ISSUE_UNAVAILABLE' }), { status: 503 })).issueQrToken('BD'),
    ).rejects.toMatchObject({ kind: 'server', message: 'Trung tâm tạm thời chưa cấp được mã' });
  });

  it('TV4: 403 FACTORY_ACCESS_DENIED → forbidden; 201 {token, expires_at} + header Date → server_date_ms', async () => {
    const { createPortalApi } = await import('./api.ts');
    const mk = (res: Response) => createPortalApi({ getAccessToken: () => 't', fetchImpl: (async () => res) as unknown as typeof fetch });
    await expect(mk(new Response(JSON.stringify({ reason_code: 'FACTORY_ACCESS_DENIED' }), { status: 403 })).issueQrToken('LA')).rejects.toMatchObject({
      kind: 'forbidden',
      message: 'Bạn không có quyền ra vào nhà máy này',
    });
    const ok = await mk(
      new Response(JSON.stringify({ token: 'a.b.c', expires_at: '2026-11-30T01:00:30.000Z' }), {
        status: 201,
        headers: { date: 'Mon, 30 Nov 2026 01:00:00 GMT', 'content-type': 'application/json' },
      }),
    ).issueQrToken('BD');
    expect(ok).toEqual({ token: 'a.b.c', expires_at: '2026-11-30T01:00:30.000Z', server_date_ms: Date.parse('2026-11-30T01:00:00.500Z') });
  });
});

describe('QrSession — QR động trên Portal', () => {
  it('xin token bằng issue() và tự đổi trước khi hết hạn', async () => {
    let h!: ReturnType<typeof harness>;
    h = harness(async (_f, n) => token(h.now(), n));
    await h.session.start('BD');
    expect(h.session.view.phase).toBe('active');
    expect(h.session.view.token).toBe('tok-1');
    expect(h.session.view.remainingSeconds).toBe(30);
    await h.advance(25_000);
    expect(h.calls()).toBe(2);
    expect(h.session.view.token).toBe('tok-2');
    await h.advance(25_000);
    expect(h.session.view.token).toBe('tok-3');
    expect(h.session.view.issuedCount).toBe(3);
  });

  it('T16: mất mạng khi refresh → giữ mã cũ tới đúng exp, sau đó xoá mã và báo cần hỗ trợ', async () => {
    let offline = false;
    let h!: ReturnType<typeof harness>;
    h = harness(async (_f, n) => {
      if (offline) throw new PortalApiError('network', 0, 'Không kết nối được máy chủ');
      return token(h.now(), n);
    });
    await h.session.start('BD');
    offline = true;
    await h.advance(25_000);
    expect(h.session.view.phase).toBe('offline-valid');
    expect(h.session.view.token).toBe('tok-1');
    expect(h.session.view.remainingSeconds).toBe(5);

    await h.advance(4_999);
    expect(h.session.view.token).toBe('tok-1');

    await h.advance(1);
    const v = h.session.view;
    expect(v.phase).toBe('expired-offline');
    expect(v.token).toBeNull();
    expect(v.remainingSeconds).toBe(0);
  });

  it('có mạng lại → tự lấy mã mới (thử lại định kỳ)', async () => {
    let offline = true;
    let h!: ReturnType<typeof harness>;
    h = harness(async (_f, n) => {
      if (offline) throw new PortalApiError('network', 0, 'x');
      return token(h.now(), n);
    });
    await h.session.start('BD');
    expect(h.session.view.phase).toBe('expired-offline');
    offline = false;
    await h.advance(3000);
    expect(h.session.view.phase).toBe('active');
    expect(h.session.view.token).not.toBeNull();
  });

  it('phiên hết hạn (401) → unauthenticated, dừng xin mã', async () => {
    const h = harness(async () => {
      throw new PortalApiError('unauthenticated', 401, 'hết phiên');
    });
    await h.session.start('BD');
    expect(h.session.view.phase).toBe('unauthenticated');
    await h.advance(60_000);
    expect(h.calls()).toBe(1);
  });

  it('không có quyền nhà máy (403) → forbidden, không hiển thị mã', async () => {
    const h = harness(async () => {
      throw new PortalApiError('forbidden', 403, 'Không có quyền');
    });
    await h.session.start('LA');
    expect(h.session.view.phase).toBe('forbidden');
    expect(h.session.view.token).toBeNull();
  });

  it('đếm ngược theo đồng hồ server khi điện thoại lệch giờ', async () => {
    let h!: ReturnType<typeof harness>;
    h = harness(async (_f, n) => token(h.now() + 10_000, n));
    await h.session.start('BD');
    expect(h.session.view.remainingSeconds).toBe(30);
    await h.advance(10_000);
    expect(h.session.view.remainingSeconds).toBe(20);
  });

  it('stop() (ẩn ứng dụng) huỷ hẹn giờ, không xin thêm mã', async () => {
    let h!: ReturnType<typeof harness>;
    h = harness(async (_f, n) => token(h.now(), n));
    await h.session.start('BD');
    h.session.stop();
    await h.advance(120_000);
    expect(h.calls()).toBe(1);
    expect(h.session.view.token).toBeNull();
  });
});
