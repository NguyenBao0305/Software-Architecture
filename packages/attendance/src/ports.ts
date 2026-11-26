import type {
  AccessAttempt,
  AttendanceEvent,
  AttendanceHistoryItem,
  EmployeeRef,
  EmployeeScanState,
  GateCommand,
  GateStation,
  GateStatus,
} from './types.ts';

export interface TxContext {
  readonly txId: string;
}

export interface ClockPort {
  now(): Date;
  isTrusted(): boolean;
}

export interface TransactionManagerPort {
  runInTransaction<T>(fn: (tx: TxContext) => Promise<T>): Promise<T>;
}

export type QrVerifyOutcome =
  | {
      valid: true;
      issuer: string;
      jti: string;
      employeeId: string;
      factoryId: string;
    }
  | {
      valid: false;
      reasonCode: 'QR_EXPIRED' | 'QR_INVALID' | 'WRONG_FACTORY';
      employeeId?: string;
      issuer?: string;
      jti?: string;
    };

export interface QrVerifierPort {
  verify(qrToken: string, expectedFactoryId: string, now: Date): QrVerifyOutcome;
}

export interface QrRedemptionPort {
  tryRedeem(
    tx: TxContext,
    input: {
      issuer: string;
      jti: string;
      employeeId: string;
      factoryId: string;
      attemptId: string;
      outcome: 'RECORDED' | 'DUPLICATE_IGNORED' | 'SUPPORT_REQUIRED';
      redeemedAt: string;
    }
  ): Promise<{ ok: boolean }>;
}

export interface GateStationRepositoryPort {
  findById(stationId: string): Promise<GateStation | null>;
}

export interface EmployeeRefRepositoryPort {
  findById(tx: TxContext, employeeId: string): Promise<EmployeeRef | null>;
}

export interface AccessAttemptRepositoryPort {
  findByStationAndRequestId(
    tx: TxContext,
    stationId: string,
    requestId: string
  ): Promise<AccessAttempt | null>;
  findByAttemptId(tx: TxContext, attemptId: string): Promise<AccessAttempt | null>;
  save(tx: TxContext, attempt: AccessAttempt): Promise<void>;
  updateGateSnapshot(
    tx: TxContext,
    attemptId: string,
    gateStatus: GateStatus,
    commandId: string
  ): Promise<void>;
}

export interface AttendanceEventRepositoryPort {
  save(tx: TxContext, event: AttendanceEvent): Promise<void>;
  nextLocalSeq(tx: TxContext, factoryId: string): Promise<number>;
}

export interface AttendanceHistoryReaderPort {
  queryHistory(filter: {
    employeeId?: string;
    factoryIds?: string[];
    departmentIds?: string[];
    period?: string;
    from?: string;
    to?: string;
    page: number;
    limit: number;
  }): Promise<{ items: AttendanceHistoryItem[]; total: number }>;
}

export interface EmployeeScanStateRepositoryPort {
  lockAndGet(
    tx: TxContext,
    employeeId: string,
    factoryId: string
  ): Promise<EmployeeScanState | null>;
  upsert(tx: TxContext, state: EmployeeScanState): Promise<void>;
  updateCommandStatus(
    tx: TxContext,
    employeeId: string,
    factoryId: string,
    commandId: string,
    status: GateStatus
  ): Promise<void>;
}

export interface GateCommandRepositoryPort {
  save(tx: TxContext, command: GateCommand): Promise<void>;
  findById(tx: TxContext, commandId: string): Promise<GateCommand | null>;
  claimForDispatch(
    tx: TxContext,
    commandId: string,
    dispatchedAt: string,
    nowIso: string
  ): Promise<boolean>;
  resolve(
    tx: TxContext,
    commandId: string,
    expectedSourceStatuses: ReadonlyArray<'PENDING' | 'DISPATCHING'>,
    status: Exclude<GateStatus, 'PENDING' | 'DISPATCHING' | 'NOT_APPLICABLE'>,
    resolvedAt: string,
    errorCode?: string | null
  ): Promise<boolean>;
  findUnresolved(tx: TxContext): Promise<GateCommand[]>;
}

export interface OutboxWriterPort {
  enqueue(
    tx: TxContext,
    message: {
      messageId: string;
      agentId: string;
      epoch: number;
      schemaVersion: string;
      aggregateType: string;
      aggregateId: string;
      payloadHash: string;
      payload: unknown;
      createdAt: string;
    }
  ): Promise<void>;
}

export interface AuditWriterPort {
  record(
    tx: TxContext,
    entry: {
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
  ): Promise<void>;
}

export interface GateDispatchResult {
  status: 'EXECUTED' | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'UNKNOWN';
  errorCode?: string;
}

export interface GateDispatcherPort {
  dispatch(
    command: GateCommand,
    options?: { deadlineMs: number }
  ): Promise<GateDispatchResult>;
}

export interface GateStatusQueryPort {
  queryStatus(commandId: string): Promise<GateDispatchResult | null>;
}
