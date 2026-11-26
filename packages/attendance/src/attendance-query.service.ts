import type { AttendanceHistoryReaderPort } from './ports.ts';
import type {
  ActorContext,
  ActorRole,
  AttendanceHistoryPage,
  AttendanceQueryInput,
} from './types.ts';

export class ForbiddenScopeError extends Error {
  readonly code = 'FORBIDDEN_SCOPE';
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenScopeError';
  }
}

export class InvalidQueryError extends Error {
  readonly code = 'INVALID_QUERY';
  constructor(message: string) {
    super(message);
    this.name = 'InvalidQueryError';
  }
}

const ALLOWED_DETAILED_QUERY_ROLES: ReadonlySet<ActorRole> = new Set([
  'EMPLOYEE',
  'SUPERVISOR',
  'HR_OPERATOR',
  'HR_APPROVER',
]);

const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
const ISO_WITH_OFFSET_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function parseIsoWithExplicitOffset(value: string, fieldName: string): string {
  if (!ISO_WITH_OFFSET_REGEX.test(value)) {
    throw new InvalidQueryError(
      `${fieldName} must be an ISO-8601 timestamp with explicit Z or ±HH:MM offset`
    );
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new InvalidQueryError(`${fieldName} is not a valid timestamp`);
  }
  return parsed.toISOString();
}

function normalizeQueryParams(query: AttendanceQueryInput): {
  period?: string;
  from?: string;
  to?: string;
  page: number;
  limit: number;
} {
  if (query.period !== undefined && !PERIOD_REGEX.test(query.period)) {
    throw new InvalidQueryError('period must follow YYYY-MM format');
  }

  const fromUtc =
    query.from !== undefined
      ? parseIsoWithExplicitOffset(query.from, 'from')
      : undefined;
  const toUtc =
    query.to !== undefined
      ? parseIsoWithExplicitOffset(query.to, 'to')
      : undefined;

  if (fromUtc !== undefined && toUtc !== undefined && fromUtc > toUtc) {
    throw new InvalidQueryError('from must not be later than to');
  }

  const rawPage = query.page ?? 1;
  if (!Number.isInteger(rawPage) || rawPage < 1) {
    throw new InvalidQueryError('page must be a positive integer');
  }

  const rawLimit = query.limit ?? 20;
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
    throw new InvalidQueryError('limit must be an integer between 1 and 100');
  }

  return {
    period: query.period,
    from: fromUtc,
    to: toUtc,
    page: rawPage,
    limit: rawLimit,
  };
}

export class AttendanceQueryService {
  private readonly historyReader: AttendanceHistoryReaderPort;

  constructor(historyReader: AttendanceHistoryReaderPort) {
    this.historyReader = historyReader;
  }

  /**
   * Queries personal attendance history (`GET /api/v1/me/attendance`).
   * Uses allowlist-based fail-closed RBAC: rejects any role not in
   * `ALLOWED_DETAILED_QUERY_ROLES`, requires non-empty linked employeeId,
   * and enforces factoryId against `actor.allowedFactories`.
   */
  async getMyAttendance(
    actor: ActorContext,
    query: AttendanceQueryInput
  ): Promise<AttendanceHistoryPage> {
    if (!ALLOWED_DETAILED_QUERY_ROLES.has(actor.role)) {
      throw new ForbiddenScopeError(
        `${actor.role} is not permitted to query detailed attendance history`
      );
    }

    const linkedEmployeeId = actor.employeeId?.trim();
    if (!linkedEmployeeId) {
      throw new ForbiddenScopeError('Actor has no linked employeeId');
    }

    if (query.employeeId && query.employeeId !== linkedEmployeeId) {
      throw new ForbiddenScopeError(
        'Cannot query another employee attendance via /me/attendance'
      );
    }

    if (
      query.factoryId &&
      !actor.allowedFactories.includes(query.factoryId)
    ) {
      throw new ForbiddenScopeError(
        `Actor is not authorized for factory ${query.factoryId}`
      );
    }

    const normalized = normalizeQueryParams(query);
    const factoryIds = query.factoryId ? [query.factoryId] : undefined;

    const { items, total } = await this.historyReader.queryHistory({
      employeeId: linkedEmployeeId,
      factoryIds,
      period: normalized.period,
      from: normalized.from,
      to: normalized.to,
      page: normalized.page,
      limit: normalized.limit,
    });

    return {
      items,
      pagination: {
        page: normalized.page,
        limit: normalized.limit,
        total,
      },
    };
  }

  /**
   * Queries attendance events within the actor's authorized factory/department scope.
   * Never fabricates missing punches or computes payroll hours.
   */
  async queryByScope(
    actor: ActorContext,
    query: AttendanceQueryInput
  ): Promise<AttendanceHistoryPage> {
    if (!ALLOWED_DETAILED_QUERY_ROLES.has(actor.role)) {
      throw new ForbiddenScopeError(
        `${actor.role} is not permitted to read detailed employee attendance`
      );
    }

    if (actor.role === 'EMPLOYEE') {
      return this.getMyAttendance(actor, query);
    }

    if (actor.allowedFactories.length === 0) {
      throw new ForbiddenScopeError('Actor has no authorized factory scope');
    }

    if (query.factoryId && !actor.allowedFactories.includes(query.factoryId)) {
      throw new ForbiddenScopeError(
        `Actor is not authorized for factory ${query.factoryId}`
      );
    }

    let departmentIds: string[] | undefined;
    if (actor.role === 'SUPERVISOR') {
      if (!actor.allowedDepartments || actor.allowedDepartments.length === 0) {
        throw new ForbiddenScopeError(
          'SUPERVISOR requires non-empty allowedDepartments scope'
        );
      }
      departmentIds = actor.allowedDepartments;
    }

    const factoryIds = query.factoryId
      ? [query.factoryId]
      : actor.allowedFactories;
    const normalized = normalizeQueryParams(query);

    const { items, total } = await this.historyReader.queryHistory({
      employeeId: query.employeeId,
      factoryIds,
      departmentIds,
      period: normalized.period,
      from: normalized.from,
      to: normalized.to,
      page: normalized.page,
      limit: normalized.limit,
    });

    return {
      items,
      pagination: {
        page: normalized.page,
        limit: normalized.limit,
        total,
      },
    };
  }
}
