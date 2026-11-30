import type { ApiError, GateStatus, ScanRequest, ScanResult, StationStatus } from '@tmc/contracts';

export interface StationCredential {
  station_id: string;
  key: string;
}

export type KioskOutcome =
  | { kind: 'result'; http: number; result: ScanResult; attempts: number; recoveredByLookup: boolean }
  | { kind: 'conflict'; message: string }
  | { kind: 'uncertain'; request: ScanRequest; attempts: number }
  | { kind: 'device-error'; message: string }
  | { kind: 'bad-request'; message: string };

export interface PendingStore {
  save(req: ScanRequest): void;
  remove(requestId: string): void;
  list(): ScanRequest[];
}

export interface ScanClientDeps {
  baseUrl?: string;
  credential: StationCredential;
  fetchImpl?: typeof fetch;
  newRequestId?: () => string;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  store?: PendingStore;
  requestTimeoutMs?: number;
  maxAttempts?: number;
  backoffMs?: number;
  onProgress?: (p: { phase: 'sending' | 'retrying' | 'looking-up'; attempt: number; request_id: string }) => void;
}

class Transport extends Error {}

export class ScanClient {
  private readonly d: Required<Omit<ScanClientDeps, 'onProgress' | 'store' | 'baseUrl'>> &
    Pick<ScanClientDeps, 'onProgress' | 'store'> & { baseUrl: string };

  constructor(deps: ScanClientDeps) {
    this.d = {
      baseUrl: deps.baseUrl ?? '',
      credential: deps.credential,
      fetchImpl: deps.fetchImpl ?? fetch.bind(globalThis),
      newRequestId: deps.newRequestId ?? (() => crypto.randomUUID()),
      now: deps.now ?? (() => new Date()),
      sleep: deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      requestTimeoutMs: deps.requestTimeoutMs ?? 1800,
      maxAttempts: deps.maxAttempts ?? 3,
      backoffMs: deps.backoffMs ?? 400,
      store: deps.store,
      onProgress: deps.onProgress,
    };
  }

  private headers(json: boolean): Record<string, string> {
    return {
      accept: 'application/json',
      'x-station-id': this.d.credential.station_id,
      'x-station-key': this.d.credential.key,
      ...(json ? { 'content-type': 'application/json' } : {}),
    };
  }

  private async http(path: string, init: RequestInit): Promise<Response> {
    try {
      return await this.d.fetchImpl(`${this.d.baseUrl}${path}`, {
        ...init,
        cache: 'no-store',
        signal: AbortSignal.timeout(this.d.requestTimeoutMs),
      });
    } catch {
      throw new Transport('network');
    }
  }

  async station(): Promise<StationStatus | null> {
    const r = await this.http('/agent/v1/station', { headers: this.headers(false) });
    if (r.status === 404 || r.status === 501) return null;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as StationStatus;
  }

  async lookup(requestId: string): Promise<ScanResult | null> {
    const r = await this.http(`/agent/v1/scans/${encodeURIComponent(requestId)}`, { headers: this.headers(false) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Transport(`HTTP ${r.status}`);
    return (await r.json()) as ScanResult;
  }

  submit(qrToken: string): Promise<KioskOutcome> {
    const req: ScanRequest = {
      request_id: this.d.newRequestId(),
      qr_token: qrToken.trim(),
      kiosk_scanned_at: this.d.now().toISOString(),
    };
    this.d.store?.save(req);
    return this.deliver(req);
  }

  async deliver(req: ScanRequest): Promise<KioskOutcome> {
    const body = JSON.stringify(req);
    let attempts = 0;
    for (let i = 0; i < this.d.maxAttempts; i++) {
      if (i > 0) {
        this.d.onProgress?.({ phase: 'looking-up', attempt: i, request_id: req.request_id });
        try {
          const found = await this.lookup(req.request_id);
          if (found) {
            this.d.store?.remove(req.request_id);
            return { kind: 'result', http: 200, result: found, attempts, recoveredByLookup: true };
          }
        } catch {
        }
        await this.d.sleep(this.d.backoffMs * i);
      }
      attempts++;
      this.d.onProgress?.({ phase: i === 0 ? 'sending' : 'retrying', attempt: attempts, request_id: req.request_id });
      let res: Response;
      try {
        res = await this.http('/agent/v1/scans', { method: 'POST', headers: this.headers(true), body });
      } catch {
        continue;
      }
      let payload: unknown;
      try {
        payload = await res.json();
      } catch {
        continue;
      }
      if (res.status === 200 || res.status === 201 || (res.status === 503 && isScanResult(payload))) {
        this.d.store?.remove(req.request_id);
        return { kind: 'result', http: res.status, result: payload as ScanResult, attempts, recoveredByLookup: false };
      }
      if (res.status === 409) {
        this.d.store?.remove(req.request_id);
        return { kind: 'conflict', message: (payload as ApiError).message ?? 'Xung đột request' };
      }
      if (res.status === 401 || res.status === 403) {
        return { kind: 'device-error', message: (payload as ApiError).message ?? 'Trạm không được xác thực' };
      }
      if (res.status === 400) {
        this.d.store?.remove(req.request_id);
        return { kind: 'bad-request', message: (payload as ApiError).message ?? 'Yêu cầu không hợp lệ' };
      }
    }
    return { kind: 'uncertain', request: req, attempts };
  }

  async followGate(result: ScanResult, opts: { intervalMs?: number; maxPolls?: number; onUpdate: (r: ScanResult) => void }): Promise<ScanResult> {
    let cur = result;
    for (let i = 0; i < (opts.maxPolls ?? 6) && !isGateFinal(cur.gate); i++) {
      await this.d.sleep(opts.intervalMs ?? 700);
      try {
        const next = await this.lookup(cur.request_id);
        if (next) {
          cur = next;
          opts.onUpdate(cur);
        }
      } catch {
      }
    }
    return cur;
  }
}

export function isGateFinal(s: GateStatus): boolean {
  return s === 'EXECUTED' || s === 'REJECTED' || s === 'FAILED' || s === 'NOT_APPLICABLE';
}

function isScanResult(v: unknown): v is ScanResult {
  return !!v && typeof v === 'object' && 'attendance' in v && 'request_id' in v;
}

export function localStoragePendingStore(storage: Storage, stationId: string): PendingStore {
  const key = `tmc.kiosk.pending.${stationId}`;
  const read = (): ScanRequest[] => {
    try {
      return JSON.parse(storage.getItem(key) ?? '[]') as ScanRequest[];
    } catch {
      return [];
    }
  };
  const write = (v: ScanRequest[]) => storage.setItem(key, JSON.stringify(v.slice(-20)));
  return {
    save: (r) => write([...read().filter((x) => x.request_id !== r.request_id), r]),
    remove: (id) => write(read().filter((x) => x.request_id !== id)),
    list: read,
  };
}
