import type { AttendanceDecision } from './scan-vocabulary.ts';

export type Tv4QrRejection =
  | 'QR_INVALID'
  | 'QR_EXPIRED'
  | 'QR_NOT_YET_VALID'
  | 'QR_WRONG_FACTORY'
  | 'QR_KEY_UNTRUSTED'
  | 'POLICY_UNAVAILABLE'
  | 'CLOCK_UNTRUSTED';

export type QrVerifyOutcome =
  | { valid: true; issuer: string; jti: string; employeeId: string; factoryId: string }
  | {
      valid: false;
      reasonCode: 'QR_EXPIRED' | 'QR_INVALID' | 'WRONG_FACTORY';
      employeeId?: string;
      issuer?: string;
      jti?: string;
    };

/**
 * Cách đưa lỗi xác minh QR của TV4 vào use case TV1.
 * `hold_policy` và `halt` không bị đổi thành `QR_INVALID`.
 */
export type QrFailureDisposition =
  | { kind: 'reject'; reasonCode: 'QR_EXPIRED' | 'QR_INVALID' | 'WRONG_FACTORY'; auditReason: string }
  | { kind: 'halt'; reasonCode: 'CLOCK_UNTRUSTED' }
  | { kind: 'hold_policy'; reasonCode: 'POLICY_UNAVAILABLE' };

export function classifyQrFailure(reason: Tv4QrRejection): QrFailureDisposition {
  switch (reason) {
    case 'QR_EXPIRED':
      return { kind: 'reject', reasonCode: 'QR_EXPIRED', auditReason: 'QR_EXPIRED' };
    case 'QR_WRONG_FACTORY':
      return { kind: 'reject', reasonCode: 'WRONG_FACTORY', auditReason: 'QR_WRONG_FACTORY' };
    case 'QR_NOT_YET_VALID':
      return { kind: 'reject', reasonCode: 'QR_INVALID', auditReason: 'QR_NOT_YET_VALID' };
    case 'QR_KEY_UNTRUSTED':
      return { kind: 'reject', reasonCode: 'QR_INVALID', auditReason: 'QR_KEY_UNTRUSTED' };
    case 'QR_INVALID':
      return { kind: 'reject', reasonCode: 'QR_INVALID', auditReason: 'QR_INVALID' };
    case 'CLOCK_UNTRUSTED':
      return { kind: 'halt', reasonCode: 'CLOCK_UNTRUSTED' };
    case 'POLICY_UNAVAILABLE':
      return { kind: 'hold_policy', reasonCode: 'POLICY_UNAVAILABLE' };
  }
}

export function verifiedClaimsToTv1(claims: {
  iss: string;
  sub: string;
  aud: string;
  jti: string;
}): QrVerifyOutcome {
  return {
    valid: true,
    issuer: claims.iss,
    jti: claims.jti,
    employeeId: claims.sub,
    factoryId: claims.aud,
  };
}

export type Tv1RedeemOutcome = Extract<AttendanceDecision, 'RECORDED' | 'DUPLICATE_IGNORED' | 'SUPPORT_REQUIRED'>;

/** `SUPPORT_REQUIRED` không có trong sổ TV4, nên không gọi store đó. */
export function mapRedemptionForTv4(
  outcome: Tv1RedeemOutcome,
): { callTv4: false; reason: 'SUPPORT_REQUIRED' } | { callTv4: true; outcome: 'ACCEPTED' | 'DUPLICATE_IGNORED' } {
  if (outcome === 'SUPPORT_REQUIRED') return { callTv4: false, reason: 'SUPPORT_REQUIRED' };
  if (outcome === 'RECORDED') return { callTv4: true, outcome: 'ACCEPTED' };
  return { callTv4: true, outcome: 'DUPLICATE_IGNORED' };
}

export interface Tv1RedeemInput {
  issuer: string;
  jti: string;
  employeeId: string;
  factoryId: string;
  attemptId: string;
  outcome: Tv1RedeemOutcome;
  redeemedAt: string;
}

export interface QrRedemptionPort {
  tryRedeem(tx: unknown, input: Tv1RedeemInput): Promise<{ ok: boolean }>;
}

export interface Tv4RedemptionStore<Transaction> {
  consume(
    transaction: Transaction,
    redemption: {
      attemptId: string;
      occurredAt: Date;
      outcome: 'ACCEPTED' | 'DUPLICATE_IGNORED';
      issuer: string;
      jti: string;
      employeeId: string;
      factoryId: string;
    },
  ): Promise<'CONSUMED' | 'REPLAY_DETECTED'>;
}

/**
 * Bọc store TV4 thành port TV1.
 * Nhánh `SUPPORT_REQUIRED` đi vào `supportLedger` (sổ TV1), không ghi sang TV4.
 * Không ghi cùng một lượt vào cả hai sổ.
 */
export function adaptTv4Redemption<Transaction>(
  store: Tv4RedemptionStore<Transaction>,
  supportLedger: QrRedemptionPort,
): QrRedemptionPort {
  return {
    async tryRedeem(tx, input) {
      const mapped = mapRedemptionForTv4(input.outcome);
      if (!mapped.callTv4) return supportLedger.tryRedeem(tx, input);
      const result = await store.consume(tx as Transaction, {
        attemptId: input.attemptId,
        occurredAt: new Date(input.redeemedAt),
        outcome: mapped.outcome,
        issuer: input.issuer,
        jti: input.jti,
        employeeId: input.employeeId,
        factoryId: input.factoryId,
      });
      return { ok: result === 'CONSUMED' };
    },
  };
}
