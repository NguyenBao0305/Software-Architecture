import type { FactoryId } from '@tmc/contracts';
import { PortalApiError, type IssuedQr } from './api.ts';

export const REFRESH_BEFORE_SECONDS = 5;

export type QrPhase =
  | 'idle'
  | 'loading'
  | 'active'
  | 'offline-valid'
  | 'expired-offline'
  | 'forbidden'
  | 'unauthenticated'
  | 'error';

export interface QrViewState {
  phase: QrPhase;
  token: string | null;
  factory: FactoryId | null;
  expiresAtMs: number | null;
  ttlSeconds: number;
  remainingSeconds: number;
  issuedCount: number;
  lastError: string | null;
}

export interface QrSessionDeps {
  issue(factory: FactoryId): Promise<IssuedQr>;
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  onChange(state: QrViewState): void;
  retryMs?: number;
}

export class QrSession {
  private state: QrViewState = {
    phase: 'idle',
    token: null,
    factory: null,
    expiresAtMs: null,
    ttlSeconds: 0,
    remainingSeconds: 0,
    issuedCount: 0,
    lastError: null,
  };
  private offsetMs = 0;
  private refreshTimer: unknown = null;
  private expiryTimer: unknown = null;
  private generation = 0;
  private readonly deps: QrSessionDeps;

  constructor(deps: QrSessionDeps) {
    this.deps = deps;
  }

  get view(): QrViewState {
    return { ...this.state, remainingSeconds: this.remaining() };
  }

  serverNow(): number {
    return this.deps.now() + this.offsetMs;
  }

  start(factory: FactoryId): Promise<void> {
    this.stop();
    this.generation++;
    this.patch({ phase: 'loading', factory, token: null, expiresAtMs: null, lastError: null });
    return this.fetchToken(this.generation);
  }

  stop(): void {
    this.generation++;
    this.clearTimers();
    this.patch({ phase: 'idle', token: null, expiresAtMs: null });
  }

  retryNow(): Promise<void> {
    if (!this.state.factory) return Promise.resolve();
    this.clearTimer('refresh');
    return this.fetchToken(this.generation);
  }

  private async fetchToken(gen: number): Promise<void> {
    const factory = this.state.factory!;
    try {
      const t = await this.deps.issue(factory);
      if (gen !== this.generation) return;
      const receivedAt = this.deps.now();
      this.offsetMs = t.server_date_ms === null ? 0 : t.server_date_ms - receivedAt;
      const expiresAtMs = Date.parse(t.expires_at);
      this.patch({
        phase: 'active',
        token: t.token,
        expiresAtMs,
        ttlSeconds: Math.max(1, Math.round((expiresAtMs - this.serverNow()) / 1000)),
        issuedCount: this.state.issuedCount + 1,
        lastError: null,
      });
      this.scheduleExpiry(gen);
      const refreshInMs = Math.max(1000, expiresAtMs - REFRESH_BEFORE_SECONDS * 1000 - this.serverNow());
      this.scheduleRefresh(gen, refreshInMs);
    } catch (err) {
      if (gen !== this.generation) return;
      const e = err instanceof PortalApiError ? err : new PortalApiError('server', 0, String(err));
      if (e.kind === 'unauthenticated') {
        this.clearTimers();
        this.patch({ phase: 'unauthenticated', token: null, expiresAtMs: null, lastError: e.message });
        return;
      }
      if (e.kind === 'forbidden') {
        this.clearTimers();
        this.patch({ phase: 'forbidden', token: null, expiresAtMs: null, lastError: e.message });
        return;
      }
      const stillValid = this.state.token !== null && this.remaining() > 0;
      if (stillValid) {
        this.patch({ phase: 'offline-valid', lastError: e.message });
      } else {
        this.dropToken(e.kind === 'network' ? 'expired-offline' : 'error', e.message);
      }
      this.scheduleRefresh(gen, this.deps.retryMs ?? 3000);
    }
  }

  private scheduleRefresh(gen: number, ms: number): void {
    this.clearTimer('refresh');
    this.refreshTimer = this.deps.setTimeout(() => {
      this.refreshTimer = null;
      if (gen === this.generation) void this.fetchToken(gen);
    }, ms);
  }

  private scheduleExpiry(gen: number): void {
    this.clearTimer('expiry');
    const ms = Math.max(0, (this.state.expiresAtMs ?? 0) - this.serverNow());
    this.expiryTimer = this.deps.setTimeout(() => {
      this.expiryTimer = null;
      if (gen !== this.generation) return;
      if (this.remaining() <= 0) this.dropToken('expired-offline', this.state.lastError ?? 'Mã đã hết hạn');
    }, ms);
  }

  private dropToken(phase: QrPhase, message: string): void {
    this.patch({ phase, token: null, expiresAtMs: null, lastError: message });
  }

  private remaining(): number {
    if (this.state.expiresAtMs === null) return 0;
    return Math.max(0, Math.ceil((this.state.expiresAtMs - this.serverNow()) / 1000));
  }

  private clearTimer(which: 'refresh' | 'expiry'): void {
    const h = which === 'refresh' ? this.refreshTimer : this.expiryTimer;
    if (h !== null) this.deps.clearTimeout(h);
    if (which === 'refresh') this.refreshTimer = null;
    else this.expiryTimer = null;
  }

  private clearTimers(): void {
    this.clearTimer('refresh');
    this.clearTimer('expiry');
  }

  private patch(p: Partial<QrViewState>): void {
    this.state = { ...this.state, ...p };
    this.deps.onChange(this.view);
  }
}
