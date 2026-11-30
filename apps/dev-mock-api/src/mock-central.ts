import { randomBytes } from 'node:crypto';
import type { AttendanceHistoryItem, AttendanceHistoryPage, Direction, MeResponse, QrTokenResponse } from '@tmc/contracts';
import { DevQrIssuer } from './qr-token.ts';
import { EMPLOYEES, FACTORIES, type EmployeeSeed, type FactoryId } from './seed.ts';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export interface SyncedEvent {
  event_id: string;
  employee_id: string;
  factory_id: FactoryId;
  station_id: string;
  direction: Direction;
  occurred_at: string;
  gate_status: AttendanceHistoryItem['gate_status'];
  mode: 'ONLINE' | 'OFFLINE';
}

export function toVn(iso: string): { at: string; period: string } {
  const d = new Date(Date.parse(iso) + 7 * 3600_000);
  const s = d.toISOString().replace('Z', '+07:00');
  return { at: s, period: s.slice(0, 7) };
}

export class MockCentral {
  readonly issuer = new DevQrIssuer();
  unreachable = false;
  private readonly sessions = new Map<string, { emp: EmployeeSeed; expires: number }>();
  private readonly inbox = new Map<string, SyncedEvent>();
  private readonly now: () => Date;

  constructor(now: () => Date = () => new Date()) {
    this.now = now;
  }

  login(username: string, password: string): { access_token: string; expires_at: string } | null {
    const emp = EMPLOYEES.find((e) => e.username === username && e.password === password);
    if (!emp) return null;
    const token = randomBytes(24).toString('base64url');
    const expires = this.now().getTime() + SESSION_TTL_MS;
    this.sessions.set(token, { emp, expires });
    return { access_token: token, expires_at: new Date(expires).toISOString() };
  }

  logout(token: string): void {
    this.sessions.delete(token);
  }

  session(authHeader: string | undefined): EmployeeSeed | null {
    const m = /^Bearer (.+)$/.exec(authHeader ?? '');
    const s = m ? this.sessions.get(m[1]!) : undefined;
    if (!s || s.expires <= this.now().getTime()) return null;
    return s.emp;
  }

  me(emp: EmployeeSeed): MeResponse {
    return {
      employee_id: emp.employee_id,
      display_name: emp.display_name,
      allowed_factories: emp.factories.map((f) => ({ factory_id: f, name: FACTORIES[f].name })),
    };
  }

  issueQr(emp: EmployeeSeed, factory: string): QrTokenResponse | 'FORBIDDEN' {
    if (!(emp.factories as string[]).includes(factory)) return 'FORBIDDEN';
    return this.issuer.issue(emp.employee_id, factory, this.now());
  }

  receive(e: SyncedEvent): boolean {
    if (!this.inbox.has(e.event_id)) this.inbox.set(e.event_id, e);
    return true;
  }

  history(emp: EmployeeSeed, q: { page: number; limit: number; period?: string; factory_id?: string }): AttendanceHistoryPage | 'FORBIDDEN_SCOPE' {
    if (q.factory_id && !(emp.factories as string[]).includes(q.factory_id)) return 'FORBIDDEN_SCOPE';
    const all = [...this.inbox.values()]
      .filter((e) => e.employee_id === emp.employee_id)
      .filter((e) => !q.factory_id || e.factory_id === q.factory_id)
      .map((e) => ({ e, vn: toVn(e.occurred_at) }))
      .filter((x) => !q.period || x.vn.period === q.period)
      .sort((a, b) => b.e.occurred_at.localeCompare(a.e.occurred_at));
    const items: AttendanceHistoryItem[] = all.slice((q.page - 1) * q.limit, q.page * q.limit).map(({ e, vn }) => ({
      event_id: e.event_id,
      employee_id: e.employee_id,
      factory_id: e.factory_id,
      station_id: e.station_id,
      direction: e.direction,
      occurred_at: e.occurred_at,
      occurred_at_vn: vn.at,
      vn_period: vn.period,
      source: 'SCAN_ACCEPTED',
      mode: e.mode,
      gate_status: e.gate_status,
      sync_status: 'SYNCED',
      exception_flags: [],
    }));
    return { items, pagination: { page: q.page, limit: q.limit, total: all.length } };
  }

  inboxSize(): number {
    return this.inbox.size;
  }
}
