import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  AttendanceQueryService,
  ForbiddenScopeError,
  InvalidQueryError,
  QueryScanRetryUseCase,
  RecoverGateCommandsUseCase,
  ScanAttendanceUseCase,
  SqliteAttendanceStore,
  type ActorRole,
  type ClockPort,
  type GateDispatcherPort,
  type QrVerifierPort,
  type QrVerifyOutcome,
} from '../../packages/attendance/src/index.ts';

class FakeClock implements ClockPort {
  private current: Date;
  private trusted = true;

  constructor(iso: string) {
    this.current = new Date(iso);
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  isTrusted(): boolean {
    return this.trusted;
  }

  setNow(iso: string): void {
    this.current = new Date(iso);
  }

  advanceMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }

  setTrusted(trusted: boolean): void {
    this.trusted = trusted;
  }
}

interface TestTokenPayload {
  iss: string;
  sub: string;
  aud: string;
  jti: string;
  expMs: number;
}

class TestQrVerifier implements QrVerifierPort {
  verify(qrToken: string, expectedFactoryId: string, now: Date): QrVerifyOutcome {
    try {
      const parsed = JSON.parse(qrToken) as TestTokenPayload;
      if (parsed.aud !== expectedFactoryId) {
        return {
          valid: false,
          reasonCode: 'WRONG_FACTORY',
          employeeId: parsed.sub,
          issuer: parsed.iss,
          jti: parsed.jti,
        };
      }
      if (now.getTime() >= parsed.expMs) {
        return {
          valid: false,
          reasonCode: 'QR_EXPIRED',
          employeeId: parsed.sub,
          issuer: parsed.iss,
          jti: parsed.jti,
        };
      }
      return {
        valid: true,
        issuer: parsed.iss,
        jti: parsed.jti,
        employeeId: parsed.sub,
        factoryId: parsed.aud,
      };
    } catch {
      return { valid: false, reasonCode: 'QR_INVALID' };
    }
  }
}

function makeToken(
  jti: string,
  now: Date,
  ttlMs = 30_000,
  sub = 'EMP0001',
  aud = 'BD'
): string {
  return JSON.stringify({
    iss: 'tmc-central',
    sub,
    aud,
    jti,
    expMs: now.getTime() + ttlMs,
  } satisfies TestTokenPayload);
}

describe('TV1 Attendance Core & Query Tests (T01, T05-T09, T20, T22)', () => {
  let tempDir: string;
  let dbPath: string;
  let store: SqliteAttendanceStore;
  let clock: FakeClock;
  let gateCalls: number;
  let gateOutcome: 'EXECUTED' | 'ACCEPTED' | 'UNKNOWN';
  let gateThrows: boolean;
  let useCase: ScanAttendanceUseCase;
  let retryQuery: QueryScanRetryUseCase;
  let queryService: AttendanceQueryService;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'tmc-tv1-'));
    dbPath = join(tempDir, 'agent-bd.sqlite');
    store = new SqliteAttendanceStore(dbPath);
    store.seedDefaultData();
    clock = new FakeClock('2026-11-26T01:00:00.000Z');
    gateCalls = 0;
    gateOutcome = 'EXECUTED';
    gateThrows = false;

    const gateDispatcher: GateDispatcherPort = {
      async dispatch(_cmd, options) {
        gateCalls += 1;
        assert.ok(options && options.deadlineMs > 0 && options.deadlineMs <= 1000);
        if (gateThrows) {
          throw new Error('Gate controller timeout');
        }
        return { status: gateOutcome };
      },
    };

    useCase = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: store,
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher,
    });
    retryQuery = new QueryScanRetryUseCase(store, store);
    queryService = new AttendanceQueryService(store);
  });

  afterEach(() => {
    store.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('T01: valid token on IN station records 1 attendance event, 1 gate command, 1 outbox, 1 audit', async () => {
    const token = makeToken('jti-t01', clock.now());
    const res = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t01',
      qrToken: token,
    });

    assert.equal(res.httpStatus, 200);
    assert.equal(res.attendance, 'RECORDED');
    assert.equal(res.gate, 'EXECUTED');
    assert.equal(res.sync, 'PENDING');
    assert.equal(res.direction, 'IN');
    assert.equal(res.factory_id, 'BD');
    assert.equal(res.employee_id, 'EMP0001');
    assert.equal(res.reason_code, 'OK');
    assert.equal(gateCalls, 1);

    const evtCount = store.db.prepare('SELECT COUNT(*) AS c FROM attendance_events').get() as { c: number };
    const cmdCount = store.db.prepare('SELECT COUNT(*) AS c FROM gate_commands').get() as { c: number };
    const outboxCount = store.db.prepare('SELECT COUNT(*) AS c FROM sync_outbox').get() as { c: number };
    const auditCount = store.db.prepare('SELECT COUNT(*) AS c FROM audit_entries').get() as { c: number };
    assert.equal(evtCount.c, 1);
    assert.equal(cmdCount.c, 1);
    assert.equal(outboxCount.c, 1);
    assert.equal(auditCount.c, 1);
  });

  it('T05 & Concurrency: concurrent same/different requests serialize cleanly on SQLite and expired retry succeeds', async () => {
    const tokenA = makeToken('jti-t05-a', clock.now(), 30_000, 'EMP0001');
    const tokenB = makeToken('jti-t05-b', clock.now(), 30_000, 'EMP0002');

    // Concurrent calls: two with same request_id + one different employee
    const [rA1, rA2, rB] = await Promise.all([
      useCase.execute({ stationId: 'BD-IN-01', requestId: 'req-t05-a', qrToken: tokenA }),
      useCase.execute({ stationId: 'BD-IN-01', requestId: 'req-t05-a', qrToken: tokenA }),
      useCase.execute({ stationId: 'BD-IN-01', requestId: 'req-t05-b', qrToken: tokenB }),
    ]);

    assert.equal(rA1.httpStatus, 200);
    assert.equal(rA2.httpStatus, 200);
    assert.equal(rA1.event_id, rA2.event_id);
    assert.equal(rA2.is_retry_replay, true);
    assert.equal(rB.httpStatus, 200);
    assert.equal(rB.attendance, 'RECORDED');
    assert.equal(gateCalls, 2);

    // Advance 60s -> tokenA is now expired; retry still returns original result
    clock.advanceMs(60_000);
    const lateRetry = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t05-a',
      qrToken: tokenA,
    });
    assert.equal(lateRetry.attendance, 'RECORDED');
    assert.equal(lateRetry.event_id, rA1.event_id);
    assert.equal(lateRetry.is_retry_replay, true);
    assert.equal(gateCalls, 2);

    const polled = await retryQuery.execute('BD-IN-01', 'req-t05-a');
    assert.ok(polled);
    assert.equal(polled.event_id, rA1.event_id);
    assert.equal(await retryQuery.execute('BD-OUT-01', 'req-t05-a'), null);
  });

  it('T06: same request_id with different qr_token returns 409 REQUEST_CONFLICT and preserves original event', async () => {
    const token1 = makeToken('jti-t06-a', clock.now());
    const token2 = makeToken('jti-t06-b', clock.now());

    const first = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t06',
      qrToken: token1,
    });
    assert.equal(first.attendance, 'RECORDED');

    const conflict = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t06',
      qrToken: token2,
    });
    assert.equal(conflict.httpStatus, 409);
    assert.equal(conflict.reason_code, 'REQUEST_CONFLICT');
    assert.equal(gateCalls, 1);

    const evtCount = store.db.prepare('SELECT COUNT(*) AS c FROM attendance_events').get() as { c: number };
    assert.equal(evtCount.c, 1);
  });

  it('T07: 9999ms same-direction is DUPLICATE_IGNORED and token is redeemed; 10000ms is RECORDED', async () => {
    const t1 = makeToken('jti-t07-1', clock.now());
    const r1 = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t07-1',
      qrToken: t1,
    });
    assert.equal(r1.attendance, 'RECORDED');

    clock.advanceMs(9_999);
    const t2 = makeToken('jti-t07-2', clock.now());
    const r2 = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t07-2',
      qrToken: t2,
    });
    assert.equal(r2.httpStatus, 200);
    assert.equal(r2.attendance, 'DUPLICATE_IGNORED');
    assert.equal(r2.reason_code, 'DUPLICATE_WITHIN_10S');
    assert.equal(r2.event_id, r1.event_id);
    assert.equal(gateCalls, 1);

    clock.advanceMs(1);
    const replayT2 = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t07-3',
      qrToken: t2,
    });
    assert.equal(replayT2.attendance, 'REJECTED');
    assert.equal(replayT2.reason_code, 'REPLAY_DETECTED');

    const t3 = makeToken('jti-t07-3', clock.now());
    const r3 = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t07-4',
      qrToken: t3,
    });
    assert.equal(r3.attendance, 'RECORDED');
    assert.equal(gateCalls, 2);
  });

  it('T08: IN -> OUT -> IN with three new tokens within 10s records all 3 events with station direction', async () => {
    const r1 = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t08-1',
      qrToken: makeToken('jti-t08-1', clock.now()),
    });
    clock.advanceMs(2_000);
    const r2 = await useCase.execute({
      stationId: 'BD-OUT-01',
      requestId: 'req-t08-2',
      qrToken: makeToken('jti-t08-2', clock.now()),
    });
    clock.advanceMs(2_000);
    const r3 = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t08-3',
      qrToken: makeToken('jti-t08-3', clock.now()),
    });

    assert.equal(r1.attendance, 'RECORDED');
    assert.equal(r1.direction, 'IN');
    assert.equal(r2.attendance, 'RECORDED');
    assert.equal(r2.direction, 'OUT');
    assert.equal(r3.attendance, 'RECORDED');
    assert.equal(r3.direction, 'IN');
    assert.equal(gateCalls, 3);
  });

  it('T09: pre-commit rollback clears all 7 tables; real DISPATCHING blocks opposite gate and recovers cleanly; unexpired PENDING aborts on restart', async () => {
    // Part A: Failure before commit -> 0 rows across all 7 tables
    const failingOutboxUseCase = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: store,
      outboxWriter: {
        async enqueue() {
          throw new Error('Disk I/O error before commit');
        },
      },
      auditWriter: store,
      gateDispatcher: { async dispatch() { gateCalls += 1; return { status: 'EXECUTED' }; } },
    });

    const failedBeforeCommit = await failingOutboxUseCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t09-fail',
      qrToken: makeToken('jti-t09-fail', clock.now()),
    });
    assert.equal(failedBeforeCommit.httpStatus, 503);
    assert.equal(failedBeforeCommit.reason_code, 'DB_UNAVAILABLE');
    assert.equal(gateCalls, 0);

    for (const tbl of [
      'access_attempts',
      'qr_redemptions',
      'attendance_events',
      'employee_scan_states',
      'gate_commands',
      'sync_outbox',
      'audit_entries',
    ]) {
      const row = store.db.prepare(`SELECT COUNT(*) AS c FROM ${tbl}`).get() as { c: number };
      assert.equal(row.c, 0, `Expected 0 rows in ${tbl} after rollback`);
    }

    // Part B: Hold dispatcher after claim -> verify all 3 records are DISPATCHING & opposite gate is blocked
    let releaseDispatch!: () => void;
    let enteredDispatch!: () => void;
    const enteredPromise = new Promise<void>((resolve) => {
      enteredDispatch = resolve;
    });
    const holdDispatcher: GateDispatcherPort = {
      async dispatch() {
        gateCalls += 1;
        enteredDispatch();
        await new Promise<void>((resolve) => {
          releaseDispatch = resolve;
        });
        return { status: 'EXECUTED' };
      },
    };

    const heldUseCase = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: store,
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher: holdDispatcher,
    });

    const inFlightPromise = heldUseCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t09-inflight',
      qrToken: makeToken('jti-t09-inflight', clock.now()),
    });
    await enteredPromise;

    // Verify all 3 records in DB are DISPATCHING
    const cmdRow = store.db.prepare(`SELECT status FROM gate_commands`).get() as { status: string };
    const stateRow = store.db.prepare(`SELECT last_command_status FROM employee_scan_states WHERE employee_id = 'EMP0001'`).get() as { last_command_status: string };
    const attRow = store.db.prepare(`SELECT response_snapshot FROM access_attempts WHERE request_id = 'req-t09-inflight'`).get() as { response_snapshot: string };
    assert.equal(cmdRow.status, 'DISPATCHING');
    assert.equal(stateRow.last_command_status, 'DISPATCHING');
    assert.equal((JSON.parse(attRow.response_snapshot) as { gate: string }).gate, 'DISPATCHING');

    // Opposite gate scan while DISPATCHING must be blocked with SUPPORT_REQUIRED
    const blockedOpposite = await useCase.execute({
      stationId: 'BD-OUT-01',
      requestId: 'req-t09-opp-while-disp',
      qrToken: makeToken('jti-t09-opp-while-disp', clock.now()),
    });
    assert.equal(blockedOpposite.attendance, 'SUPPORT_REQUIRED');
    assert.equal(blockedOpposite.gate, 'DISPATCHING');
    assert.equal(gateCalls, 1);

    // Run recovery on the SAME open store while DISPATCHING -> moves all 3 to UNKNOWN
    const recovery = new RecoverGateCommandsUseCase({
      clock,
      txManager: store,
      gateCommandRepo: store,
      attemptRepo: store,
      scanStateRepo: store,
    });
    const recRes = await recovery.recover();
    assert.equal(recRes.resolvedDispatching, 1);

    // Release stale in-flight promise -> POST must return persisted UNKNOWN (matching GET retry), NOT stale EXECUTED
    releaseDispatch();
    const stalePostRes = await inFlightPromise;
    assert.equal(stalePostRes.gate, 'UNKNOWN');
    const staleRetryRes = await retryQuery.execute('BD-IN-01', 'req-t09-inflight');
    assert.equal(staleRetryRes?.gate, stalePostRes.gate);

    // Direct assertion: conditional resolve from DISPATCHING -> EXECUTED returns false after recovery
    const staleResolveWon = await store.runInTransaction(async (tx) =>
      store.resolve(tx, afterCommitCmdId(), ['DISPATCHING'], 'EXECUTED', clock.now().toISOString())
    );
    assert.equal(staleResolveWon, false);

    function afterCommitCmdId(): string {
      const r = store.db.prepare(`SELECT command_id FROM gate_commands`).get() as { command_id: string };
      return r.command_id;
    }

    const cmdAfter = store.db.prepare(`SELECT status, error_code FROM gate_commands`).get() as { status: string; error_code: string };
    const stateAfter = store.db.prepare(`SELECT last_command_status FROM employee_scan_states WHERE employee_id = 'EMP0001'`).get() as { last_command_status: string };
    const attAfter = store.db.prepare(`SELECT response_snapshot FROM access_attempts WHERE request_id = 'req-t09-inflight'`).get() as { response_snapshot: string };
    assert.equal(cmdAfter.status, 'UNKNOWN');
    assert.equal(cmdAfter.error_code, 'DISPATCH_INTERRUPTED_ON_RESTART');
    assert.equal(stateAfter.last_command_status, 'UNKNOWN');
    assert.equal((JSON.parse(attAfter.response_snapshot) as { gate: string }).gate, 'UNKNOWN');

    // Part C: Unexpired PENDING command on restart (EMP0002) -> recover() transitions ALL 3 records to FAILED
    const emp2UseCase = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: store,
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher: { async dispatch() { gateCalls += 1; return { status: 'EXECUTED' }; } },
    });
    const emp2First = await emp2UseCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t09-emp2-ok',
      qrToken: makeToken('jti-t09-emp2-1', clock.now(), 30_000, 'EMP0002'),
    });
    store.db.prepare(`UPDATE gate_commands SET status = 'PENDING', dispatched_at = NULL, resolved_at = NULL WHERE command_id = ?`).run(emp2First.command_id);
    store.db.prepare(`UPDATE employee_scan_states SET last_command_status = 'PENDING' WHERE employee_id = 'EMP0002'`).run();

    const recPending = await recovery.recover();
    assert.equal(recPending.resolvedPending, 1);

    const emp2Cmd = store.db.prepare(`SELECT status, error_code FROM gate_commands WHERE command_id = ?`).get(emp2First.command_id) as { status: string; error_code: string };
    const emp2State = store.db.prepare(`SELECT last_command_status FROM employee_scan_states WHERE employee_id = 'EMP0002'`).get() as { last_command_status: string };
    const emp2Att = store.db.prepare(`SELECT response_snapshot FROM access_attempts WHERE request_id = 'req-t09-emp2-ok'`).get() as { response_snapshot: string };
    assert.equal(emp2Cmd.status, 'FAILED');
    assert.equal(emp2Cmd.error_code, 'COMMAND_ABORTED_ON_RESTART');
    assert.equal(emp2State.last_command_status, 'FAILED');
    assert.equal((JSON.parse(emp2Att.response_snapshot) as { gate: string }).gate, 'FAILED');

    clock.advanceMs(15_000);
    const emp2Next = await emp2UseCase.execute({
      stationId: 'BD-OUT-01',
      requestId: 'req-t09-emp2-next',
      qrToken: makeToken('jti-t09-emp2-2', clock.now(), 30_000, 'EMP0002'),
    });
    assert.equal(emp2Next.attendance, 'RECORDED');
  });

  it('Post-commit DB failures (claim/resolve), queue-delayed TTL expiry, and read-queue isolation on rollback', async () => {
    // 1. DB error during claim -> returns 200 RECORDED with event_id, gate=PENDING, 0 gate calls
    const failClaimUseCase = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: {
        save: store.save.bind(store),
        findById: store.findById.bind(store),
        async claimForDispatch() {
          throw new Error('DB error on claim');
        },
        resolve: store.resolve.bind(store),
        findUnresolved: store.findUnresolved.bind(store),
      },
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher: { async dispatch() { gateCalls += 1; return { status: 'EXECUTED' }; } },
    });
    const claimErrRes = await failClaimUseCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-postcommit-claim-err',
      qrToken: makeToken('jti-pc-claim', clock.now(), 30_000, 'EMP0001'),
    });
    assert.equal(claimErrRes.httpStatus, 200);
    assert.equal(claimErrRes.attendance, 'RECORDED');
    assert.ok(claimErrRes.event_id);
    assert.equal(claimErrRes.gate, 'PENDING');
    assert.equal(gateCalls, 0);
    const claimRetry = await retryQuery.execute('BD-IN-01', 'req-postcommit-claim-err');
    assert.equal(claimRetry?.event_id, claimErrRes.event_id);
    assert.equal(claimRetry?.gate, 'PENDING');

    // 2. DB error during resolve -> returns 200 RECORDED with event_id, gateCalls=1, DB stays DISPATCHING
    const failResolveUseCase = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: {
        save: store.save.bind(store),
        findById: store.findById.bind(store),
        claimForDispatch: store.claimForDispatch.bind(store),
        async resolve() {
          throw new Error('DB error on resolve');
        },
        findUnresolved: store.findUnresolved.bind(store),
      },
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher: { async dispatch() { gateCalls += 1; return { status: 'EXECUTED' }; } },
    });
    const resolveErrRes = await failResolveUseCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-postcommit-resolve-err',
      qrToken: makeToken('jti-pc-resolve', clock.now(), 30_000, 'EMP0002'),
    });
    assert.equal(resolveErrRes.httpStatus, 200);
    assert.equal(resolveErrRes.attendance, 'RECORDED');
    assert.ok(resolveErrRes.event_id);
    assert.equal(resolveErrRes.gate, 'DISPATCHING');
    assert.equal(gateCalls, 1);
    const resolveRetry = await retryQuery.execute('BD-IN-01', 'req-postcommit-resolve-err');
    assert.equal(resolveRetry?.gate, resolveErrRes.gate);

    // 2b. Live reconciliation without restart after transient DB recovery
    const liveRecovery = new RecoverGateCommandsUseCase({
      clock,
      txManager: store,
      gateCommandRepo: store,
      attemptRepo: store,
      scanStateRepo: store,
    });
    // Before TTL/grace expires -> live recovery must NOT touch active PENDING/DISPATCHING
    const tooEarly = await liveRecovery.recover('live');
    assert.equal(tooEarly.resolvedPending, 0);
    assert.equal(tooEarly.resolvedDispatching, 0);

    // Advance past 2s TTL & live grace -> live recovery reconciles both without re-dispatching
    clock.advanceMs(2_500);
    const liveReconciled = await liveRecovery.recover('live');
    assert.equal(liveReconciled.resolvedPending, 1);
    assert.equal(liveReconciled.resolvedDispatching, 1);
    assert.equal(gateCalls, 1);

    // EMP0001 (whose PENDING command was reconciled to FAILED) can scan again without restart
    clock.advanceMs(10_000);
    const emp1Next = await useCase.execute({
      stationId: 'BD-OUT-01',
      requestId: 'req-emp1-after-live-rec',
      qrToken: makeToken('jti-emp1-after-live', clock.now(), 30_000, 'EMP0001'),
    });
    assert.equal(emp1Next.attendance, 'RECORDED');
    assert.equal(gateCalls, 2);

    // 3. Real queue-hold TTL expiry: hold store.txQueue while claim is queued behind it, advance clock past 2s TTL
    let enteredQueueBlocker!: () => void;
    const queueBlockerEntered = new Promise<void>((r) => {
      enteredQueueBlocker = r;
    });
    let releaseQueueBlocker!: () => void;
    const queueBlockerHold = new Promise<void>((r) => {
      releaseQueueBlocker = r;
    });

    let blockerStarted = false;
    let blockerPromise: Promise<void> | null = null;
    const queueHoldingStore = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: store,
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: {
        async save(tx, cmd) {
          await store.save(tx, cmd);
          if (!blockerStarted) {
            blockerStarted = true;
            // Queue a real transaction on store.txQueue right before claim is enqueued
            blockerPromise = store.runInTransaction(async () => {
              enteredQueueBlocker();
              await queueBlockerHold;
            });
          }
        },
        findById: store.findById.bind(store),
        claimForDispatch: store.claimForDispatch.bind(store),
        resolve: store.resolve.bind(store),
        findUnresolved: store.findUnresolved.bind(store),
      },
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher: { async dispatch() { gateCalls += 1; return { status: 'EXECUTED' }; } },
    });

    const ttlQueuedScan = queueHoldingStore.execute({
      stationId: 'LA-IN-01',
      requestId: 'req-ttl-delayed',
      qrToken: makeToken('jti-ttl-delayed', clock.now(), 30_000, 'EMP0003', 'LA'),
    });
    await queueBlockerEntered;
    clock.advanceMs(2_500);
    releaseQueueBlocker();
    await blockerPromise!;

    const ttlRes = await ttlQueuedScan;
    assert.equal(ttlRes.attendance, 'RECORDED');
    assert.equal(ttlRes.gate, 'FAILED');
    assert.equal(gateCalls, 2);

    // 4. Read-queue isolation: concurrent queryHistory() must NOT see uncommitted/rolled-back event
    let enteredWriteTx!: () => void;
    const writeEntered = new Promise<void>((r) => {
      enteredWriteTx = r;
    });
    let releaseWriteRollback!: () => void;
    const writeHold = new Promise<void>((r) => {
      releaseWriteRollback = r;
    });

    const uncommittedTx = store
      .runInTransaction(async (tx) => {
        await store.save(tx, {
          attemptId: 'att-uncommitted',
          stationId: 'LA-IN-01',
          requestId: 'req-uncommitted',
          payloadHash: 'hash',
          factoryId: 'LA',
          direction: 'IN',
          employeeId: 'EMP0003',
          qrIssuer: 'tmc-central',
          qrJti: 'jti-uncommitted',
          decision: 'RECORDED',
          reasonCode: 'OK',
          occurredAt: clock.now().toISOString(),
          responseSnapshot: claimErrRes,
        });
        await store.save(tx, {
          eventId: 'evt-uncommitted',
          attemptId: 'att-uncommitted',
          employeeId: 'EMP0003',
          factoryId: 'LA',
          stationId: 'LA-IN-01',
          direction: 'IN',
          occurredAt: clock.now().toISOString(),
          vnPeriod: '2026-11',
          source: 'SCAN_ACCEPTED',
          localSeq: 999,
          mode: 'ONLINE',
          policyVersion: 'policy-v1',
          syncStatus: 'PENDING',
          exceptionFlags: [],
        });
        enteredWriteTx();
        await writeHold;
        throw new Error('Force rollback');
      })
      .catch(() => undefined);

    await writeEntered;
    const concurrentReadPromise = queryService.getMyAttendance(
      { actorId: 'u3', employeeId: 'EMP0003', role: 'EMPLOYEE', allowedFactories: ['LA'] },
      {}
    );
    releaseWriteRollback();
    await uncommittedTx;
    const readResult = await concurrentReadPromise;
    assert.equal(readResult.items.length, 1);
    assert.ok(readResult.items.every((item) => item.event_id !== 'evt-uncommitted'));
  });

  it('T20: untrusted clock or registry DB failure returns 503 without creating events or calling gate', async () => {
    clock.setTrusted(false);
    const clockErr = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t20-clk',
      qrToken: makeToken('jti-t20-clk', clock.now()),
    });
    assert.equal(clockErr.httpStatus, 503);
    assert.equal(clockErr.reason_code, 'CLOCK_UNTRUSTED');
    assert.equal(gateCalls, 0);

    clock.setTrusted(true);
    const brokenRegistryUseCase = new ScanAttendanceUseCase({
      clock,
      txManager: store,
      qrVerifier: new TestQrVerifier(),
      qrRedemption: store,
      stationRepo: {
        async findById() {
          throw new Error('DB read error');
        },
      },
      employeeRepo: store,
      attemptRepo: store,
      attendanceRepo: store,
      scanStateRepo: store,
      gateCommandRepo: store,
      outboxWriter: store,
      auditWriter: store,
      gateDispatcher: { async dispatch() { gateCalls += 1; return { status: 'EXECUTED' }; } },
    });
    const dbErr = await brokenRegistryUseCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t20-db',
      qrToken: makeToken('jti-t20-db', clock.now()),
    });
    assert.equal(dbErr.httpStatus, 503);
    assert.equal(dbErr.reason_code, 'DB_UNAVAILABLE');
    assert.equal(gateCalls, 0);
  });

  it('T22 & RBAC: exact VN month boundary, strict query validation, and allowlist RBAC on both entry points', async () => {
    clock.setNow('2026-11-30T16:59:59.999Z');
    const novScan = await useCase.execute({
      stationId: 'BD-OUT-01',
      requestId: 'req-t22-nov',
      qrToken: makeToken('jti-t22-nov', clock.now()),
    });
    assert.equal(novScan.vn_period, '2026-11');

    clock.setNow('2026-11-30T17:00:00.000Z');
    const decScan = await useCase.execute({
      stationId: 'BD-IN-01',
      requestId: 'req-t22-dec',
      qrToken: makeToken('jti-t22-dec', clock.now()),
    });
    assert.equal(decScan.vn_period, '2026-12');

    const empNov = await queryService.getMyAttendance(
      { actorId: 'u1', employeeId: 'EMP0001', role: 'EMPLOYEE', allowedFactories: ['BD'] },
      { period: '2026-11' }
    );
    assert.equal(empNov.items.length, 1);

    // Reject timestamps without explicit offset, from > to, or invalid page/limit
    await assert.rejects(
      () =>
        queryService.getMyAttendance(
          { actorId: 'u1', employeeId: 'EMP0001', role: 'EMPLOYEE', allowedFactories: ['BD'] },
          { from: '2026-11-30T00:00:00' }
        ),
      InvalidQueryError
    );
    await assert.rejects(
      () =>
        queryService.getMyAttendance(
          { actorId: 'u1', employeeId: 'EMP0001', role: 'EMPLOYEE', allowedFactories: ['BD'] },
          { from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' }
        ),
      InvalidQueryError
    );
    await assert.rejects(
      () =>
        queryService.getMyAttendance(
          { actorId: 'u1', employeeId: 'EMP0001', role: 'EMPLOYEE', allowedFactories: ['BD'] },
          { page: Number.NaN }
        ),
      InvalidQueryError
    );

    // Block unauthorized factory, SYSTEM_ADMIN, SECURITY_GUARD, EXECUTIVE, unknown role, empty SUPERVISOR dept
    await assert.rejects(
      () =>
        queryService.getMyAttendance(
          { actorId: 'u1', employeeId: 'EMP0001', role: 'EMPLOYEE', allowedFactories: ['BD'] },
          { factoryId: 'LA' }
        ),
      ForbiddenScopeError
    );
    const forbiddenRoles: ActorRole[] = ['SYSTEM_ADMIN', 'SECURITY_GUARD', 'EXECUTIVE', 'UNKNOWN_ROLE' as ActorRole];
    for (const role of forbiddenRoles) {
      await assert.rejects(
        () =>
          queryService.getMyAttendance(
            { actorId: 'u2', employeeId: 'EMP0001', role, allowedFactories: ['BD'] },
            {}
          ),
        ForbiddenScopeError
      );
      await assert.rejects(
        () =>
          queryService.queryByScope(
            { actorId: 'u2', employeeId: 'EMP0001', role, allowedFactories: ['BD'] },
            {}
          ),
        ForbiddenScopeError
      );
    }
    await assert.rejects(
      () =>
        queryService.queryByScope(
          { actorId: 'sup', employeeId: 'EMP0002', role: 'SUPERVISOR', allowedFactories: ['BD'], allowedDepartments: [] },
          {}
        ),
      ForbiddenScopeError
    );
  });
});
