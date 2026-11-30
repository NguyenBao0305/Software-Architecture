/** Từ vựng kết quả quét đã chốt trong hợp đồng attendance 1.1.0 của TV1. Không thêm mã mới vào response quét. */

export type Direction = 'IN' | 'OUT';

export type AttendanceDecision = 'RECORDED' | 'DUPLICATE_IGNORED' | 'REJECTED' | 'SUPPORT_REQUIRED';

export type GateDispatchStatus = 'EXECUTED' | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'UNKNOWN';

export type ReasonCode =
  | 'OK'
  | 'REPLAY_DETECTED'
  | 'QR_EXPIRED'
  | 'QR_INVALID'
  | 'WRONG_FACTORY'
  | 'DUPLICATE_WITHIN_10S'
  | 'PREVIOUS_COMMAND_UNKNOWN'
  | 'STATION_DISABLED'
  | 'STATION_NOT_FOUND'
  | 'EMPLOYEE_INACTIVE'
  | 'CLOCK_UNTRUSTED'
  | 'DB_UNAVAILABLE'
  | 'REQUEST_CONFLICT';

export interface GateDispatchResult {
  status: GateDispatchStatus;
  errorCode?: string;
}

/** Lệnh cổng theo kiểu camelCase mà `GateDispatcherPort` của TV1 nhận. */
export interface AttendanceGateCommand {
  commandId: string;
  attemptId: string;
  eventId: string;
  stationId: string;
  controllerId: string;
  direction: Direction;
  status: string;
  expiresAt: string;
  dispatchedAt: string | null;
  resolvedAt: string | null;
  errorCode: string | null;
}

export interface GateDispatcherPort {
  dispatch(command: AttendanceGateCommand, options?: { deadlineMs: number }): Promise<GateDispatchResult>;
}

export interface GateStatusQueryPort {
  queryStatus(commandId: string): Promise<GateDispatchResult | null>;
}

export type ActorRole =
  | 'EMPLOYEE'
  | 'SUPERVISOR'
  | 'HR_OPERATOR'
  | 'HR_APPROVER'
  | 'SECURITY_GUARD'
  | 'SYSTEM_ADMIN'
  | 'EXECUTIVE';

/** Cùng các trường `ActorContext` trong `packages/attendance` của TV1. */
export interface ActorContext {
  actorId: string;
  employeeId: string;
  role: ActorRole;
  allowedFactories: string[];
  allowedDepartments?: string[];
}
