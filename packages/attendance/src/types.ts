export type Direction = 'IN' | 'OUT';
export type OperatingMode = 'ONLINE' | 'OFFLINE';

export type AttendanceDecision =
  | 'RECORDED'
  | 'DUPLICATE_IGNORED'
  | 'REJECTED'
  | 'SUPPORT_REQUIRED';

export type GateStatus =
  | 'PENDING'
  | 'DISPATCHING'
  | 'ACCEPTED'
  | 'EXECUTED'
  | 'REJECTED'
  | 'FAILED'
  | 'UNKNOWN'
  | 'NOT_APPLICABLE';

export type SyncStatus = 'PENDING' | 'SYNCED' | 'NOT_APPLICABLE';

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

export interface ScanRequestInput {
  stationId: string;
  requestId: string;
  qrToken: string;
  kioskScannedAt?: string;
  mode?: OperatingMode;
  policyVersion?: string;
}

export interface ScanResult {
  httpStatus: 200 | 409 | 503;
  request_id: string;
  attempt_id: string | null;
  event_id: string | null;
  command_id: string | null;
  attendance: AttendanceDecision;
  gate: GateStatus;
  sync: SyncStatus;
  direction: Direction | null;
  factory_id: string | null;
  station_id: string;
  employee_id: string | null;
  occurred_at: string;
  vn_period: string | null;
  reason_code: ReasonCode;
  is_retry_replay: boolean;
}

export interface GateStation {
  stationId: string;
  factoryId: string;
  direction: Direction;
  controllerId: string;
  agentId: string;
  status: 'ACTIVE' | 'DISABLED' | 'MAINTENANCE';
}

export interface EmployeeRef {
  employeeId: string;
  displayName: string;
  departmentId: string;
  homeFactoryId: string;
  employmentStatus: 'ACTIVE' | 'INACTIVE' | 'TERMINATED';
}

export interface AccessAttempt {
  attemptId: string;
  stationId: string;
  requestId: string;
  payloadHash: string;
  factoryId: string;
  direction: Direction;
  employeeId: string | null;
  qrIssuer: string | null;
  qrJti: string | null;
  decision: AttendanceDecision;
  reasonCode: ReasonCode;
  occurredAt: string;
  responseSnapshot: ScanResult;
}

export interface AttendanceEvent {
  eventId: string;
  attemptId: string;
  employeeId: string;
  factoryId: string;
  stationId: string;
  direction: Direction;
  occurredAt: string;
  vnPeriod: string;
  source: 'SCAN_ACCEPTED' | 'MANUAL_APPROVED';
  localSeq: number;
  mode: OperatingMode;
  policyVersion: string;
  syncStatus: 'PENDING' | 'SYNCED';
  exceptionFlags: string[];
}

export interface EmployeeScanState {
  employeeId: string;
  factoryId: string;
  lastDirection: Direction | null;
  lastOccurredAt: string | null;
  lastEventId: string | null;
  lastCommandId: string | null;
  lastCommandStatus: GateStatus | null;
}

export interface GateCommand {
  commandId: string;
  attemptId: string;
  eventId: string;
  stationId: string;
  controllerId: string;
  direction: Direction;
  status: Exclude<GateStatus, 'NOT_APPLICABLE'>;
  expiresAt: string;
  dispatchedAt: string | null;
  resolvedAt: string | null;
  errorCode: string | null;
}

export type ActorRole =
  | 'EMPLOYEE'
  | 'SUPERVISOR'
  | 'HR_OPERATOR'
  | 'HR_APPROVER'
  | 'SECURITY_GUARD'
  | 'SYSTEM_ADMIN'
  | 'EXECUTIVE';

export interface ActorContext {
  actorId: string;
  employeeId: string;
  role: ActorRole;
  allowedFactories: string[];
  allowedDepartments?: string[];
}

export interface AttendanceQueryInput {
  period?: string;
  from?: string;
  to?: string;
  employeeId?: string;
  factoryId?: string;
  page?: number;
  limit?: number;
}

export interface AttendanceHistoryItem {
  event_id: string;
  employee_id: string;
  factory_id: string;
  station_id: string;
  direction: Direction;
  occurred_at: string;
  occurred_at_vn: string;
  vn_period: string;
  source: 'SCAN_ACCEPTED' | 'MANUAL_APPROVED';
  mode: OperatingMode;
  gate_status: GateStatus;
  sync_status: 'PENDING' | 'SYNCED';
  exception_flags: string[];
}

export interface AttendanceHistoryPage {
  items: AttendanceHistoryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
}
