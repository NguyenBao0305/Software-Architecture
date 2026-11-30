import type { ApiError, AttendanceHistoryPage, FactoryId, MeResponse, QrIssueReasonCode, QrTokenResponse } from '@tmc/contracts';

export interface IssuedQr extends QrTokenResponse {
  server_date_ms: number | null;
}

const QR_REASON_TEXT: Record<QrIssueReasonCode, string> = {
  AUTH_REQUIRED: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn',
  FACTORY_ACCESS_DENIED: 'Bạn không có quyền ra vào nhà máy này',
  INVALID_QR_REQUEST: 'Yêu cầu cấp mã không hợp lệ',
  QR_ISSUE_UNAVAILABLE: 'Trung tâm tạm thời chưa cấp được mã',
};

export class PortalApiError extends Error {
  readonly kind: 'network' | 'unauthenticated' | 'forbidden' | 'server';
  readonly status: number;
  constructor(kind: PortalApiError['kind'], status: number, message: string) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export interface PortalApi {
  login(username: string, password: string): Promise<{ access_token: string; expires_at: string }>;
  logout(): Promise<void>;
  me(): Promise<MeResponse>;
  issueQrToken(factory: FactoryId): Promise<IssuedQr>;
  history(page: number, limit: number): Promise<AttendanceHistoryPage>;
}

export function createPortalApi(opts: {
  baseUrl?: string;
  getAccessToken: () => string | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): PortalApi {
  const base = opts.baseUrl ?? '';
  const f = opts.fetchImpl ?? fetch.bind(globalThis);

  async function call<T>(method: string, path: string, body?: unknown, onOk?: (res: Response) => void): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    const at = opts.getAccessToken();
    if (at) headers.authorization = `Bearer ${at}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    let res: Response;
    try {
      res = await f(`${base}${path}`, {
        method,
        headers,
        cache: 'no-store',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(opts.timeoutMs ?? 5000),
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new PortalApiError('network', 0, 'Không kết nối được máy chủ');
    }
    if (res.ok) {
      onOk?.(res);
      return (await res.json()) as T;
    }
    let msg = `HTTP ${res.status}`;
    let fromApi = false;
    try {
      const e = (await res.json()) as ApiError;
      fromApi = true;
      msg = e.message ?? QR_REASON_TEXT[e.reason_code as QrIssueReasonCode] ?? e.reason_code ?? msg;
    } catch {
    }
    if (res.status >= 500 && !fromApi) throw new PortalApiError('network', res.status, 'Không kết nối được máy chủ');
    if (res.status === 401) throw new PortalApiError('unauthenticated', 401, msg);
    if (res.status === 403) throw new PortalApiError('forbidden', 403, msg);
    throw new PortalApiError('server', res.status, msg);
  }

  return {
    login: (username, password) => call('POST', '/api/v1/dev/login', { username, password }),
    logout: () => call('POST', '/api/v1/dev/logout', {}),
    me: () => call('GET', '/api/v1/me'),
    issueQrToken: async (factory) => {
      let serverDate: number | null = null;
      const t = await call<QrTokenResponse>('POST', '/api/v1/me/qr-tokens', { factory_id: factory }, (res) => {
        const d = Date.parse(res.headers.get('date') ?? '');
        serverDate = Number.isNaN(d) ? null : d + 500;
      });
      return { token: t.token, expires_at: t.expires_at, server_date_ms: serverDate };
    },
    history: (page, limit) => call('GET', `/api/v1/me/attendance?page=${page}&limit=${limit}`),
  };
}
