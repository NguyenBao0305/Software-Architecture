import { generateKeyPairSync, randomUUID, sign, verify, type KeyObject } from 'node:crypto';

export const ISSUER = 'urn:tmc:central';
export const TOKEN_TYPE = 'tmc-attendance-qr+jwt';
export const QR_VERSION = 1;
export const QR_TTL_SECONDS = 30;

export interface QrClaims {
  iss: string;
  sub: string;
  aud: string;
  jti: string;
  iat: number;
  nbf: number;
  exp: number;
  v: number;
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export class DevQrIssuer {
  readonly kid: string;
  private readonly privateKey: KeyObject;
  readonly publicKey: KeyObject;

  constructor() {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    this.privateKey = privateKey;
    this.publicKey = publicKey;
    this.kid = `dev-${randomUUID().slice(0, 8)}`;
  }

  issue(sub: string, aud: string, now: Date): { token: string; expires_at: string } {
    const iat = Math.floor(now.getTime() / 1000);
    const claims: QrClaims = { iss: ISSUER, sub, aud, jti: randomUUID(), iat, nbf: iat, exp: iat + QR_TTL_SECONDS, v: QR_VERSION };
    const head = b64u(JSON.stringify({ alg: 'EdDSA', typ: TOKEN_TYPE, kid: this.kid }));
    const body = b64u(JSON.stringify(claims));
    const sig = sign(null, Buffer.from(`${head}.${body}`), this.privateKey);
    return { token: `${head}.${body}.${b64u(sig)}`, expires_at: new Date(claims.exp * 1000).toISOString() };
  }
}

export type MockQrRejection = 'QR_INVALID' | 'QR_EXPIRED' | 'QR_NOT_YET_VALID' | 'QR_WRONG_FACTORY' | 'QR_KEY_UNTRUSTED';

export type VerifyResult = { ok: true; claims: QrClaims } | { ok: false; reason: MockQrRejection };

export function verifyQrToken(token: string, keys: Map<string, KeyObject>, expectedAud: string, now: Date): VerifyResult {
  const parts = token.trim().split('.');
  if (parts.length !== 3 || token.length > 2048) return { ok: false, reason: 'QR_INVALID' };
  let header: { alg?: string; typ?: string; kid?: string };
  let claims: QrClaims;
  try {
    header = JSON.parse(Buffer.from(parts[0]!, 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'QR_INVALID' };
  }
  if (header.alg !== 'EdDSA' || header.typ !== TOKEN_TYPE) return { ok: false, reason: 'QR_INVALID' };
  const key = header.kid ? keys.get(header.kid) : undefined;
  if (!key) return { ok: false, reason: 'QR_KEY_UNTRUSTED' };
  if (!verify(null, Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2]!, 'base64url'))) {
    return { ok: false, reason: 'QR_INVALID' };
  }
  if (claims.iss !== ISSUER || claims.v !== QR_VERSION || claims.exp - claims.iat !== QR_TTL_SECONDS) {
    return { ok: false, reason: 'QR_INVALID' };
  }
  if (claims.aud !== expectedAud) return { ok: false, reason: 'QR_WRONG_FACTORY' };
  const t = now.getTime() / 1000;
  if (t >= claims.exp) return { ok: false, reason: 'QR_EXPIRED' };
  if (t < claims.nbf) return { ok: false, reason: 'QR_NOT_YET_VALID' };
  return { ok: true, claims };
}
