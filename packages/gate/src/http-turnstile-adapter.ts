import type {
  GateCapabilitiesWire,
  GateCommandWire,
  GateCommandWireResponse,
  GateOutcome,
  GateOutcomeReason,
  GateOutcomeStatus,
} from '@tmc/contracts';
import { systemClock, type Clock, type GateCommand, type GateCommandSender, type GateStatusQuery, type SendOptions } from './ports.ts';

export interface HttpTurnstileOptions {
  baseUrl: string;
  timeoutMs?: number;
  clock?: Clock;
  fetchImpl?: typeof fetch;
}

const NOT_DELIVERED_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN']);

function errorCode(err: unknown): string | undefined {
  let cur: unknown = err;
  for (let i = 0; i < 4 && cur && typeof cur === 'object'; i++) {
    const code = (cur as { code?: unknown }).code;
    if (typeof code === 'string') return code;
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}

function isAbort(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
}
export class HttpTurnstileSender implements GateCommandSender {
  protected readonly baseUrl: string;
  protected readonly timeoutMs: number;
  protected readonly clock: Clock;
  protected readonly fetchImpl: typeof fetch;
  protected readonly canQuery: boolean;

  constructor(opts: HttpTurnstileOptions, canQuery = false) {
    this.baseUrl = opts.baseUrl.replace(/\/$/, '');
    this.timeoutMs = opts.timeoutMs ?? 1500;
    this.clock = opts.clock ?? systemClock;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.canQuery = canQuery;
  }

  async send(command: GateCommand, opts: SendOptions = {}): Promise<GateOutcome> {
    const body: GateCommandWire = {
      command_id: command.command_id,
      station_id: command.station_id,
      action: 'OPEN',
      direction: command.direction,
      expires_at: command.expires_at.toISOString(),
      ...(command.correlation_id ? { correlation_id: command.correlation_id } : {}),
    };
    return this.request(command.command_id, `${this.baseUrl}/v1/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }, opts.timeoutMs);
  }

  protected async request(commandId: string, url: string, init: RequestInit, deadlineMs?: number): Promise<GateOutcome> {
    const timeout = Math.max(1, Math.min(this.timeoutMs, deadlineMs ?? this.timeoutMs));
    let res: Response;
    try {
      res = await this.fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeout) });
    } catch (err) {
      if (isAbort(err)) return this.outcome(commandId, 'UNKNOWN', 'TIMEOUT');
      const code = errorCode(err);
      if (code && NOT_DELIVERED_CODES.has(code)) return this.outcome(commandId, 'FAILED', 'UNREACHABLE');
      return this.outcome(commandId, 'UNKNOWN', 'RESPONSE_LOST');
    }

    let payload: GateCommandWireResponse | undefined;
    try {
      payload = (await res.json()) as GateCommandWireResponse;
    } catch (err) {
      if (isAbort(err)) return this.outcome(commandId, 'UNKNOWN', 'TIMEOUT');
      return this.outcome(commandId, 'UNKNOWN', res.ok ? 'RESPONSE_LOST' : 'PROTOCOL_ERROR');
    }

    if (res.status === 404) return this.outcome(commandId, 'FAILED', 'NOT_FOUND');
    if (res.status >= 500) return this.outcome(commandId, 'UNKNOWN', 'PROTOCOL_ERROR');
    return this.fromWire(commandId, payload);
  }

  protected fromWire(commandId: string, p: GateCommandWireResponse): GateOutcome {
    switch (p.state) {
      case 'EXECUTED':
        return this.outcome(commandId, 'EXECUTED', null);
      case 'RECEIVED':
        return this.outcome(commandId, 'ACCEPTED', 'ACCEPTED_NOT_CONFIRMED');
      case 'EXPIRED':
        return this.outcome(commandId, 'REJECTED', 'COMMAND_EXPIRED');
      case 'REJECTED':
        return this.outcome(commandId, 'REJECTED', p.reason === 'COMMAND_EXPIRED' ? 'COMMAND_EXPIRED' : 'DEVICE_FAULT');
      default:
        return this.outcome(commandId, 'UNKNOWN', 'PROTOCOL_ERROR');
    }
  }

  protected outcome(command_id: string, status: GateOutcomeStatus, reason: GateOutcomeReason | null): GateOutcome {
    return { command_id, status, reason, observed_at: this.clock.now().toISOString(), can_query: this.canQuery };
  }
}
export class HttpTurnstileSenderWithQuery extends HttpTurnstileSender implements GateStatusQuery {
  constructor(opts: HttpTurnstileOptions) {
    super(opts, true);
  }

  queryStatus(commandId: string): Promise<GateOutcome> {
    return this.request(commandId, `${this.baseUrl}/v1/commands/${encodeURIComponent(commandId)}`, { method: 'GET' });
  }
}

export async function fetchTurnstileCapabilities(
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GateCapabilitiesWire | null> {
  try {
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/v1/capabilities`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    return (await res.json()) as GateCapabilitiesWire;
  } catch {
    return null;
  }
}
