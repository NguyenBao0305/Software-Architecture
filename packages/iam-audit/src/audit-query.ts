import type { ActorContext } from '../../core/src/scan-vocabulary.ts';
import { ForbiddenScopeError } from './errors.ts';
import type { AuditEntry } from './audit-writer.ts';

/** Suy nhà máy từ mã trạm `BD-…` / `LA-…` hoặc từ `target_id` đúng bằng mã nhà máy. */
export function factoriesOfAuditEntry(entry: Pick<AuditEntry, 'deviceId' | 'targetId'>): string[] {
  const found = new Set<string>();
  for (const value of [entry.deviceId, entry.targetId]) {
    if (!value) continue;
    if (value === 'BD' || value === 'LA') found.add(value);
    const prefixed = /^(BD|LA)-/.exec(value);
    if (prefixed?.[1]) found.add(prefixed[1]);
  }
  return [...found];
}

export interface AuditQuery {
  factoryId?: string;
  page?: number;
  limit?: number;
}

export interface AuditPage {
  items: AuditEntry[];
  pagination: { page: number; limit: number; total: number };
}

/**
 * Đọc audit. P0 chỉ `SYSTEM_ADMIN` và `SECURITY_GUARD`.
 * Bản ghi không suy ra được nhà máy thì bảo vệ không thấy; quản trị vẫn thấy khi không lọc nhà máy.
 */
export class AuditQueryService {
  private readonly read: () => readonly AuditEntry[];

  constructor(read: () => readonly AuditEntry[]) {
    this.read = read;
  }

  query(actor: ActorContext, query: AuditQuery = {}): AuditPage {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    if (!Number.isInteger(page) || page < 1) throw new TypeError('page phải là số nguyên dương');
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new TypeError('limit phải từ 1 đến 100');

    let rows = [...this.read()];
    if (actor.role === 'SYSTEM_ADMIN') {
      if (query.factoryId) rows = rows.filter((entry) => factoriesOfAuditEntry(entry).includes(query.factoryId!));
    } else if (actor.role === 'SECURITY_GUARD') {
      if (actor.allowedFactories.length === 0) throw new ForbiddenScopeError('Tài khoản chưa được gán nhà máy');
      if (query.factoryId && !actor.allowedFactories.includes(query.factoryId)) {
        throw new ForbiddenScopeError('Ngoài phạm vi');
      }
      const allowed = new Set(query.factoryId ? [query.factoryId] : actor.allowedFactories);
      rows = rows.filter((entry) => factoriesOfAuditEntry(entry).some((factoryId) => allowed.has(factoryId)));
    } else {
      throw new ForbiddenScopeError('Vai trò này không được tra cứu audit');
    }

    rows.sort((left, right) => right.occurredAt.localeCompare(left.occurredAt) || right.auditId.localeCompare(left.auditId));
    const total = rows.length;
    const items = rows.slice((page - 1) * limit, page * limit);
    return { items, pagination: { page, limit, total } };
  }
}
