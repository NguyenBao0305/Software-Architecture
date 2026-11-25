import type { PoolClient } from 'pg';
import type { QrRedemption, QrRedemptionStore } from './redemption.js';

export type { QrRedemption, QrRedemptionStore } from './redemption.js';

export class PostgresQrRedemptions implements QrRedemptionStore<PoolClient> {
  async consume(client: PoolClient, redemption: QrRedemption): Promise<'CONSUMED' | 'REPLAY_DETECTED'> {
    const { iss, jti, exp } = redemption.token.claims;
    const result = await client.query(
      `INSERT INTO qr_redemption (issuer, jti, attempt_id, redeemed_at, expires_at, outcome)
       VALUES ($1, $2, $3, $4, to_timestamp($5), $6)
       ON CONFLICT (issuer, jti) DO NOTHING`,
      [iss, jti, redemption.attemptId, redemption.occurredAt, exp, redemption.outcome],
    );
    return result.rowCount === 1 ? 'CONSUMED' : 'REPLAY_DETECTED';
  }
}
