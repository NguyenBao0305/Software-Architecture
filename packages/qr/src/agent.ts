import { compactVerify, decodeProtectedHeader } from 'jose';
import {
  isEpochSecond,
  isReference,
  maxPolicyLifetimeSeconds,
  qrAlgorithm,
  qrTtlSeconds,
  qrType,
  qrVersion,
} from './profile.js';
import type { Clock, QrClaims } from './profile.js';

export type { Clock, QrClaims } from './profile.js';
export type { QrRedemption, QrRedemptionStore } from './redemption.js';

// Supplied by the Agent only after verifying the policy snapshot's own signature and scope.
export type TrustedQrPolicy = Readonly<{
  factoryId: string;
  issuedAt: number;
  expiresAt: number;
  publicKeys: ReadonlyMap<string, CryptoKey>;
}>;

export type QrRejection =
  | 'QR_INVALID'
  | 'QR_EXPIRED'
  | 'QR_NOT_YET_VALID'
  | 'QR_WRONG_FACTORY'
  | 'QR_KEY_UNTRUSTED'
  | 'POLICY_UNAVAILABLE'
  | 'CLOCK_UNTRUSTED';

const verifiedKey = Symbol('verified QR key');

export type VerifiedQr = Readonly<{ claims: QrClaims; keyId: string; [verifiedKey]: CryptoKey }>;

export type QrVerification =
  | { ok: true; token: VerifiedQr }
  | { ok: false; reason: QrRejection };

export interface QrVerifier {
  verify(value: unknown, factoryId: string, policy: TrustedQrPolicy): Promise<QrVerification>;
  recheck(token: VerifiedQr, factoryId: string, policy: TrustedQrPolicy): QrRejection | undefined;
}

export class AgentQrVerifier implements QrVerifier {
  constructor(private readonly issuer: string, private readonly clock: Clock) {
    if (!issuer || issuer.length > 160) throw new TypeError('Invalid configured QR issuer');
  }

  async verify(value: unknown, factoryId: string, policy: TrustedQrPolicy): Promise<QrVerification> {
    const unavailable = this.checkPolicy(factoryId, policy, this.clock.read());
    if (unavailable) return { ok: false, reason: unavailable };
    if (
      typeof value !== 'string'
      || value.length > 2048
      || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)
    ) return { ok: false, reason: 'QR_INVALID' };

    try {
      const header = decodeProtectedHeader(value);
      if (
        header.alg !== qrAlgorithm || header.typ !== qrType || !isReference(header.kid)
        || Object.keys(header).length !== 3
      ) return { ok: false, reason: 'QR_INVALID' };

      const key = policy.publicKeys.get(header.kid);
      if (key?.type !== 'public' || key.algorithm.name !== qrAlgorithm) {
        return { ok: false, reason: 'QR_KEY_UNTRUSTED' };
      }

      const verified = await compactVerify(value, key, { algorithms: [qrAlgorithm] });
      const claims: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(verified.payload));
      if (!this.validClaims(claims)) return { ok: false, reason: 'QR_INVALID' };

      const token = Object.freeze({ claims: Object.freeze(claims), keyId: header.kid, [verifiedKey]: key });
      const reason = this.recheck(token, factoryId, policy);
      return reason ? { ok: false, reason } : { ok: true, token };
    } catch {
      return { ok: false, reason: 'QR_INVALID' };
    }
  }

  recheck(token: VerifiedQr, factoryId: string, policy: TrustedQrPolicy): QrRejection | undefined {
    const time = this.clock.read();
    const unavailable = this.checkPolicy(factoryId, policy, time);
    if (unavailable) return unavailable;
    if (policy.publicKeys.get(token.keyId) !== token[verifiedKey]) return 'QR_KEY_UNTRUSTED';
    if (token.claims.aud !== factoryId) return 'QR_WRONG_FACTORY';
    if (time.nowSeconds >= token.claims.exp) return 'QR_EXPIRED';
    if (time.nowSeconds < token.claims.nbf) return 'QR_NOT_YET_VALID';
  }

  private checkPolicy(
    factoryId: string,
    policy: TrustedQrPolicy,
    time: ReturnType<Clock['read']>,
  ): QrRejection | undefined {
    if (!time.trusted || !isEpochSecond(time.nowSeconds)) return 'CLOCK_UNTRUSTED';
    if (
      policy.factoryId !== factoryId
      || !isEpochSecond(policy.issuedAt)
      || !isEpochSecond(policy.expiresAt)
      || policy.issuedAt > time.nowSeconds
      || time.nowSeconds >= policy.expiresAt
      || policy.expiresAt - policy.issuedAt > maxPolicyLifetimeSeconds
    ) return 'POLICY_UNAVAILABLE';
  }

  private validClaims(value: unknown): value is QrClaims {
    if (typeof value !== 'object' || value === null) return false;
    const claims = value as Record<string, unknown>;
    return Object.keys(claims).length === 8
      && claims.v === qrVersion
      && claims.iss === this.issuer
      && isReference(claims.sub)
      && isReference(claims.aud)
      && typeof claims.jti === 'string'
      && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(claims.jti)
      && isEpochSecond(claims.iat)
      && claims.nbf === claims.iat
      && isEpochSecond(claims.exp)
      && claims.exp - claims.iat === qrTtlSeconds;
  }
}
