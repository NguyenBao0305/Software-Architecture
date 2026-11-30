import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPortalApi, PortalApiError } from '../../apps/portal/src/api.ts';
import { QrSession, type QrViewState } from '../../apps/portal/src/qr-session.ts';
import { fileUrl, locate } from './locate.ts';

const TV4 = locate('TMC_TV4_ROOT', 'packages/qr/dist/central.js');

describe.skipIf(!TV4)('TV4 createQrIssueRouter ↔ Portal TV5', () => {
  let server: Server;
  let base = '';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let verifier: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let policy: any;
  const audits: string[] = [];

  beforeAll(async () => {
    const central = await import(fileUrl(TV4!, 'packages/qr/dist/central.js'));
    const agent = await import(fileUrl(TV4!, 'packages/qr/dist/agent.js'));
    const express = createRequire(join(TV4!, 'packages/qr/package.json'))('express');
    const keys = (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify'])) as CryptoKeyPair;
    const clock = { read: () => ({ nowSeconds: Math.floor(Date.now() / 1000), trusted: true }) };
    const issuer = new central.CentralQrIssuer('urn:tmc:central', 'compat-1', keys.privateKey, clock);
    verifier = new agent.AgentQrVerifier('urn:tmc:central', clock);
    const now = Math.floor(Date.now() / 1000);
    policy = { factoryId: 'BD', issuedAt: now - 60, expiresAt: now + 3600, publicKeys: new Map([['compat-1', keys.publicKey]]) };

    const app = express();
    app.use(
      central.createQrIssueRouter({
        authenticatedEmployee: async (req: { get(h: string): string | undefined }) =>
          req.get('authorization') === 'Bearer emp1' ? { employeeRef: 'EMP0001' } : null,
        mayIssue: async (_e: string, f: string) => f === 'BD',
        audit: async (e: { outcome: string; factoryId: string }) => void audits.push(`${e.outcome}:${e.factoryId}`),
        issuer,
      }),
    );
    server = await new Promise<Server>((r) => {
      const s = app.listen(0, '127.0.0.1', () => r(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const portal = (token: string | null) => createPortalApi({ baseUrl: base, getAccessToken: () => token });

  it('201: Portal đọc đúng {token, expires_at}, lấy giờ server từ header Date; token qua được AgentQrVerifier (TV4)', async () => {
    const t = await portal('emp1').issueQrToken('BD');
    expect(Date.parse(t.expires_at) - Date.now()).toBeGreaterThan(25_000);
    expect(t.server_date_ms).not.toBeNull();
    const v = await verifier.verify(t.token, 'BD', policy);
    expect(v.ok).toBe(true);
    expect(v.token.claims.sub).toBe('EMP0001');
    expect(v.token.claims.exp - v.token.claims.iat).toBe(30);
    expect((await verifier.verify(t.token, 'LA', { ...policy, factoryId: 'LA' })).reason).toBe('QR_WRONG_FACTORY');
  });

  it('QrSession của Portal chạy trên phản hồi thật: active, TTL ≈ 30 s, mỗi lần đổi mã là một token khác', async () => {
    const api = portal('emp1');
    let state: QrViewState | null = null;
    const s = new QrSession({
      issue: (f) => api.issueQrToken(f),
      now: () => Date.now(),
      setTimeout: () => 0,
      clearTimeout: () => {},
      onChange: (v) => (state = v),
    });
    await s.start('BD');
    const first = s.view;
    expect(first.phase).toBe('active');
    expect(first.ttlSeconds).toBeGreaterThanOrEqual(29);
    expect(first.ttlSeconds).toBeLessThanOrEqual(31);
    await s.retryNow();
    expect(s.view.token).not.toBe(first.token);
    expect(state).not.toBeNull();
    s.stop();
  });

  it('403 FACTORY_ACCESS_DENIED → forbidden (câu tiếng Việt); 401 AUTH_REQUIRED → unauthenticated; có audit DENIED', async () => {
    const e403 = await portal('emp1').issueQrToken('LA').catch((e) => e);
    expect(e403).toBeInstanceOf(PortalApiError);
    expect(e403).toMatchObject({ kind: 'forbidden', message: 'Bạn không có quyền ra vào nhà máy này' });
    expect(audits).toContain('DENIED:LA');
    await expect(portal(null).issueQrToken('BD')).rejects.toMatchObject({ kind: 'unauthenticated' });
  });

  it('Phản hồi có Cache-Control: no-store (Portal không được cache token)', async () => {
    const r = await fetch(`${base}/api/v1/me/qr-tokens`, {
      method: 'POST',
      headers: { authorization: 'Bearer emp1', 'content-type': 'application/json' },
      body: JSON.stringify({ factory_id: 'BD' }),
    });
    expect(r.status).toBe(201);
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
});
