export type Tv4Rejection =
  | 'QR_INVALID'
  | 'QR_EXPIRED'
  | 'QR_NOT_YET_VALID'
  | 'QR_WRONG_FACTORY'
  | 'QR_KEY_UNTRUSTED'
  | 'POLICY_UNAVAILABLE'
  | 'CLOCK_UNTRUSTED';

export interface Tv4VerifiedQr {
  readonly claims: { iss: string; sub: string; aud: string; jti: string; iat: number; nbf: number; exp: number };
  readonly keyId: string;
}

export type Tv4Verification = { ok: true; token: Tv4VerifiedQr } | { ok: false; reason: Tv4Rejection };

export interface Tv4QrVerifier<Policy> {
  verify(value: unknown, factoryId: string, policy: Policy): Promise<Tv4Verification>;
  recheck(token: Tv4VerifiedQr, factoryId: string, policy: Policy): Tv4Rejection | undefined;
}

export type Tv1QrReason = 'QR_EXPIRED' | 'QR_INVALID' | 'WRONG_FACTORY';

export type Tv1QrVerifyOutcome =
  | { valid: true; issuer: string; jti: string; employeeId: string; factoryId: string }
  | { valid: false; reasonCode: Tv1QrReason; employeeId?: string; issuer?: string; jti?: string };

export interface Tv1QrVerifierPort {
  verify(qrToken: string, expectedFactoryId: string, now: Date): Tv1QrVerifyOutcome;
}

export type AgentHaltReason = 'POLICY_UNAVAILABLE' | 'CLOCK_UNTRUSTED';

export function mapTv4Rejection(reason: Tv4Rejection): Tv1QrReason {
  if (reason === 'QR_EXPIRED') return 'QR_EXPIRED';
  if (reason === 'QR_WRONG_FACTORY') return 'WRONG_FACTORY';
  return 'QR_INVALID';
}

interface Prepared {
  factoryId: string;
  result: Tv4Verification;
  at: number;
}

export class PreverifiedQrVerifier<Policy> implements Tv1QrVerifierPort {
  private readonly tv4: Tv4QrVerifier<Policy>;
  private readonly policy: () => Policy | null;
  private readonly ttlMs: number;
  private readonly nowMs: () => number;
  private readonly prepared = new Map<string, Prepared>();

  constructor(tv4: Tv4QrVerifier<Policy>, policy: () => Policy | null, opts: { ttlMs?: number; nowMs?: () => number } = {}) {
    this.tv4 = tv4;
    this.policy = policy;
    this.ttlMs = opts.ttlMs ?? 10_000;
    this.nowMs = opts.nowMs ?? Date.now;
  }

  async prepare(qrToken: string, factoryId: string): Promise<{ halt: AgentHaltReason | null }> {
    this.prune();
    const policy = this.policy();
    if (policy === null) return { halt: 'POLICY_UNAVAILABLE' };
    const result = await this.tv4.verify(qrToken, factoryId, policy);
    if (!result.ok && (result.reason === 'POLICY_UNAVAILABLE' || result.reason === 'CLOCK_UNTRUSTED')) {
      return { halt: result.reason };
    }
    this.prepared.set(qrToken, { factoryId, result, at: this.nowMs() });
    return { halt: null };
  }

  verify(qrToken: string, expectedFactoryId: string, _now: Date): Tv1QrVerifyOutcome {
    const entry = this.prepared.get(qrToken);
    this.prepared.delete(qrToken);
    if (!entry || entry.factoryId !== expectedFactoryId) return { valid: false, reasonCode: 'QR_INVALID' };
    if (!entry.result.ok) return { valid: false, reasonCode: mapTv4Rejection(entry.result.reason) };
    const token = entry.result.token;
    const policy = this.policy();
    const late = policy === null ? 'POLICY_UNAVAILABLE' : this.tv4.recheck(token, expectedFactoryId, policy);
    const ids = { employeeId: token.claims.sub, issuer: token.claims.iss, jti: token.claims.jti };
    if (late) return { valid: false, reasonCode: mapTv4Rejection(late), ...ids };
    return { valid: true, ...ids, factoryId: token.claims.aud };
  }

  pendingCount(): number {
    return this.prepared.size;
  }

  private prune(): void {
    const cutoff = this.nowMs() - this.ttlMs;
    for (const [k, v] of this.prepared) if (v.at < cutoff) this.prepared.delete(k);
  }
}

export interface Tv1ScanInput {
  stationId: string;
  requestId: string;
  qrToken: string;
  kioskScannedAt?: string;
}

export interface HaltedScanResult {
  httpStatus: 503;
  request_id: string;
  attempt_id: null;
  event_id: null;
  command_id: null;
  attendance: 'REJECTED';
  gate: 'NOT_APPLICABLE';
  sync: 'NOT_APPLICABLE';
  direction: null;
  factory_id: string;
  station_id: string;
  employee_id: null;
  occurred_at: string;
  vn_period: null;
  reason_code: AgentHaltReason;
  is_retry_replay: false;
}

export async function executeScanWithTv4Qr<R, Policy>(deps: {
  useCase: { execute(input: Tv1ScanInput): Promise<R> };
  bridge: PreverifiedQrVerifier<Policy>;
  input: Tv1ScanInput;
  factoryId: string;
  now?: () => Date;
}): Promise<R | HaltedScanResult> {
  const { halt } = await deps.bridge.prepare(deps.input.qrToken, deps.factoryId);
  if (halt) {
    return {
      httpStatus: 503,
      request_id: deps.input.requestId,
      attempt_id: null,
      event_id: null,
      command_id: null,
      attendance: 'REJECTED',
      gate: 'NOT_APPLICABLE',
      sync: 'NOT_APPLICABLE',
      direction: null,
      factory_id: deps.factoryId,
      station_id: deps.input.stationId,
      employee_id: null,
      occurred_at: (deps.now ?? (() => new Date()))().toISOString(),
      vn_period: null,
      reason_code: halt,
      is_retry_replay: false,
    };
  }
  return deps.useCase.execute(deps.input);
}
