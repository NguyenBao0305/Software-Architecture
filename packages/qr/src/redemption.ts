import type { VerifiedQr } from './agent.js';

export type QrRedemption = Readonly<{
  token: VerifiedQr;
  attemptId: string;
  occurredAt: Date;
  outcome: 'ACCEPTED' | 'DUPLICATE_IGNORED';
}>;

export interface QrRedemptionStore<Transaction> {
  // Use the attendance use case's open transaction. Failure rolls back the entire scan.
  consume(transaction: Transaction, redemption: QrRedemption): Promise<'CONSUMED' | 'REPLAY_DETECTED'>;
}
