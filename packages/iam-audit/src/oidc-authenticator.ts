import type { ActorContext } from '../../core/src/scan-vocabulary.ts';

/**
 * Chỗ gắn OIDC/Keycloak sau này.
 * Chưa cấu hình thì trả `null` (từ chối), không rơi về tài khoản demo.
 * Đã cấu hình nhưng chưa nối nhà cung cấp thì báo lỗi, không cấp phiên giả.
 */
export class OidcAuthenticator {
  private readonly configured: boolean;

  constructor(configured: boolean) {
    this.configured = configured;
  }

  async authenticate(): Promise<ActorContext | null> {
    if (!this.configured) return null;
    throw new Error('OIDC_NOT_IMPLEMENTED');
  }
}
