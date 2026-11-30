import { describe, expect, it } from 'vitest';
import {
  executeScanWithTv4Qr,
  mapTv4Rejection,
  PreverifiedQrVerifier,
  type Tv4QrVerifier,
  type Tv4Rejection,
  type Tv4VerifiedQr,
} from '../src/index.ts';

type Policy = { factoryId: string };

const token = (over: Partial<Tv4VerifiedQr['claims']> = {}): Tv4VerifiedQr => ({
  keyId: 'k1',
  claims: { iss: 'urn:tmc:central', sub: 'EMP0001', aud: 'BD', jti: 'j-1', iat: 0, nbf: 0, exp: 30, ...over },
});

function fakeTv4(script: Record<string, Tv4Rejection | Tv4VerifiedQr>, late: { reason?: Tv4Rejection } = {}): Tv4QrVerifier<Policy> {
  return {
    async verify(value) {
      const s = script[value as string];
      if (!s) return { ok: false, reason: 'QR_INVALID' };
      return typeof s === 'string' ? { ok: false, reason: s } : { ok: true, token: s };
    },
    recheck() {
      return late.reason;
    },
  };
}

describe('mapTv4Rejection (B2)', () => {
  it('ánh xạ mã TV4 về 3 mã của TV1', () => {
    expect(mapTv4Rejection('QR_EXPIRED')).toBe('QR_EXPIRED');
    expect(mapTv4Rejection('QR_WRONG_FACTORY')).toBe('WRONG_FACTORY');
    for (const r of ['QR_INVALID', 'QR_NOT_YET_VALID', 'QR_KEY_UNTRUSTED', 'POLICY_UNAVAILABLE', 'CLOCK_UNTRUSTED'] as const) {
      expect(mapTv4Rejection(r)).toBe('QR_INVALID');
    }
  });
});

describe('PreverifiedQrVerifier (B1)', () => {
  const policy = { factoryId: 'BD' };

  it('prepare (async) rồi verify (đồng bộ) → outcome hợp lệ đúng hình dạng TV1', async () => {
    const b = new PreverifiedQrVerifier(fakeTv4({ t: token() }), () => policy);
    expect(await b.prepare('t', 'BD')).toEqual({ halt: null });
    expect(b.verify('t', 'BD', new Date())).toEqual({ valid: true, issuer: 'urn:tmc:central', jti: 'j-1', employeeId: 'EMP0001', factoryId: 'BD' });
    expect(b.pendingCount()).toBe(0);
  });

  it('từ chối của TV4 được ánh xạ; verify không prepare trước → QR_INVALID (fail closed)', async () => {
    const b = new PreverifiedQrVerifier(fakeTv4({ e: 'QR_EXPIRED', w: 'QR_WRONG_FACTORY' }), () => policy);
    await b.prepare('e', 'BD');
    await b.prepare('w', 'BD');
    expect(b.verify('e', 'BD', new Date())).toEqual({ valid: false, reasonCode: 'QR_EXPIRED' });
    expect(b.verify('w', 'BD', new Date())).toEqual({ valid: false, reasonCode: 'WRONG_FACTORY' });
    expect(b.verify('never', 'BD', new Date())).toEqual({ valid: false, reasonCode: 'QR_INVALID' });
  });

  it('recheck lúc trong transaction thấy hết hạn → QR_EXPIRED kèm issuer/jti/employee', async () => {
    const b = new PreverifiedQrVerifier(fakeTv4({ t: token() }, { reason: 'QR_EXPIRED' }), () => policy);
    await b.prepare('t', 'BD');
    expect(b.verify('t', 'BD', new Date())).toEqual({ valid: false, reasonCode: 'QR_EXPIRED', employeeId: 'EMP0001', issuer: 'urn:tmc:central', jti: 'j-1' });
  });

  it('nhà máy khi verify khác lúc prepare → QR_INVALID', async () => {
    const b = new PreverifiedQrVerifier(fakeTv4({ t: token() }), () => policy);
    await b.prepare('t', 'BD');
    expect(b.verify('t', 'LA', new Date())).toEqual({ valid: false, reasonCode: 'QR_INVALID' });
  });

  it('policy không có / TV4 báo POLICY_UNAVAILABLE / CLOCK_UNTRUSTED → halt, không lưu gì', async () => {
    expect(await new PreverifiedQrVerifier(fakeTv4({}), () => null).prepare('t', 'BD')).toEqual({ halt: 'POLICY_UNAVAILABLE' });
    const b = new PreverifiedQrVerifier(fakeTv4({ p: 'POLICY_UNAVAILABLE', c: 'CLOCK_UNTRUSTED' }), () => policy);
    expect(await b.prepare('p', 'BD')).toEqual({ halt: 'POLICY_UNAVAILABLE' });
    expect(await b.prepare('c', 'BD')).toEqual({ halt: 'CLOCK_UNTRUSTED' });
    expect(b.pendingCount()).toBe(0);
  });

  it('kết quả prepare quá ttl bị dọn ở lần prepare sau', async () => {
    let now = 0;
    const b = new PreverifiedQrVerifier(fakeTv4({ a: token(), b: token({ jti: 'j-2' }) }), () => policy, { ttlMs: 1000, nowMs: () => now });
    await b.prepare('a', 'BD');
    now = 5000;
    await b.prepare('b', 'BD');
    expect(b.pendingCount()).toBe(1);
    expect(b.verify('a', 'BD', new Date())).toEqual({ valid: false, reasonCode: 'QR_INVALID' });
  });
});

describe('executeScanWithTv4Qr', () => {
  it('halt → 503 đúng hình dạng ScanResult của TV1, không gọi use case', async () => {
    let called = 0;
    const r = await executeScanWithTv4Qr({
      useCase: { execute: async () => (called++, 'x') },
      bridge: new PreverifiedQrVerifier(fakeTv4({}), () => null),
      input: { stationId: 'BD-IN-01', requestId: 'r1', qrToken: 't' },
      factoryId: 'BD',
      now: () => new Date('2026-11-30T01:00:00Z'),
    });
    expect(called).toBe(0);
    expect(r).toMatchObject({ httpStatus: 503, attendance: 'REJECTED', reason_code: 'POLICY_UNAVAILABLE', station_id: 'BD-IN-01', attempt_id: null });
  });

  it('không halt → chuyển nguyên input cho use case', async () => {
    const seen: unknown[] = [];
    const r = await executeScanWithTv4Qr({
      useCase: { execute: async (i) => (seen.push(i), 'done') },
      bridge: new PreverifiedQrVerifier(fakeTv4({ t: token() }), () => ({ factoryId: 'BD' })),
      input: { stationId: 'BD-IN-01', requestId: 'r1', qrToken: 't' },
      factoryId: 'BD',
    });
    expect(r).toBe('done');
    expect(seen).toEqual([{ stationId: 'BD-IN-01', requestId: 'r1', qrToken: 't' }]);
  });
});
