import { randomUUID } from 'node:crypto';
import type { TransactionManagerPort, TxContext } from '../../core/src/tx.ts';
import { AuditSecretError, AuditTransactionError } from './errors.ts';
import { isJwtCompact } from './audit-redaction.ts';

/** Đúng các trường `AuditWriterPort.record` của TV1. */
export interface AuditEntry {
  auditId: string;
  actorId: string;
  deviceId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  result: string;
  reasonCode: string | null;
  correlationId: string;
  occurredAt: string;
}

export interface AuditWriterPort {
  record(tx: TxContext, entry: AuditEntry): Promise<void>;
}

export interface QrIssueAuditEvent {
  action: 'QR_TOKEN_ISSUE';
  outcome: 'ISSUED' | 'DENIED';
  actorRef: string;
  factoryId: string;
}

export function assertAuditEntrySafe(entry: AuditEntry): void {
  for (const [field, value] of Object.entries(entry)) {
    if (typeof value === 'string' && isJwtCompact(value)) throw new AuditSecretError(field);
  }
}

/** Đổi sự kiện phát QR của TV4 sang bản ghi audit. Không nhận chuỗi token. */
export function qrIssueToAuditEntry(event: QrIssueAuditEvent, occurredAt: string, correlationId: string = randomUUID()): AuditEntry {
  return {
    auditId: `aud-${randomUUID()}`,
    actorId: event.actorRef,
    deviceId: null,
    action: event.action,
    targetType: 'FACTORY',
    targetId: event.factoryId,
    result: event.outcome,
    reasonCode: event.outcome === 'DENIED' ? 'FACTORY_ACCESS_DENIED' : null,
    correlationId,
    occurredAt,
  };
}

interface Staged {
  entries: AuditEntry[];
}

export class AuditUnitOfWork {
  private readonly open = new Map<string, Staged>();
  private readonly rows: AuditEntry[] = [];
  readonly writer: AuditWriterPort;
  readonly manager: TransactionManagerPort;

  constructor() {
    this.writer = {
      record: async (tx, entry) => {
        const staged = this.open.get(tx.txId);
        if (!staged) throw new AuditTransactionError();
        assertAuditEntrySafe(entry);
        staged.entries.push({ ...entry });
      },
    };
    this.manager = {
      runInTransaction: async (fn) => {
        const tx = { txId: randomUUID() };
        this.open.set(tx.txId, { entries: [] });
        try {
          const result = await fn(tx);
          const staged = this.open.get(tx.txId);
          if (staged) this.rows.push(...staged.entries);
          return result;
        } finally {
          this.open.delete(tx.txId);
        }
      },
    };
  }

  committed(): readonly AuditEntry[] {
    return this.rows;
  }
}
