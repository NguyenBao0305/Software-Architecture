import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { TransactionManagerPort, TxContext } from '../../core/src/tx.ts';
import { AuditTransactionError } from './errors.ts';
import { assertAuditEntrySafe, type AuditEntry, type AuditWriterPort } from './audit-writer.ts';

export const AUDIT_ENTRIES_DDL = `
CREATE TABLE IF NOT EXISTS audit_entries (
    audit_id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    device_id TEXT,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    result TEXT NOT NULL,
    reason_code TEXT,
    correlation_id TEXT NOT NULL,
    occurred_at TEXT NOT NULL
)`;

/** Ghi vào bảng `audit_entries` đã có trong migration 001 của TV1. Không thêm cột. */
export class SqliteAuditUnit {
  private depth = 0;
  readonly writer: AuditWriterPort;
  readonly manager: TransactionManagerPort;
  private readonly insert;
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    this.db.exec(AUDIT_ENTRIES_DDL);
    this.insert = this.db.prepare(`
      INSERT INTO audit_entries (
        audit_id, actor_id, device_id, action, target_type, target_id, result, reason_code, correlation_id, occurred_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    this.writer = {
      record: async (_tx: TxContext, entry: AuditEntry) => {
        if (this.depth === 0) throw new AuditTransactionError();
        assertAuditEntrySafe(entry);
        this.insert.run(
          entry.auditId,
          entry.actorId,
          entry.deviceId,
          entry.action,
          entry.targetType,
          entry.targetId,
          entry.result,
          entry.reasonCode,
          entry.correlationId,
          entry.occurredAt,
        );
      },
    };
    this.manager = {
      runInTransaction: async (fn) => {
        const tx = { txId: randomUUID() };
        this.depth += 1;
        this.db.exec('BEGIN');
        try {
          const result = await fn(tx);
          this.db.exec('COMMIT');
          return result;
        } catch (error) {
          this.db.exec('ROLLBACK');
          throw error;
        } finally {
          this.depth -= 1;
        }
      },
    };
  }

  rows(): AuditEntry[] {
    const selected = this.db.prepare(`
      SELECT audit_id, actor_id, device_id, action, target_type, target_id, result, reason_code, correlation_id, occurred_at
      FROM audit_entries
      ORDER BY occurred_at, audit_id
    `).all() as Array<Record<string, string | null>>;
    return selected.map((row) => ({
      auditId: String(row.audit_id),
      actorId: String(row.actor_id),
      deviceId: row.device_id ?? null,
      action: String(row.action),
      targetType: String(row.target_type),
      targetId: String(row.target_id),
      result: String(row.result),
      reasonCode: row.reason_code ?? null,
      correlationId: String(row.correlation_id),
      occurredAt: String(row.occurred_at),
    }));
  }
}

export function openMemoryAuditDatabase(): DatabaseSync {
  return new DatabaseSync(':memory:');
}
