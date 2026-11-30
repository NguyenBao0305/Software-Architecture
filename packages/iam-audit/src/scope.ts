import type { ActorContext, ActorRole } from '../../core/src/scan-vocabulary.ts';
import { ForbiddenScopeError } from './errors.ts';

const ATTENDANCE_ROLES: ReadonlySet<ActorRole> = new Set(['EMPLOYEE', 'SUPERVISOR', 'HR_OPERATOR', 'HR_APPROVER']);

export interface AttendanceReadScope {
  employeeId?: string;
  factoryIds?: string[];
  departmentIds?: string[];
}

export interface AttendanceReadRequest {
  employeeId?: string;
  factoryId?: string;
}

/**
 * Quy tắc fail-closed trùng `AttendanceQueryService` của TV1.
 * Hàm này không đọc dữ liệu công. Use case truy vấn vẫn là của TV1.
 */
export function authorizeAttendanceRead(
  actor: ActorContext,
  query: AttendanceReadRequest,
  channel: 'me' | 'scope',
): AttendanceReadScope {
  if (!ATTENDANCE_ROLES.has(actor.role)) {
    throw new ForbiddenScopeError(
      channel === 'me'
        ? 'Vai trò này không được xem công chi tiết'
        : 'Vai trò này không được xem công chi tiết',
    );
  }

  if (channel === 'me' || actor.role === 'EMPLOYEE') return authorizeOwnAttendance(actor, query);

  if (actor.allowedFactories.length === 0) {
    throw new ForbiddenScopeError('Tài khoản chưa được gán nhà máy');
  }
  if (query.factoryId && !actor.allowedFactories.includes(query.factoryId)) {
    throw new ForbiddenScopeError('Ngoài phạm vi');
  }

  let departmentIds: string[] | undefined;
  if (actor.role === 'SUPERVISOR') {
    if (!actor.allowedDepartments || actor.allowedDepartments.length === 0) {
      throw new ForbiddenScopeError('Giám sát chưa được gán bộ phận');
    }
    departmentIds = actor.allowedDepartments;
  }

  return {
    employeeId: query.employeeId,
    factoryIds: query.factoryId ? [query.factoryId] : [...actor.allowedFactories],
    ...(departmentIds ? { departmentIds } : {}),
  };
}

function authorizeOwnAttendance(actor: ActorContext, query: AttendanceReadRequest): AttendanceReadScope {
  const employeeId = actor.employeeId?.trim();
  if (!employeeId) throw new ForbiddenScopeError('Tài khoản chưa gắn mã nhân viên');
  if (query.employeeId && query.employeeId !== employeeId) {
    throw new ForbiddenScopeError('Nhân viên chỉ xem dữ liệu của mình');
  }
  if (query.factoryId && !actor.allowedFactories.includes(query.factoryId)) {
    throw new ForbiddenScopeError('Ngoài phạm vi');
  }
  return {
    employeeId,
    factoryIds: query.factoryId ? [query.factoryId] : undefined,
  };
}
