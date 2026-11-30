export const UI_CONTRACT_VERSION = '2.0' as const;
export const SOURCE_CONTRACTS = { attendance: '1.1.0', qr: '1.0.0' } as const;

export type FactoryId = string;
export type Direction = 'IN' | 'OUT';

export interface IssueQrTokenRequest {
  factory_id: FactoryId;
}

export interface QrTokenResponse {
  token: string;
  expires_at: string;
}

export type QrIssueReasonCode = 'AUTH_REQUIRED' | 'FACTORY_ACCESS_DENIED' | 'INVALID_QR_REQUEST' | 'QR_ISSUE_UNAVAILABLE';

export interface QrIssueError {
  reason_code: QrIssueReasonCode;
}

export interface ScanRequest {
  request_id: string;
  qr_token: string;
  kiosk_scanned_at?: string;
}

export type AttendanceStatus = 'RECORDED' | 'DUPLICATE_IGNORED' | 'REJECTED' | 'SUPPORT_REQUIRED';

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

export type ProposedReasonCode = 'POLICY_UNAVAILABLE';

export interface ScanResult {
  request_id: string;
  attempt_id: string | null;
  event_id: string | null;
  command_id: string | null;
  attendance: AttendanceStatus;
  gate: GateStatus;
  sync: SyncStatus;
  direction: Direction | null;
  factory_id: FactoryId | null;
  station_id: string;
  employee_id: string | null;
  occurred_at: string;
  vn_period: string | null;
  reason_code: ReasonCode | ProposedReasonCode;
  is_retry_replay: boolean;
}

export interface ApiError {
  error?: string;
  message?: string;
  reason_code?: string;
}

export interface AttendanceHistoryQuery {
  period?: string;
  from?: string;
  to?: string;
  factory_id?: FactoryId;
  page?: number;
  limit?: number;
}

export interface AttendanceHistoryItem {
  event_id: string;
  employee_id: string;
  factory_id: FactoryId;
  station_id: string;
  direction: Direction;
  occurred_at: string;
  occurred_at_vn: string;
  vn_period: string;
  source: 'SCAN_ACCEPTED' | 'MANUAL_APPROVED';
  mode: 'ONLINE' | 'OFFLINE';
  gate_status: GateStatus;
  sync_status: 'PENDING' | 'SYNCED';
  exception_flags: string[];
}

export interface AttendanceHistoryPage {
  items: AttendanceHistoryItem[];
  pagination: { page: number; limit: number; total: number };
}

export type AgentMode = 'ONLINE' | 'LOCAL' | 'HALTED';

export interface StationStatus {
  station_id: string;
  factory_id: FactoryId;
  factory_name: string;
  direction: Direction;
  enabled: boolean;
  agent_mode: AgentMode;
  policy_expires_at: string;
  outbox_pending: number;
  gate_capabilities: { query_status: boolean };
  server_time: string;
}

export interface MeResponse {
  employee_id: string;
  display_name: string;
  allowed_factories: { factory_id: FactoryId; name: string }[];
}
