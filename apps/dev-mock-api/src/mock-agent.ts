import { createHash, randomUUID, type KeyObject } from 'node:crypto';
import type { AgentMode, GateStatus, ReasonCode, ScanRequest, ScanResult, StationStatus } from '@tmc/contracts';
import { GateOutcomeResolver, type GatePorts } from '@tmc/gate';
import { EMPLOYEES, FACTORIES, STATIONS, type FactoryId, type StationSeed } from './seed.ts';
import { verifyQrToken, type MockQrRejection } from './qr-token.ts';
import { toVn, type MockCentral, type SyncedEvent } from './mock-central.ts';

const DEDUP_WINDOW_MS = 10_000;
const POLICY_TTL_MS = 4 * 60 * 60 * 1000;
const GATE_COMMAND_TTL_MS = 2_000;
const GATE_DISPATCH_BUDGET_MS = 1_000;

interface StoredAttempt {
  hash: string;
  result: ScanResult;
}

interface OutboxItem {
  event: SyncedEvent;
  status: 'PENDING' | 'SYNCED';
}

function toTv1Reason(r: MockQrRejection): ReasonCode {
  if (r === 'QR_EXPIRED') return 'QR_EXPIRED';
  if (r === 'QR_WRONG_FACTORY') return 'WRONG_FACTORY';
  return 'QR_INVALID';
}

export class MockAgent {
  readonly factory_id: FactoryId;
  wanUp = true;
  manualHalt = false;
  policyExpiresAt: Date;
  dropNextResponse = false;
  private policyAutoRefresh = true;
  private readonly attempts = new Map<string, StoredAttempt>();
  private readonly usedTokens = new Set<string>();
  private readonly lastScan = new Map<string, { direction: 'IN' | 'OUT'; at: number; event_id: string }>();
  private readonly outbox: OutboxItem[] = [];
  private readonly resolver: GateOutcomeResolver;
  private readonly gate: GatePorts;
  private readonly keys: Map<string, KeyObject>;
  private readonly central: MockCentral;
  private readonly now: () => Date;

  constructor(opts: { factory_id: FactoryId; gate: GatePorts; keys: Map<string, KeyObject>; central: MockCentral; now?: () => Date }) {
    this.factory_id = opts.factory_id;
    this.gate = opts.gate;
    this.keys = opts.keys;
    this.central = opts.central;
    this.now = opts.now ?? (() => new Date());
    this.resolver = new GateOutcomeResolver(opts.gate, { maxQueries: 4, queryIntervalMs: 700 });
    this.policyExpiresAt = new Date(this.now().getTime() + POLICY_TTL_MS);
  }

  get mode(): AgentMode {
    if (this.manualHalt || this.now() >= this.policyExpiresAt) return 'HALTED';
    return this.wanUp ? 'ONLINE' : 'LOCAL';
  }

  authenticate(stationId: string | undefined, key: string | undefined): StationSeed | null {
    const s = STATIONS.find((x) => x.station_id === stationId && x.factory_id === this.factory_id);
    return s && s.dev_key === key ? s : null;
  }

  stationStatus(s: StationSeed): StationStatus {
    return {
      station_id: s.station_id,
      factory_id: s.factory_id,
      factory_name: FACTORIES[s.factory_id].name,
      direction: s.direction,
      enabled: s.enabled,
      agent_mode: this.mode,
      policy_expires_at: this.policyExpiresAt.toISOString(),
      outbox_pending: this.outbox.filter((o) => o.status === 'PENDING').length,
      gate_capabilities: { query_status: this.gate.capabilities.query_status },
      server_time: this.now().toISOString(),
    };
  }

  lookup(station: StationSeed, requestId: string): ScanResult | null {
    const a = this.attempts.get(`${station.station_id}|${requestId}`);
    return a ? this.snapshot(a.result, true) : null;
  }

  async scan(
    station: StationSeed,
    req: ScanRequest,
    afterCommit: () => boolean,
  ): Promise<{ http: number; result?: ScanResult; error?: { error: string; message: string; reason_code: ReasonCode } }> {
    const key = `${station.station_id}|${req.request_id}`;
    const hash = createHash('sha256').update(req.qr_token).digest('hex');

    const prior = this.attempts.get(key);
    if (prior) {
      if (prior.hash !== hash) {
        return { http: 409, error: { error: 'REQUEST_CONFLICT', message: 'request_id đã dùng với nội dung khác', reason_code: 'REQUEST_CONFLICT' } };
      }
      return { http: 200, result: this.snapshot(prior.result, true) };
    }

    const now = this.now();
    const vn = toVn(now.toISOString());
    const base = (): ScanResult => ({
      request_id: req.request_id,
      attempt_id: randomUUID(),
      event_id: null,
      command_id: null,
      attendance: 'REJECTED',
      gate: 'NOT_APPLICABLE',
      sync: 'NOT_APPLICABLE',
      direction: station.direction,
      factory_id: this.factory_id,
      station_id: station.station_id,
      employee_id: null,
      occurred_at: now.toISOString(),
      vn_period: vn.period,
      reason_code: 'OK',
      is_retry_replay: false,
    });

    if (this.mode === 'HALTED') {
      const r = base();
      r.attempt_id = null;
      r.reason_code = 'POLICY_UNAVAILABLE';
      return { http: 503, result: r };
    }

    const reject = (reason: ReasonCode, employeeId: string | null = null) => {
      const r = base();
      r.reason_code = reason;
      r.employee_id = employeeId;
      this.attempts.set(key, { hash, result: r });
      return { http: 200, result: r };
    };

    if (!station.enabled) return reject('STATION_DISABLED');

    const v = verifyQrToken(req.qr_token, this.keys, this.factory_id, now);
    if (!v.ok) return reject(toTv1Reason(v.reason));
    const tokenKey = `${v.claims.iss}|${v.claims.jti}`;
    if (this.usedTokens.has(tokenKey)) return reject('REPLAY_DETECTED', v.claims.sub);

    const emp = EMPLOYEES.find((e) => e.employee_id === v.claims.sub);
    if (!emp || emp.employment_status !== 'ACTIVE') return reject('EMPLOYEE_INACTIVE', v.claims.sub);

    const last = this.lastScan.get(emp.employee_id);
    if (last && last.direction === station.direction && now.getTime() - last.at < DEDUP_WINDOW_MS) {
      const r = base();
      r.employee_id = emp.employee_id;
      r.attendance = 'DUPLICATE_IGNORED';
      r.reason_code = 'DUPLICATE_WITHIN_10S';
      r.event_id = last.event_id;
      this.attempts.set(key, { hash, result: r });
      this.usedTokens.add(tokenKey);
      return { http: 200, result: r };
    }

    const r = base();
    r.event_id = randomUUID();
    r.command_id = randomUUID();
    r.employee_id = emp.employee_id;
    r.attendance = 'RECORDED';
    r.gate = 'DISPATCHING';
    r.sync = 'PENDING';
    this.attempts.set(key, { hash, result: r });
    this.usedTokens.add(tokenKey);
    this.lastScan.set(emp.employee_id, { direction: station.direction, at: now.getTime(), event_id: r.event_id });
    const event: SyncedEvent = {
      event_id: r.event_id,
      employee_id: emp.employee_id,
      factory_id: this.factory_id,
      station_id: station.station_id,
      direction: station.direction,
      occurred_at: r.occurred_at,
      gate_status: 'DISPATCHING',
      mode: this.wanUp ? 'ONLINE' : 'OFFLINE',
    };
    this.outbox.push({ event, status: 'PENDING' });

    const keepResponse = afterCommit();

    const first = await this.gate.sender.send(
      {
        command_id: r.command_id,
        station_id: station.station_id,
        direction: station.direction,
        expires_at: new Date(now.getTime() + GATE_COMMAND_TTL_MS),
        correlation_id: r.attempt_id!,
      },
      { timeoutMs: GATE_DISPATCH_BUDGET_MS },
    );
    this.applyGate(r, event, first.status);
    if (first.status === 'ACCEPTED' || first.status === 'UNKNOWN') {
      void this.resolver.clarify(first).then((res) => this.applyGate(r, event, res.outcome.status));
    }
    void this.flushOutbox();
    return keepResponse ? { http: 200, result: this.snapshot(r, false) } : { http: 0 };
  }

  private applyGate(r: ScanResult, e: SyncedEvent, status: GateStatus): void {
    r.gate = status;
    e.gate_status = status;
  }

  private snapshot(r: ScanResult, replayed: boolean): ScanResult {
    const copy: ScanResult = structuredClone(r);
    if (r.attendance === 'RECORDED' && r.event_id) {
      const o = this.outbox.find((x) => x.event.event_id === r.event_id);
      copy.sync = o?.status === 'SYNCED' ? 'SYNCED' : 'PENDING';
    }
    copy.is_retry_replay = replayed;
    return copy;
  }

  async flushOutbox(): Promise<void> {
    if (!this.wanUp) return;
    for (const o of this.outbox) {
      if (o.status !== 'PENDING') continue;
      if (this.central.receive(o.event)) o.status = 'SYNCED';
    }
    if (this.policyAutoRefresh) this.policyExpiresAt = new Date(this.now().getTime() + POLICY_TTL_MS);
  }

  setPolicyExpiry(seconds: number | null): void {
    if (seconds === null) {
      this.policyAutoRefresh = true;
      if (this.wanUp) this.policyExpiresAt = new Date(this.now().getTime() + POLICY_TTL_MS);
      return;
    }
    this.policyAutoRefresh = false;
    this.policyExpiresAt = new Date(this.now().getTime() + seconds * 1000);
  }

  counts() {
    return {
      attempts: this.attempts.size,
      events: this.outbox.length,
      outbox_pending: this.outbox.filter((o) => o.status === 'PENDING').length,
      used_tokens: this.usedTokens.size,
      mode: this.mode,
      wan_up: this.wanUp,
      policy_expires_at: this.policyExpiresAt.toISOString(),
    };
  }
}
