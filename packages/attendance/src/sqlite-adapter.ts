import { DatabaseSync } from 'node:sqlite';
import type {
  AccessAttemptRepositoryPort,
  AttendanceEventRepositoryPort,
  AttendanceHistoryReaderPort,
  AuditWriterPort,
  EmployeeRefRepositoryPort,
  EmployeeScanStateRepositoryPort,
  GateCommandRepositoryPort,
  GateStationRepositoryPort,
  OutboxWriterPort,
  QrRedemptionPort,
  TransactionManagerPort,
  TxContext,
} from './ports.ts';
import type {
  AccessAttempt,
  AttendanceEvent,
  AttendanceHistoryItem,
  EmployeeRef,
  EmployeeScanState,
  GateCommand,
  GateStation,
  GateStatus,
  ScanResult,
} from './types.ts';
import { toVnIsoString } from './vn-time.ts';

/**
 * Persistent SQLite adapter (WAL + synchronous=FULL) matching the PostgreSQL 16 schema
 * in `infra/migrations/001_tv1_attendance_core.sql`.
 * Serializes `runInTransaction()` calls per connection to safely support async callbacks.
 */
export class SqliteAttendanceStore
  implements
    TransactionManagerPort,
    GateStationRepositoryPort,
    EmployeeRefRepositoryPort,
    AccessAttemptRepositoryPort,
    AttendanceEventRepositoryPort,
    AttendanceHistoryReaderPort,
    EmployeeScanStateRepositoryPort,
    GateCommandRepositoryPort,
    QrRedemptionPort,
    OutboxWriterPort,
    AuditWriterPort
{
  readonly db: DatabaseSync;
  private txCounter = 0;
  private txQueue: Promise<void> = Promise.resolve();

  constructor(dbPath: string) {
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA foreign_keys = ON;
    `);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS factories (
        factory_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
        active INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS factory_sequences (
        factory_id TEXT PRIMARY KEY REFERENCES factories(factory_id),
        next_seq INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS gate_stations (
        station_id TEXT PRIMARY KEY,
        factory_id TEXT NOT NULL REFERENCES factories(factory_id),
        direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
        controller_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED', 'MAINTENANCE'))
      );

      CREATE TABLE IF NOT EXISTS employee_refs (
        employee_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        department_id TEXT NOT NULL,
        home_factory_id TEXT NOT NULL REFERENCES factories(factory_id),
        employment_status TEXT NOT NULL CHECK (employment_status IN ('ACTIVE', 'INACTIVE', 'TERMINATED'))
      );

      CREATE TABLE IF NOT EXISTS access_attempts (
        attempt_id TEXT PRIMARY KEY,
        station_id TEXT NOT NULL REFERENCES gate_stations(station_id),
        request_id TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        factory_id TEXT NOT NULL REFERENCES factories(factory_id),
        direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
        employee_id TEXT,
        qr_issuer TEXT,
        qr_jti TEXT,
        decision TEXT NOT NULL,
        reason_code TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        response_snapshot TEXT NOT NULL,
        UNIQUE (station_id, request_id)
      );

      CREATE TABLE IF NOT EXISTS attendance_events (
        event_id TEXT PRIMARY KEY,
        attempt_id TEXT NOT NULL UNIQUE REFERENCES access_attempts(attempt_id),
        employee_id TEXT NOT NULL,
        factory_id TEXT NOT NULL REFERENCES factories(factory_id),
        station_id TEXT NOT NULL REFERENCES gate_stations(station_id),
        direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
        occurred_at TEXT NOT NULL,
        vn_period TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'SCAN_ACCEPTED',
        local_seq INTEGER NOT NULL,
        mode TEXT NOT NULL,
        policy_version TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'PENDING',
        exception_flags TEXT NOT NULL DEFAULT '[]',
        UNIQUE (factory_id, local_seq)
      );

      CREATE TABLE IF NOT EXISTS employee_scan_states (
        employee_id TEXT NOT NULL,
        factory_id TEXT NOT NULL REFERENCES factories(factory_id),
        last_direction TEXT,
        last_occurred_at TEXT,
        last_event_id TEXT,
        last_command_id TEXT,
        last_command_status TEXT,
        PRIMARY KEY (employee_id, factory_id)
      );

      CREATE TABLE IF NOT EXISTS gate_commands (
        command_id TEXT PRIMARY KEY,
        attempt_id TEXT NOT NULL REFERENCES access_attempts(attempt_id),
        event_id TEXT NOT NULL UNIQUE REFERENCES attendance_events(event_id),
        station_id TEXT NOT NULL REFERENCES gate_stations(station_id),
        controller_id TEXT NOT NULL,
        direction TEXT NOT NULL,
        status TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        dispatched_at TEXT,
        resolved_at TEXT,
        error_code TEXT
      );

      CREATE TABLE IF NOT EXISTS qr_redemptions (
        issuer TEXT NOT NULL,
        jti TEXT NOT NULL,
        employee_id TEXT NOT NULL,
        factory_id TEXT NOT NULL,
        attempt_id TEXT NOT NULL REFERENCES access_attempts(attempt_id) DEFERRABLE INITIALLY DEFERRED,
        outcome TEXT NOT NULL,
        redeemed_at TEXT NOT NULL,
        PRIMARY KEY (issuer, jti)
      );

      CREATE TABLE IF NOT EXISTS sync_outbox (
        message_id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        epoch INTEGER NOT NULL DEFAULT 1,
        schema_version TEXT NOT NULL DEFAULT '1.0',
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        payload_hash TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        created_at TEXT NOT NULL
      );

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
      );
    `);
  }

  seedDefaultData(): void {
    this.db.exec(`
      INSERT OR IGNORE INTO factories (factory_id, name) VALUES
        ('BD', 'Nha may Binh Duong'),
        ('LA', 'Nha may Long An');

      INSERT OR IGNORE INTO factory_sequences (factory_id, next_seq)
      SELECT f.factory_id, COALESCE(MAX(ae.local_seq), 0) + 1
      FROM factories f
      LEFT JOIN attendance_events ae ON ae.factory_id = f.factory_id
      WHERE f.factory_id IN ('BD', 'LA')
      GROUP BY f.factory_id;

      INSERT OR IGNORE INTO gate_stations (station_id, factory_id, direction, controller_id, agent_id, status) VALUES
        ('BD-IN-01', 'BD', 'IN', 'CTRL-BD-01', 'AGENT-BD-01', 'ACTIVE'),
        ('BD-OUT-01', 'BD', 'OUT', 'CTRL-BD-01', 'AGENT-BD-01', 'ACTIVE'),
        ('LA-IN-01', 'LA', 'IN', 'CTRL-LA-01', 'AGENT-LA-01', 'ACTIVE'),
        ('LA-OUT-01', 'LA', 'OUT', 'CTRL-LA-01', 'AGENT-LA-01', 'ACTIVE');

      INSERT OR IGNORE INTO employee_refs (employee_id, display_name, department_id, home_factory_id, employment_status) VALUES
        ('EMP0001', 'Nguyen Van A', 'PROD-BD-01', 'BD', 'ACTIVE'),
        ('EMP0002', 'Tran Thi B', 'PROD-BD-02', 'BD', 'ACTIVE'),
        ('EMP0003', 'Le Van C', 'PROD-LA-01', 'LA', 'ACTIVE'),
        ('EMP0004', 'Pham Thi D', 'PROD-LA-01', 'LA', 'INACTIVE');
    `);
  }

  private enqueueConnectionOp<T>(op: () => Promise<T>): Promise<T> {
    const next = this.txQueue.then(op, op);
    this.txQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  runInTransaction<T>(fn: (tx: TxContext) => Promise<T>): Promise<T> {
    return this.enqueueConnectionOp(async () => {
      this.txCounter += 1;
      const tx: TxContext = { txId: `tx-${this.txCounter}` };
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(tx);
        this.db.exec('COMMIT');
        return result;
      } catch (err) {
        try {
          this.db.exec('ROLLBACK');
        } catch {
          // Ignore rollback error if transaction was already aborted
        }
        throw err;
      }
    });
  }

  findById(stationId: string): Promise<GateStation | null>;
  findById(tx: TxContext, employeeId: string): Promise<EmployeeRef | null>;
  findById(
    tx: TxContext,
    commandId: string
  ): Promise<GateCommand | null>;
  async findById(
    arg1: string | TxContext,
    arg2?: string
  ): Promise<GateStation | EmployeeRef | GateCommand | null> {
    if (typeof arg1 === 'string') {
      const row = this.db
        .prepare(
          `SELECT station_id, factory_id, direction, controller_id, agent_id, status
           FROM gate_stations WHERE station_id = ?`
        )
        .get(arg1) as Record<string, string> | undefined;
      if (!row) return null;
      return {
        stationId: row.station_id!,
        factoryId: row.factory_id!,
        direction: row.direction as 'IN' | 'OUT',
        controllerId: row.controller_id!,
        agentId: row.agent_id!,
        status: row.status as 'ACTIVE' | 'DISABLED' | 'MAINTENANCE',
      };
    }

    if (arg2!.startsWith('cmd-')) {
      const cmdRow = this.db
        .prepare(`SELECT * FROM gate_commands WHERE command_id = ?`)
        .get(arg2!) as Record<string, string | null> | undefined;
      if (!cmdRow) return null;
      return this.mapGateCommandRow(cmdRow);
    }

    const row = this.db
      .prepare(
        `SELECT employee_id, display_name, department_id, home_factory_id, employment_status
         FROM employee_refs WHERE employee_id = ?`
      )
      .get(arg2!) as Record<string, string> | undefined;
    if (!row) return null;
    return {
      employeeId: row.employee_id!,
      displayName: row.display_name!,
      departmentId: row.department_id!,
      homeFactoryId: row.home_factory_id!,
      employmentStatus: row.employment_status as
        | 'ACTIVE'
        | 'INACTIVE'
        | 'TERMINATED',
    };
  }

  async findByStationAndRequestId(
    _tx: TxContext,
    stationId: string,
    requestId: string
  ): Promise<AccessAttempt | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM access_attempts WHERE station_id = ? AND request_id = ?`
      )
      .get(stationId, requestId) as Record<string, string | null> | undefined;
    if (!row) return null;
    return this.mapAccessAttemptRow(row);
  }

  async findByAttemptId(
    _tx: TxContext,
    attemptId: string
  ): Promise<AccessAttempt | null> {
    const row = this.db
      .prepare(`SELECT * FROM access_attempts WHERE attempt_id = ?`)
      .get(attemptId) as Record<string, string | null> | undefined;
    if (!row) return null;
    return this.mapAccessAttemptRow(row);
  }

  private mapAccessAttemptRow(row: Record<string, string | null>): AccessAttempt {
    return {
      attemptId: row.attempt_id!,
      stationId: row.station_id!,
      requestId: row.request_id!,
      payloadHash: row.payload_hash!,
      factoryId: row.factory_id!,
      direction: row.direction as 'IN' | 'OUT',
      employeeId: row.employee_id ?? null,
      qrIssuer: row.qr_issuer ?? null,
      qrJti: row.qr_jti ?? null,
      decision: row.decision as AccessAttempt['decision'],
      reasonCode: row.reason_code as AccessAttempt['reasonCode'],
      occurredAt: row.occurred_at!,
      responseSnapshot: JSON.parse(row.response_snapshot!) as ScanResult,
    };
  }

  private mapGateCommandRow(r: Record<string, string | null>): GateCommand {
    return {
      commandId: r.command_id!,
      attemptId: r.attempt_id!,
      eventId: r.event_id!,
      stationId: r.station_id!,
      controllerId: r.controller_id!,
      direction: r.direction as 'IN' | 'OUT',
      status: r.status as Exclude<GateStatus, 'NOT_APPLICABLE'>,
      expiresAt: r.expires_at!,
      dispatchedAt: r.dispatched_at ?? null,
      resolvedAt: r.resolved_at ?? null,
      errorCode: r.error_code ?? null,
    };
  }

  async save(
    _tx: TxContext,
    entity: AccessAttempt | AttendanceEvent | GateCommand
  ): Promise<void> {
    if ('payloadHash' in entity) {
      this.db
        .prepare(
          `INSERT INTO access_attempts (
            attempt_id, station_id, request_id, payload_hash, factory_id, direction,
            employee_id, qr_issuer, qr_jti, decision, reason_code, occurred_at, response_snapshot
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          entity.attemptId,
          entity.stationId,
          entity.requestId,
          entity.payloadHash,
          entity.factoryId,
          entity.direction,
          entity.employeeId,
          entity.qrIssuer,
          entity.qrJti,
          entity.decision,
          entity.reasonCode,
          entity.occurredAt,
          JSON.stringify(entity.responseSnapshot)
        );
      return;
    }

    if ('localSeq' in entity) {
      this.db
        .prepare(
          `INSERT INTO attendance_events (
            event_id, attempt_id, employee_id, factory_id, station_id, direction,
            occurred_at, vn_period, source, local_seq, mode, policy_version, sync_status, exception_flags
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          entity.eventId,
          entity.attemptId,
          entity.employeeId,
          entity.factoryId,
          entity.stationId,
          entity.direction,
          entity.occurredAt,
          entity.vnPeriod,
          entity.source,
          entity.localSeq,
          entity.mode,
          entity.policyVersion,
          entity.syncStatus,
          JSON.stringify(entity.exceptionFlags)
        );
      return;
    }

    this.db
      .prepare(
        `INSERT INTO gate_commands (
          command_id, attempt_id, event_id, station_id, controller_id, direction,
          status, expires_at, dispatched_at, resolved_at, error_code
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entity.commandId,
        entity.attemptId,
        entity.eventId,
        entity.stationId,
        entity.controllerId,
        entity.direction,
        entity.status,
        entity.expiresAt,
        entity.dispatchedAt,
        entity.resolvedAt,
        entity.errorCode
      );
  }

  async updateGateSnapshot(
    _tx: TxContext,
    attemptId: string,
    gateStatus: GateStatus,
    commandId: string
  ): Promise<void> {
    const row = this.db
      .prepare(`SELECT response_snapshot FROM access_attempts WHERE attempt_id = ?`)
      .get(attemptId) as { response_snapshot: string } | undefined;
    if (!row) return;
    const snap = JSON.parse(row.response_snapshot) as ScanResult;
    snap.gate = gateStatus;
    snap.command_id = commandId;
    this.db
      .prepare(`UPDATE access_attempts SET response_snapshot = ? WHERE attempt_id = ?`)
      .run(JSON.stringify(snap), attemptId);
  }

  async nextLocalSeq(_tx: TxContext, factoryId: string): Promise<number> {
    const row = this.db
      .prepare(
        `UPDATE factory_sequences
         SET next_seq = next_seq + 1
         WHERE factory_id = ?
         RETURNING next_seq - 1 AS seq`
      )
      .get(factoryId) as { seq: number } | undefined;
    if (!row) {
      throw new Error(`Missing sequence row for factory ${factoryId}`);
    }
    return row.seq;
  }

  async queryHistory(filter: {
    employeeId?: string;
    factoryIds?: string[];
    departmentIds?: string[];
    period?: string;
    from?: string;
    to?: string;
    page: number;
    limit: number;
  }): Promise<{ items: AttendanceHistoryItem[]; total: number }> {
    return this.enqueueConnectionOp(async () => {
      const where: string[] = [];
      const params: (string | number)[] = [];

      if (filter.employeeId) {
        where.push('ae.employee_id = ?');
        params.push(filter.employeeId);
      }
      if (filter.factoryIds && filter.factoryIds.length > 0) {
        where.push(
          `ae.factory_id IN (${filter.factoryIds.map(() => '?').join(',')})`
        );
        params.push(...filter.factoryIds);
      }
      if (filter.departmentIds && filter.departmentIds.length > 0) {
        where.push(
          `er.department_id IN (${filter.departmentIds.map(() => '?').join(',')})`
        );
        params.push(...filter.departmentIds);
      }
      if (filter.period) {
        where.push('ae.vn_period = ?');
        params.push(filter.period);
      }
      if (filter.from) {
        where.push('ae.occurred_at >= ?');
        params.push(filter.from);
      }
      if (filter.to) {
        where.push('ae.occurred_at <= ?');
        params.push(filter.to);
      }

      const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
      const countRow = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM attendance_events ae
           LEFT JOIN employee_refs er ON er.employee_id = ae.employee_id
           ${whereClause}`
        )
        .get(...params) as { cnt: number };

      const offset = (filter.page - 1) * filter.limit;
      const rows = this.db
        .prepare(
          `SELECT ae.*, COALESCE(gc.status, 'NOT_APPLICABLE') AS gate_status
           FROM attendance_events ae
           LEFT JOIN employee_refs er ON er.employee_id = ae.employee_id
           LEFT JOIN gate_commands gc ON gc.event_id = ae.event_id
           ${whereClause}
           ORDER BY ae.occurred_at DESC, ae.local_seq DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, filter.limit, offset) as Array<Record<string, string>>;

      const items: AttendanceHistoryItem[] = rows.map((r) => ({
        event_id: r.event_id!,
        employee_id: r.employee_id!,
        factory_id: r.factory_id!,
        station_id: r.station_id!,
        direction: r.direction as 'IN' | 'OUT',
        occurred_at: r.occurred_at!,
        occurred_at_vn: toVnIsoString(r.occurred_at!),
        vn_period: r.vn_period!,
        source: r.source as 'SCAN_ACCEPTED' | 'MANUAL_APPROVED',
        mode: r.mode as 'ONLINE' | 'OFFLINE',
        gate_status: r.gate_status as GateStatus,
        sync_status: r.sync_status as 'PENDING' | 'SYNCED',
        exception_flags: JSON.parse(r.exception_flags!) as string[],
      }));

      return { items, total: countRow.cnt };
    });
  }

  async lockAndGet(
    _tx: TxContext,
    employeeId: string,
    factoryId: string
  ): Promise<EmployeeScanState | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM employee_scan_states WHERE employee_id = ? AND factory_id = ?`
      )
      .get(employeeId, factoryId) as Record<string, string | null> | undefined;
    if (!row) return null;
    return {
      employeeId: row.employee_id!,
      factoryId: row.factory_id!,
      lastDirection: row.last_direction as 'IN' | 'OUT' | null,
      lastOccurredAt: row.last_occurred_at ?? null,
      lastEventId: row.last_event_id ?? null,
      lastCommandId: row.last_command_id ?? null,
      lastCommandStatus: row.last_command_status as GateStatus | null,
    };
  }

  async upsert(_tx: TxContext, state: EmployeeScanState): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO employee_scan_states (
          employee_id, factory_id, last_direction, last_occurred_at,
          last_event_id, last_command_id, last_command_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (employee_id, factory_id) DO UPDATE SET
          last_direction = excluded.last_direction,
          last_occurred_at = excluded.last_occurred_at,
          last_event_id = excluded.last_event_id,
          last_command_id = excluded.last_command_id,
          last_command_status = excluded.last_command_status`
      )
      .run(
        state.employeeId,
        state.factoryId,
        state.lastDirection,
        state.lastOccurredAt,
        state.lastEventId,
        state.lastCommandId,
        state.lastCommandStatus
      );
  }

  async updateCommandStatus(
    _tx: TxContext,
    employeeId: string,
    factoryId: string,
    commandId: string,
    status: GateStatus
  ): Promise<void> {
    this.db
      .prepare(
        `UPDATE employee_scan_states
         SET last_command_status = ?
         WHERE employee_id = ? AND factory_id = ? AND last_command_id = ?`
      )
      .run(status, employeeId, factoryId, commandId);
  }

  async claimForDispatch(
    _tx: TxContext,
    commandId: string,
    dispatchedAt: string,
    nowIso: string
  ): Promise<boolean> {
    const info = this.db
      .prepare(
        `UPDATE gate_commands
         SET status = 'DISPATCHING', dispatched_at = ?
         WHERE command_id = ? AND status = 'PENDING' AND expires_at > ?`
      )
      .run(dispatchedAt, commandId, nowIso);
    return Number(info.changes) > 0;
  }

  async resolve(
    _tx: TxContext,
    commandId: string,
    expectedSourceStatuses: ReadonlyArray<'PENDING' | 'DISPATCHING'>,
    status: Exclude<GateStatus, 'PENDING' | 'DISPATCHING' | 'NOT_APPLICABLE'>,
    resolvedAt: string,
    errorCode: string | null = null
  ): Promise<boolean> {
    if (expectedSourceStatuses.length === 0) return false;
    const placeholders = expectedSourceStatuses.map(() => '?').join(',');
    const info = this.db
      .prepare(
        `UPDATE gate_commands
         SET status = ?, resolved_at = ?, error_code = ?
         WHERE command_id = ? AND status IN (${placeholders})`
      )
      .run(status, resolvedAt, errorCode, commandId, ...expectedSourceStatuses);
    return Number(info.changes) > 0;
  }

  async findUnresolved(_tx: TxContext): Promise<GateCommand[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM gate_commands WHERE status IN ('PENDING', 'DISPATCHING')`
      )
      .all() as Array<Record<string, string | null>>;
    return rows.map((r) => this.mapGateCommandRow(r));
  }

  async tryRedeem(
    _tx: TxContext,
    input: {
      issuer: string;
      jti: string;
      employeeId: string;
      factoryId: string;
      attemptId: string;
      outcome: 'RECORDED' | 'DUPLICATE_IGNORED' | 'SUPPORT_REQUIRED';
      redeemedAt: string;
    }
  ): Promise<{ ok: boolean }> {
    const info = this.db
      .prepare(
        `INSERT OR IGNORE INTO qr_redemptions (
          issuer, jti, employee_id, factory_id, attempt_id, outcome, redeemed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.issuer,
        input.jti,
        input.employeeId,
        input.factoryId,
        input.attemptId,
        input.outcome,
        input.redeemedAt
      );
    return { ok: Number(info.changes) > 0 };
  }

  async enqueue(
    _tx: TxContext,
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
  ): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO sync_outbox (
          message_id, agent_id, epoch, schema_version, aggregate_type, aggregate_id,
          payload_hash, payload, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`
      )
      .run(
        message.messageId,
        message.agentId,
        message.epoch,
        message.schemaVersion,
        message.aggregateType,
        message.aggregateId,
        message.payloadHash,
        JSON.stringify(message.payload),
        message.createdAt
      );
  }

  async record(
    _tx: TxContext,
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
  ): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO audit_entries (
          audit_id, actor_id, device_id, action, target_type, target_id,
          result, reason_code, correlation_id, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.auditId,
        entry.actorId,
        entry.deviceId,
        entry.action,
        entry.targetType,
        entry.targetId,
        entry.result,
        entry.reasonCode,
        entry.correlationId,
        entry.occurredAt
      );
  }

  close(): void {
    this.db.close();
  }
}
