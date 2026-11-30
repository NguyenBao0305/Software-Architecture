import { authorizeAttendanceRead, type AttendanceReadRequest } from './scope.ts';
import { AuditQueryService, type AuditQuery } from './audit-query.ts';
import { ForbiddenScopeError } from './errors.ts';
import type { SessionService } from './session-service.ts';

export interface HttpResult {
  status: number;
  body: unknown;
}

function unauthorized(): HttpResult {
  return { status: 401, body: { reason_code: 'AUTH_REQUIRED' } };
}

function forbidden(message: string): HttpResult {
  return { status: 403, body: { error: 'FORBIDDEN_SCOPE', message } };
}

/** `POST /api/v1/dev/login` theo mock TV5. */
export function handleDevLogin(sessions: SessionService, body: { username?: unknown; password?: unknown }): HttpResult {
  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const session = sessions.login(username, password);
  if (!session) {
    return {
      status: 401,
      body: { error: 'INVALID_CREDENTIALS', message: 'Sai tên đăng nhập hoặc mật khẩu' },
    };
  }
  return { status: 200, body: session };
}

/** `POST /api/v1/dev/logout`. Cần Bearer còn hạn, giống mock TV5. */
export function handleDevLogout(sessions: SessionService, authorization: string | undefined): HttpResult {
  const actor = sessions.actorFromAuthorization(authorization);
  if (!actor) return unauthorized();
  const token = /^Bearer (.+)$/.exec(authorization ?? '')?.[1];
  if (token) sessions.logout(token);
  return { status: 200, body: { ok: true } };
}

/** `GET /api/v1/me`. Không trả vai trò vì `MeResponse` của TV5 chưa có trường đó. */
export function handleMe(sessions: SessionService, authorization: string | undefined): HttpResult {
  const me = sessions.meFromAuthorization(authorization);
  if (!me) return unauthorized();
  return { status: 200, body: me };
}

/**
 * `GET /api/v1/audit` là đề xuất của TV3.
 * Portal TV5 chưa có màn hình này.
 */
export function handleAuditQuery(
  sessions: SessionService,
  audits: AuditQueryService,
  authorization: string | undefined,
  query: AuditQuery,
): HttpResult {
  const actor = sessions.actorFromAuthorization(authorization);
  if (!actor) return unauthorized();
  try {
    return { status: 200, body: audits.query(actor, query) };
  } catch (error) {
    if (error instanceof ForbiddenScopeError) return forbidden(error.message);
    throw error;
  }
}

/** Kiểm tra quyền trước khi gọi truy vấn công của TV1. */
export function handleAttendanceScope(
  sessions: SessionService,
  authorization: string | undefined,
  query: AttendanceReadRequest,
  channel: 'me' | 'scope',
): HttpResult {
  const actor = sessions.actorFromAuthorization(authorization);
  if (!actor) return unauthorized();
  try {
    return { status: 200, body: authorizeAttendanceRead(actor, query, channel) };
  } catch (error) {
    if (error instanceof ForbiddenScopeError) return forbidden(error.message);
    throw error;
  }
}
