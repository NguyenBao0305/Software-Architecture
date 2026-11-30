import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import {
  GATE_CONTRACT_VERSION,
  SIMULATOR_MODES,
  type GateCapabilitiesWire,
  type GateCommandWire,
  type GateCommandWireResponse,
  type SimulatorCommandRecord,
  type SimulatorConfig,
  type SimulatorMode,
} from '@tmc/contracts';
import { renderStatusPage } from './status-page.ts';

export interface SimulatorOptions {
  port?: number;
  host?: string;
  enableControl?: boolean;
  stateFile?: string;
  config?: Partial<SimulatorConfig>;
  now?: () => Date;
}

export interface RunningSimulator {
  url: string;
  server: Server;
  state: SimulatorState;
  close(): Promise<void>;
}

const DEFAULT_CONFIG: SimulatorConfig = {
  mode: 'executed',
  delayMs: 3000,
  acceptExecuteAfterMs: 0,
  queryEnabled: true,
};

export class SimulatorState {
  config: SimulatorConfig;
  readonly commands = new Map<string, SimulatorCommandRecord>();
  private readonly stateFile: string | undefined;

  constructor(config: Partial<SimulatorConfig>, stateFile?: string) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.stateFile = stateFile;
    if (stateFile && existsSync(stateFile)) {
      const saved = JSON.parse(readFileSync(stateFile, 'utf8')) as { config?: SimulatorConfig; commands?: SimulatorCommandRecord[] };
      if (saved.config) this.config = { ...this.config, ...saved.config };
      for (const c of saved.commands ?? []) this.commands.set(c.command_id, c);
    }
  }

  persist(): void {
    if (!this.stateFile) return;
    const tmp = `${this.stateFile}.tmp`;
    writeFileSync(tmp, JSON.stringify({ config: this.config, commands: [...this.commands.values()] }, null, 2));
    renameSync(tmp, this.stateFile);
  }

  totalOpens(): number {
    let n = 0;
    for (const c of this.commands.values()) n += c.open_count;
    return n;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function isCommand(v: unknown): v is GateCommandWire {
  const o = v as Record<string, unknown>;
  return (
    !!o &&
    typeof o.command_id === 'string' &&
    o.command_id.length > 0 &&
    typeof o.station_id === 'string' &&
    o.action === 'OPEN' &&
    (o.direction === 'IN' || o.direction === 'OUT') &&
    typeof o.expires_at === 'string' &&
    !Number.isNaN(Date.parse(o.expires_at))
  );
}

function toWire(c: SimulatorCommandRecord, duplicate: boolean): GateCommandWireResponse {
  return {
    command_id: c.command_id,
    state: c.state,
    ...(c.reason ? { reason: c.reason } : {}),
    received_at: c.received_at,
    ...(c.executed_at ? { executed_at: c.executed_at } : {}),
    duplicate,
  };
}

export function startTurnstileSimulator(opts: SimulatorOptions = {}): Promise<RunningSimulator> {
  const now = opts.now ?? (() => new Date());
  const state = new SimulatorState(opts.config ?? {}, opts.stateFile);
  const timers = new Set<NodeJS.Timeout>();
  const later = (ms: number, fn: () => void) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };

  const execute = (c: SimulatorCommandRecord) => {
    if (now().getTime() >= Date.parse(c.expires_at)) {
      c.state = 'EXPIRED';
      c.reason = 'COMMAND_EXPIRED';
    } else if (c.open_count === 0) {
      c.state = 'EXECUTED';
      c.executed_at = now().toISOString();
      c.open_count = 1;
      delete c.reason;
    }
    state.persist();
  };

  async function handleCommand(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let body: unknown;
    try {
      body = await readJson(req);
    } catch {
      return sendJson(res, 400, { error: 'BAD_JSON' });
    }
    if (!isCommand(body)) return sendJson(res, 400, { error: 'INVALID_COMMAND' });

    const existing = state.commands.get(body.command_id);
    if (existing) {
      existing.delivery_count++;
      state.persist();
      return sendJson(res, existing.state === 'RECEIVED' ? 202 : 200, toWire(existing, true));
    }

    const mode = state.config.mode;
    const rec: SimulatorCommandRecord = {
      ...body,
      state: 'RECEIVED',
      received_at: now().toISOString(),
      open_count: 0,
      delivery_count: 1,
      mode_at_receipt: mode,
    };
    state.commands.set(rec.command_id, rec);

    if (now().getTime() >= Date.parse(rec.expires_at)) {
      rec.state = 'EXPIRED';
      rec.reason = 'COMMAND_EXPIRED';
      state.persist();
      return sendJson(res, 409, toWire(rec, false));
    }

    switch (mode) {
      case 'executed':
        execute(rec);
        return sendJson(res, 200, toWire(rec, false));
      case 'accepted-only':
        state.persist();
        if (state.config.acceptExecuteAfterMs > 0) later(state.config.acceptExecuteAfterMs, () => execute(rec));
        return sendJson(res, 202, toWire(rec, false));
      case 'rejected':
        rec.state = 'REJECTED';
        rec.reason = 'DEVICE_FAULT';
        state.persist();
        return sendJson(res, 409, toWire(rec, false));
      case 'delayed':
        execute(rec);
        later(state.config.delayMs, () => {
          if (!res.destroyed) sendJson(res, 200, toWire(rec, false));
        });
        return;
      case 'timeout':
        state.persist();
        later(Math.max(0, Date.parse(rec.expires_at) - now().getTime()), () => {
          if (rec.state === 'RECEIVED') {
            rec.state = 'EXPIRED';
            rec.reason = 'COMMAND_EXPIRED';
            state.persist();
          }
        });
        return;
      case 'response-lost':
        execute(rec);
        req.socket.destroy();
        return;
    }
  }

  function handleControl(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> | void {
    if (path === '/control/config' && req.method === 'GET') return sendJson(res, 200, state.config);
    if (path === '/control/config' && req.method === 'PUT') {
      return readJson(req).then(
        (b) => {
          const patch = b as Partial<SimulatorConfig>;
          if (patch.mode !== undefined && !SIMULATOR_MODES.includes(patch.mode as SimulatorMode)) {
            return sendJson(res, 400, { error: 'INVALID_MODE', allowed: SIMULATOR_MODES });
          }
          const next = { ...state.config };
          if (patch.mode !== undefined) next.mode = patch.mode;
          if (typeof patch.delayMs === 'number') next.delayMs = patch.delayMs;
          if (typeof patch.acceptExecuteAfterMs === 'number') next.acceptExecuteAfterMs = patch.acceptExecuteAfterMs;
          if (typeof patch.queryEnabled === 'boolean') next.queryEnabled = patch.queryEnabled;
          state.config = next;
          state.persist();
          sendJson(res, 200, state.config);
        },
        () => sendJson(res, 400, { error: 'BAD_JSON' }),
      );
    }
    if (path === '/control/log' && req.method === 'GET') {
      return sendJson(res, 200, {
        total_commands: state.commands.size,
        total_opens: state.totalOpens(),
        commands: [...state.commands.values()].reverse(),
      });
    }
    if (path === '/control/reset' && req.method === 'POST') {
      state.commands.clear();
      state.config = { ...DEFAULT_CONFIG, ...(opts.config ?? {}) };
      state.persist();
      return sendJson(res, 200, { ok: true });
    }
    return sendJson(res, 404, { error: 'NOT_FOUND' });
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://sim');
    const path = url.pathname;
    try {
      if (path === '/' && req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(renderStatusPage(!!opts.enableControl));
        return;
      }
      if (path === '/v1/capabilities' && req.method === 'GET') {
        const cap: GateCapabilitiesWire = { contract_version: GATE_CONTRACT_VERSION, query_status: state.config.queryEnabled };
        return sendJson(res, 200, cap);
      }
      if (path === '/v1/commands' && req.method === 'POST') {
        handleCommand(req, res).catch(() => sendJson(res, 500, { error: 'INTERNAL' }));
        return;
      }
      const m = /^\/v1\/commands\/([^/]+)$/.exec(path);
      if (m && req.method === 'GET') {
        if (!state.config.queryEnabled) return sendJson(res, 501, { error: 'QUERY_NOT_SUPPORTED' });
        const rec = state.commands.get(decodeURIComponent(m[1]!));
        if (!rec) return sendJson(res, 404, { error: 'NOT_FOUND' });
        if (rec.state === 'RECEIVED' && now().getTime() >= Date.parse(rec.expires_at)) {
          rec.state = 'EXPIRED';
          rec.reason = 'COMMAND_EXPIRED';
          state.persist();
        }
        return sendJson(res, 200, toWire(rec, false));
      }
      if (path.startsWith('/control/')) {
        if (!opts.enableControl) return sendJson(res, 403, { error: 'CONTROL_DISABLED' });
        const r = handleControl(req, res, path);
        if (r instanceof Promise) r.catch(() => sendJson(res, 500, { error: 'INTERNAL' }));
        return;
      }
      sendJson(res, 404, { error: 'NOT_FOUND' });
    } catch {
      sendJson(res, 500, { error: 'INTERNAL' });
    }
  });

  return new Promise((resolve) => {
    server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://${opts.host ?? '127.0.0.1'}:${port}`,
        server,
        state,
        close: () =>
          new Promise<void>((r) => {
            for (const t of timers) clearTimeout(t);
            timers.clear();
            server.closeAllConnections();
            server.close(() => r());
          }),
      });
    });
  });
}
