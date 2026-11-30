import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { KeyObject } from 'node:crypto';
import type { ScanRequest } from '@tmc/contracts';
import { createGatePorts, type GateAdapterConfig } from '@tmc/gate';
import { MockAgent } from './mock-agent.ts';
import { MockCentral } from './mock-central.ts';
import type { FactoryId } from './seed.ts';

export interface MockApiOptions {
  port?: number;
  host?: string;
  gate: GateAdapterConfig;
  enableDevControl?: boolean;
  syncIntervalMs?: number;
  now?: () => Date;
}

export interface RunningMockApi {
  url: string;
  server: Server;
  central: MockCentral;
  agents: Record<FactoryId, MockAgent>;
  close(): Promise<void>;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return {};
  const v = JSON.parse(raw);
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

const isFactory = (v: unknown): v is FactoryId => v === 'BD' || v === 'LA';

export async function startMockApi(opts: MockApiOptions): Promise<RunningMockApi> {
  const now = opts.now ?? (() => new Date());
  const central = new MockCentral(now);
  const keys = new Map<string, KeyObject>([[central.issuer.kid, central.issuer.publicKey]]);
  const gate = await createGatePorts(opts.gate);
  const agents: Record<FactoryId, MockAgent> = {
    BD: new MockAgent({ factory_id: 'BD', gate, keys, central, now }),
    LA: new MockAgent({ factory_id: 'LA', gate, keys, central, now }),
  };
  const timer = setInterval(() => {
    for (const a of Object.values(agents)) void a.flushOutbox();
  }, opts.syncIntervalMs ?? 1000);

  const agentFor = (stationId: string | undefined): MockAgent | undefined => {
    const f = stationId?.slice(0, 2);
    return isFactory(f) ? agents[f] : undefined;
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://mock');
    const p = url.pathname;
    const m = req.method ?? 'GET';

    if (p.startsWith('/api/')) {
      if (central.unreachable) {
        req.socket.destroy();
        return;
      }
      if (p === '/api/v1/dev/login' && m === 'POST') {
        const b = await body(req);
        const s = central.login(String(b.username ?? ''), String(b.password ?? ''));
        return s ? json(res, 200, s) : json(res, 401, { error: 'INVALID_CREDENTIALS', message: 'Sai tên đăng nhập hoặc mật khẩu' });
      }
      const emp = central.session(req.headers.authorization);
      if (!emp) return json(res, 401, { reason_code: 'AUTH_REQUIRED' });
      if (p === '/api/v1/dev/logout' && m === 'POST') {
        central.logout((req.headers.authorization ?? '').slice(7));
        return json(res, 200, { ok: true });
      }
      if (p === '/api/v1/me' && m === 'GET') return json(res, 200, central.me(emp));
      if (p === '/api/v1/me/qr-tokens' && m === 'POST') {
        if (!(req.headers['content-type'] ?? '').startsWith('application/json')) return json(res, 415, { reason_code: 'INVALID_QR_REQUEST' });
        const b = await body(req);
        const f = b.factory_id;
        if (Object.keys(b).length !== 1 || typeof f !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(f)) {
          return json(res, 422, { reason_code: 'INVALID_QR_REQUEST' });
        }
        const t = central.issueQr(emp, f);
        if (t === 'FORBIDDEN') return json(res, 403, { reason_code: 'FACTORY_ACCESS_DENIED' });
        return json(res, 201, t);
      }
      if (p === '/api/v1/me/attendance' && m === 'GET') {
        if (url.searchParams.has('employee_id')) return json(res, 403, { error: 'FORBIDDEN_SCOPE', message: 'Nhân viên chỉ xem dữ liệu của mình' });
        const page = Math.max(1, Number(url.searchParams.get('page') ?? 1) || 1);
        const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 20) || 20));
        const h = central.history(emp, {
          page,
          limit,
          ...(url.searchParams.get('period') ? { period: url.searchParams.get('period')! } : {}),
          ...(url.searchParams.get('factory_id') ? { factory_id: url.searchParams.get('factory_id')! } : {}),
        });
        return h === 'FORBIDDEN_SCOPE' ? json(res, 403, { error: 'FORBIDDEN_SCOPE', message: 'Ngoài phạm vi' }) : json(res, 200, h);
      }
      return json(res, 404, { error: 'NOT_FOUND', message: p });
    }

    if (p.startsWith('/agent/')) {
      const stationId = req.headers['x-station-id'] as string | undefined;
      const agent = agentFor(stationId);
      const station = agent?.authenticate(stationId, req.headers['x-station-key'] as string | undefined);
      if (!agent || !station) return json(res, 401, { error: 'DEVICE_UNAUTHENTICATED', message: 'Trạm không xác thực được' });

      if (p === '/agent/v1/station' && m === 'GET') return json(res, 200, agent.stationStatus(station));
      if (p === '/agent/v1/scans' && m === 'POST') {
        const b = await body(req);
        if (typeof b.request_id !== 'string' || !b.request_id || typeof b.qr_token !== 'string' || (b.kiosk_scanned_at !== undefined && typeof b.kiosk_scanned_at !== 'string')) {
          return json(res, 400, { error: 'INVALID_REQUEST', message: 'Cần request_id, qr_token; kiosk_scanned_at tùy chọn' });
        }
        const out = await agent.scan(station, b as unknown as ScanRequest, () => {
          if (!agent.dropNextResponse) return true;
          agent.dropNextResponse = false;
          return false;
        });
        if (out.http === 0) {
          req.socket.destroy();
          return;
        }
        return json(res, out.http, out.result ?? out.error);
      }
      const sm = /^\/agent\/v1\/scans\/([^/]+)$/.exec(p);
      if (sm && m === 'GET') {
        const r = agent.lookup(station, decodeURIComponent(sm[1]!));
        return r ? json(res, 200, r) : json(res, 404, { error: 'ATTEMPT_NOT_FOUND', message: 'Chưa có lượt với request_id này' });
      }
      return json(res, 404, { error: 'NOT_FOUND', message: p });
    }

    if (p.startsWith('/dev/')) {
      if (!opts.enableDevControl) return json(res, 403, { error: 'DEV_CONTROL_DISABLED' });
      if (p === '/dev/state' && m === 'GET') {
        return json(res, 200, {
          central: { unreachable: central.unreachable, inbox_events: central.inboxSize() },
          agents: { BD: agents.BD.counts(), LA: agents.LA.counts() },
          gate: { adapter: gate.name, query_status: gate.capabilities.query_status },
        });
      }
      if (p === '/dev/central' && m === 'POST') {
        const b = await body(req);
        central.unreachable = b.unreachable === true;
        return json(res, 200, { unreachable: central.unreachable });
      }
      const dm = /^\/dev\/agents\/(BD|LA)\/(wan|halt|policy|drop-next-response)$/.exec(p);
      if (dm && m === 'POST') {
        const a = agents[dm[1] as FactoryId];
        const b = await body(req);
        switch (dm[2]) {
          case 'wan':
            a.wanUp = b.up !== false;
            if (a.wanUp) await a.flushOutbox();
            break;
          case 'halt':
            a.manualHalt = b.halted === true;
            break;
          case 'policy':
            a.setPolicyExpiry(typeof b.expires_in_seconds === 'number' ? b.expires_in_seconds : null);
            break;
          case 'drop-next-response':
            a.dropNextResponse = true;
            break;
        }
        return json(res, 200, a.counts());
      }
      return json(res, 404, { error: 'NOT_FOUND' });
    }

    if (p === '/healthz') return json(res, 200, { ok: true });
    return json(res, 404, { error: 'NOT_FOUND' });
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err) => {
      if (!res.headersSent) json(res, 500, { error: 'INTERNAL', message: err instanceof SyntaxError ? 'JSON không hợp lệ' : 'Lỗi máy chủ mock' });
    });
  });

  return new Promise((resolve) => {
    server.listen(opts.port ?? 0, opts.host ?? '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        url: `http://${opts.host ?? '127.0.0.1'}:${port}`,
        server,
        central,
        agents,
        close: () =>
          new Promise<void>((r) => {
            clearInterval(timer);
            server.closeAllConnections();
            server.close(() => r());
          }),
      });
    });
  });
}
