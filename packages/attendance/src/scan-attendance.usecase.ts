import { createHash, randomUUID } from 'node:crypto';
import type {
  AccessAttemptRepositoryPort,
  AttendanceEventRepositoryPort,
  AuditWriterPort,
  ClockPort,
  EmployeeRefRepositoryPort,
  EmployeeScanStateRepositoryPort,
  GateCommandRepositoryPort,
  GateDispatcherPort,
  GateStationRepositoryPort,
  GateStatusQueryPort,
  OutboxWriterPort,
  QrRedemptionPort,
  QrVerifierPort,
  TransactionManagerPort,
  TxContext,
} from './ports.ts';
import type {
  GateCommand,
  GateStation,
  GateStatus,
  ReasonCode,
  ScanRequestInput,
  ScanResult,
} from './types.ts';
import { toVnPeriod } from './vn-time.ts';

const DUPLICATE_WINDOW_MS = 10_000;
const GATE_COMMAND_TTL_MS = 2_000;
const GATE_DISPATCH_BUDGET_MS = 1_000;
const UNRESOLVED_GATE_STATUSES: ReadonlySet<GateStatus> = new Set([
  'PENDING',
  'DISPATCHING',
  'UNKNOWN',
]);

export function hashScanPayload(qrToken: string): string {
  return createHash('sha256').update(qrToken).digest('hex');
}

export interface ScanAttendanceDeps {
  clock: ClockPort;
  txManager: TransactionManagerPort;
  qrVerifier: QrVerifierPort;
  qrRedemption: QrRedemptionPort;
  stationRepo: GateStationRepositoryPort;
  employeeRepo: EmployeeRefRepositoryPort;
  attemptRepo: AccessAttemptRepositoryPort;
  attendanceRepo: AttendanceEventRepositoryPort;
  scanStateRepo: EmployeeScanStateRepositoryPort;
  gateCommandRepo: GateCommandRepositoryPort;
  outboxWriter: OutboxWriterPort;
  auditWriter: AuditWriterPort;
  gateDispatcher: GateDispatcherPort;
}

export class ScanAttendanceUseCase {
  private readonly deps: ScanAttendanceDeps;

  constructor(deps: ScanAttendanceDeps) {
    this.deps = deps;
  }

  async execute(input: ScanRequestInput): Promise<ScanResult> {
    const now = this.deps.clock.now();
    const nowIso = now.toISOString();

    if (!this.deps.clock.isTrusted()) {
      return {
        httpStatus: 503,
        request_id: input.requestId,
        attempt_id: null,
        event_id: null,
        command_id: null,
        attendance: 'REJECTED',
        gate: 'NOT_APPLICABLE',
        sync: 'NOT_APPLICABLE',
        direction: null,
        factory_id: null,
        station_id: input.stationId,
        employee_id: null,
        occurred_at: nowIso,
        vn_period: null,
        reason_code: 'CLOCK_UNTRUSTED',
        is_retry_replay: false,
      };
    }

    let station: GateStation | null;
    try {
      station = await this.deps.stationRepo.findById(input.stationId);
    } catch {
      return {
        httpStatus: 503,
        request_id: input.requestId,
        attempt_id: null,
        event_id: null,
        command_id: null,
        attendance: 'REJECTED',
        gate: 'NOT_APPLICABLE',
        sync: 'NOT_APPLICABLE',
        direction: null,
        factory_id: null,
        station_id: input.stationId,
        employee_id: null,
        occurred_at: nowIso,
        vn_period: null,
        reason_code: 'DB_UNAVAILABLE',
        is_retry_replay: false,
      };
    }

    if (!station) {
      return {
        httpStatus: 200,
        request_id: input.requestId,
        attempt_id: null,
        event_id: null,
        command_id: null,
        attendance: 'REJECTED',
        gate: 'NOT_APPLICABLE',
        sync: 'NOT_APPLICABLE',
        direction: null,
        factory_id: null,
        station_id: input.stationId,
        employee_id: null,
        occurred_at: nowIso,
        vn_period: null,
        reason_code: 'STATION_NOT_FOUND',
        is_retry_replay: false,
      };
    }

    if (station.status !== 'ACTIVE') {
      return {
        httpStatus: 200,
        request_id: input.requestId,
        attempt_id: null,
        event_id: null,
        command_id: null,
        attendance: 'REJECTED',
        gate: 'NOT_APPLICABLE',
        sync: 'NOT_APPLICABLE',
        direction: station.direction,
        factory_id: station.factoryId,
        station_id: station.stationId,
        employee_id: null,
        occurred_at: nowIso,
        vn_period: null,
        reason_code: 'STATION_DISABLED',
        is_retry_replay: false,
      };
    }

    const payloadHash = hashScanPayload(input.qrToken);
    const vnPeriod = toVnPeriod(now);
    const mode = input.mode ?? 'ONLINE';
    const policyVersion = input.policyVersion ?? 'policy-v1';

    let txResult: { result: ScanResult; commandToDispatch: GateCommand | null };

    try {
      txResult = await this.deps.txManager.runInTransaction(async (tx) => {
        // 1. Technical retry check (must happen BEFORE QR expiry / replay checks)
        const existingAttempt =
          await this.deps.attemptRepo.findByStationAndRequestId(
            tx,
            station.stationId,
            input.requestId
          );
        if (existingAttempt) {
          if (existingAttempt.payloadHash !== payloadHash) {
            return {
              commandToDispatch: null,
              result: {
                httpStatus: 409 as const,
                request_id: input.requestId,
                attempt_id: existingAttempt.attemptId,
                event_id: null,
                command_id: null,
                attendance: 'REJECTED',
                gate: 'NOT_APPLICABLE',
                sync: 'NOT_APPLICABLE',
                direction: station.direction,
                factory_id: station.factoryId,
                station_id: station.stationId,
                employee_id: null,
                occurred_at: nowIso,
                vn_period: null,
                reason_code: 'REQUEST_CONFLICT' as ReasonCode,
                is_retry_replay: false,
              },
            };
          }
          return {
            commandToDispatch: null,
            result: {
              ...existingAttempt.responseSnapshot,
              is_retry_replay: true,
            },
          };
        }

        const attemptId = `att-${randomUUID()}`;

        // 2. Verify dynamic QR signature, expiry, and factory audience
        const qrOutcome = this.deps.qrVerifier.verify(
          input.qrToken,
          station.factoryId,
          now
        );
        if (!qrOutcome.valid) {
          const rejectedResult: ScanResult = {
            httpStatus: 200,
            request_id: input.requestId,
            attempt_id: attemptId,
            event_id: null,
            command_id: null,
            attendance: 'REJECTED',
            gate: 'NOT_APPLICABLE',
            sync: 'NOT_APPLICABLE',
            direction: station.direction,
            factory_id: station.factoryId,
            station_id: station.stationId,
            employee_id: qrOutcome.employeeId ?? null,
            occurred_at: nowIso,
            vn_period: vnPeriod,
            reason_code: qrOutcome.reasonCode,
            is_retry_replay: false,
          };
          await this.deps.attemptRepo.save(tx, {
            attemptId,
            stationId: station.stationId,
            requestId: input.requestId,
            payloadHash,
            factoryId: station.factoryId,
            direction: station.direction,
            employeeId: qrOutcome.employeeId ?? null,
            qrIssuer: qrOutcome.issuer ?? null,
            qrJti: qrOutcome.jti ?? null,
            decision: 'REJECTED',
            reasonCode: qrOutcome.reasonCode,
            occurredAt: nowIso,
            responseSnapshot: rejectedResult,
          });
          await this.deps.auditWriter.record(tx, {
            auditId: `aud-${randomUUID()}`,
            actorId: qrOutcome.employeeId ?? 'UNKNOWN',
            deviceId: station.stationId,
            action: 'SCAN_ATTEMPT',
            targetType: 'GATE_STATION',
            targetId: station.stationId,
            result: 'REJECTED',
            reasonCode: qrOutcome.reasonCode,
            correlationId: input.requestId,
            occurredAt: nowIso,
          });
          return { commandToDispatch: null, result: rejectedResult };
        }

        // 3. Check employee reference status
        const employee = await this.deps.employeeRepo.findById(
          tx,
          qrOutcome.employeeId
        );
        if (!employee || employee.employmentStatus !== 'ACTIVE') {
          const rejectedResult: ScanResult = {
            httpStatus: 200,
            request_id: input.requestId,
            attempt_id: attemptId,
            event_id: null,
            command_id: null,
            attendance: 'REJECTED',
            gate: 'NOT_APPLICABLE',
            sync: 'NOT_APPLICABLE',
            direction: station.direction,
            factory_id: station.factoryId,
            station_id: station.stationId,
            employee_id: qrOutcome.employeeId,
            occurred_at: nowIso,
            vn_period: vnPeriod,
            reason_code: 'EMPLOYEE_INACTIVE',
            is_retry_replay: false,
          };
          await this.deps.attemptRepo.save(tx, {
            attemptId,
            stationId: station.stationId,
            requestId: input.requestId,
            payloadHash,
            factoryId: station.factoryId,
            direction: station.direction,
            employeeId: qrOutcome.employeeId,
            qrIssuer: qrOutcome.issuer,
            qrJti: qrOutcome.jti,
            decision: 'REJECTED',
            reasonCode: 'EMPLOYEE_INACTIVE',
            occurredAt: nowIso,
            responseSnapshot: rejectedResult,
          });
          await this.deps.auditWriter.record(tx, {
            auditId: `aud-${randomUUID()}`,
            actorId: qrOutcome.employeeId,
            deviceId: station.stationId,
            action: 'SCAN_ATTEMPT',
            targetType: 'EMPLOYEE',
            targetId: qrOutcome.employeeId,
            result: 'REJECTED',
            reasonCode: 'EMPLOYEE_INACTIVE',
            correlationId: input.requestId,
            occurredAt: nowIso,
          });
          return { commandToDispatch: null, result: rejectedResult };
        }

        // 4. Lock per-employee state in this factory
        const scanState = await this.deps.scanStateRepo.lockAndGet(
          tx,
          qrOutcome.employeeId,
          station.factoryId
        );

        // 5. Block if any previous gate command is still unresolved (PENDING / DISPATCHING / UNKNOWN)
        if (
          scanState?.lastCommandStatus &&
          UNRESOLVED_GATE_STATUSES.has(scanState.lastCommandStatus)
        ) {
          const redeem = await this.deps.qrRedemption.tryRedeem(tx, {
            issuer: qrOutcome.issuer,
            jti: qrOutcome.jti,
            employeeId: qrOutcome.employeeId,
            factoryId: station.factoryId,
            attemptId,
            outcome: 'SUPPORT_REQUIRED',
            redeemedAt: nowIso,
          });
          if (!redeem.ok) {
            return this.recordReplayDetected(
              tx,
              attemptId,
              station,
              input.requestId,
              payloadHash,
              qrOutcome,
              nowIso,
              vnPeriod
            );
          }

          const supportResult: ScanResult = {
            httpStatus: 200,
            request_id: input.requestId,
            attempt_id: attemptId,
            event_id: scanState.lastEventId,
            command_id: scanState.lastCommandId,
            attendance: 'SUPPORT_REQUIRED',
            gate: scanState.lastCommandStatus,
            sync: 'NOT_APPLICABLE',
            direction: station.direction,
            factory_id: station.factoryId,
            station_id: station.stationId,
            employee_id: qrOutcome.employeeId,
            occurred_at: nowIso,
            vn_period: vnPeriod,
            reason_code: 'PREVIOUS_COMMAND_UNKNOWN',
            is_retry_replay: false,
          };
          await this.deps.attemptRepo.save(tx, {
            attemptId,
            stationId: station.stationId,
            requestId: input.requestId,
            payloadHash,
            factoryId: station.factoryId,
            direction: station.direction,
            employeeId: qrOutcome.employeeId,
            qrIssuer: qrOutcome.issuer,
            qrJti: qrOutcome.jti,
            decision: 'SUPPORT_REQUIRED',
            reasonCode: 'PREVIOUS_COMMAND_UNKNOWN',
            occurredAt: nowIso,
            responseSnapshot: supportResult,
          });
          await this.deps.auditWriter.record(tx, {
            auditId: `aud-${randomUUID()}`,
            actorId: qrOutcome.employeeId,
            deviceId: station.stationId,
            action: 'SCAN_ATTEMPT',
            targetType: 'GATE_STATION',
            targetId: station.stationId,
            result: 'SUPPORT_REQUIRED',
            reasonCode: 'PREVIOUS_COMMAND_UNKNOWN',
            correlationId: input.requestId,
            occurredAt: nowIso,
          });
          return { commandToDispatch: null, result: supportResult };
        }

        // 6. Check 10s same-direction duplicate (BR-04)
        const isSameDirectionWithin10s =
          scanState !== null &&
          scanState.lastDirection === station.direction &&
          scanState.lastOccurredAt !== null &&
          now.getTime() - Date.parse(scanState.lastOccurredAt) < DUPLICATE_WINDOW_MS;

        if (isSameDirectionWithin10s) {
          const redeem = await this.deps.qrRedemption.tryRedeem(tx, {
            issuer: qrOutcome.issuer,
            jti: qrOutcome.jti,
            employeeId: qrOutcome.employeeId,
            factoryId: station.factoryId,
            attemptId,
            outcome: 'DUPLICATE_IGNORED',
            redeemedAt: nowIso,
          });
          if (!redeem.ok) {
            return this.recordReplayDetected(
              tx,
              attemptId,
              station,
              input.requestId,
              payloadHash,
              qrOutcome,
              nowIso,
              vnPeriod
            );
          }

          const dupResult: ScanResult = {
            httpStatus: 200,
            request_id: input.requestId,
            attempt_id: attemptId,
            event_id: scanState.lastEventId,
            command_id: scanState.lastCommandId,
            attendance: 'DUPLICATE_IGNORED',
            gate: 'NOT_APPLICABLE',
            sync: 'NOT_APPLICABLE',
            direction: station.direction,
            factory_id: station.factoryId,
            station_id: station.stationId,
            employee_id: qrOutcome.employeeId,
            occurred_at: nowIso,
            vn_period: vnPeriod,
            reason_code: 'DUPLICATE_WITHIN_10S',
            is_retry_replay: false,
          };
          await this.deps.attemptRepo.save(tx, {
            attemptId,
            stationId: station.stationId,
            requestId: input.requestId,
            payloadHash,
            factoryId: station.factoryId,
            direction: station.direction,
            employeeId: qrOutcome.employeeId,
            qrIssuer: qrOutcome.issuer,
            qrJti: qrOutcome.jti,
            decision: 'DUPLICATE_IGNORED',
            reasonCode: 'DUPLICATE_WITHIN_10S',
            occurredAt: nowIso,
            responseSnapshot: dupResult,
          });
          await this.deps.auditWriter.record(tx, {
            auditId: `aud-${randomUUID()}`,
            actorId: qrOutcome.employeeId,
            deviceId: station.stationId,
            action: 'SCAN_ATTEMPT',
            targetType: 'ATTENDANCE_EVENT',
            targetId: scanState.lastEventId ?? attemptId,
            result: 'DUPLICATE_IGNORED',
            reasonCode: 'DUPLICATE_WITHIN_10S',
            correlationId: input.requestId,
            occurredAt: nowIso,
          });
          return { commandToDispatch: null, result: dupResult };
        }

        // 7. Redeem single-use token & commit attendance + gate command + outbox + audit
        const redeem = await this.deps.qrRedemption.tryRedeem(tx, {
          issuer: qrOutcome.issuer,
          jti: qrOutcome.jti,
          employeeId: qrOutcome.employeeId,
          factoryId: station.factoryId,
          attemptId,
          outcome: 'RECORDED',
          redeemedAt: nowIso,
        });
        if (!redeem.ok) {
          return this.recordReplayDetected(
            tx,
            attemptId,
            station,
            input.requestId,
            payloadHash,
            qrOutcome,
            nowIso,
            vnPeriod
          );
        }

        const eventId = `evt-${randomUUID()}`;
        const commandId = `cmd-${randomUUID()}`;
        const localSeq = await this.deps.attendanceRepo.nextLocalSeq(
          tx,
          station.factoryId
        );

        const recordedResult: ScanResult = {
          httpStatus: 200,
          request_id: input.requestId,
          attempt_id: attemptId,
          event_id: eventId,
          command_id: commandId,
          attendance: 'RECORDED',
          gate: 'PENDING',
          sync: 'PENDING',
          direction: station.direction,
          factory_id: station.factoryId,
          station_id: station.stationId,
          employee_id: qrOutcome.employeeId,
          occurred_at: nowIso,
          vn_period: vnPeriod,
          reason_code: 'OK',
          is_retry_replay: false,
        };

        await this.deps.attemptRepo.save(tx, {
          attemptId,
          stationId: station.stationId,
          requestId: input.requestId,
          payloadHash,
          factoryId: station.factoryId,
          direction: station.direction,
          employeeId: qrOutcome.employeeId,
          qrIssuer: qrOutcome.issuer,
          qrJti: qrOutcome.jti,
          decision: 'RECORDED',
          reasonCode: 'OK',
          occurredAt: nowIso,
          responseSnapshot: recordedResult,
        });

        await this.deps.attendanceRepo.save(tx, {
          eventId,
          attemptId,
          employeeId: qrOutcome.employeeId,
          factoryId: station.factoryId,
          stationId: station.stationId,
          direction: station.direction,
          occurredAt: nowIso,
          vnPeriod,
          source: 'SCAN_ACCEPTED',
          localSeq,
          mode,
          policyVersion,
          syncStatus: 'PENDING',
          exceptionFlags: [],
        });

        await this.deps.scanStateRepo.upsert(tx, {
          employeeId: qrOutcome.employeeId,
          factoryId: station.factoryId,
          lastDirection: station.direction,
          lastOccurredAt: nowIso,
          lastEventId: eventId,
          lastCommandId: commandId,
          lastCommandStatus: 'PENDING',
        });

        const gateCommand: GateCommand = {
          commandId,
          attemptId,
          eventId,
          stationId: station.stationId,
          controllerId: station.controllerId,
          direction: station.direction,
          status: 'PENDING',
          expiresAt: new Date(now.getTime() + GATE_COMMAND_TTL_MS).toISOString(),
          dispatchedAt: null,
          resolvedAt: null,
          errorCode: null,
        };
        await this.deps.gateCommandRepo.save(tx, gateCommand);

        const outboxPayload = {
          event_id: eventId,
          employee_id: qrOutcome.employeeId,
          factory_id: station.factoryId,
          station_id: station.stationId,
          direction: station.direction,
          occurred_at: nowIso,
          vn_period: vnPeriod,
          source: 'SCAN_ACCEPTED',
          local_seq: localSeq,
          mode,
          policy_version: policyVersion,
        };
        await this.deps.outboxWriter.enqueue(tx, {
          messageId: `msg-${eventId}`,
          agentId: station.agentId,
          epoch: 1,
          schemaVersion: '1.0',
          aggregateType: 'ATTENDANCE_EVENT',
          aggregateId: eventId,
          payloadHash: createHash('sha256')
            .update(JSON.stringify(outboxPayload))
            .digest('hex'),
          payload: outboxPayload,
          createdAt: nowIso,
        });

        await this.deps.auditWriter.record(tx, {
          auditId: `aud-${randomUUID()}`,
          actorId: qrOutcome.employeeId,
          deviceId: station.stationId,
          action: 'ATTENDANCE_RECORDED',
          targetType: 'ATTENDANCE_EVENT',
          targetId: eventId,
          result: 'RECORDED',
          reasonCode: 'OK',
          correlationId: input.requestId,
          occurredAt: nowIso,
        });

        return { commandToDispatch: gateCommand, result: recordedResult };
      });
    } catch {
      return {
        httpStatus: 503,
        request_id: input.requestId,
        attempt_id: null,
        event_id: null,
        command_id: null,
        attendance: 'REJECTED',
        gate: 'NOT_APPLICABLE',
        sync: 'NOT_APPLICABLE',
        direction: station.direction,
        factory_id: station.factoryId,
        station_id: station.stationId,
        employee_id: null,
        occurred_at: nowIso,
        vn_period: null,
        reason_code: 'DB_UNAVAILABLE',
        is_retry_replay: false,
      };
    }

    // 8. Post-commit gate dispatch (never inside DB transaction)
    if (txResult.commandToDispatch) {
      const cmd = txResult.commandToDispatch;

      let claimOutcome: { claimed: boolean; status: GateStatus };
      try {
        claimOutcome = await this.deps.txManager.runInTransaction(async (tx) => {
          const claimAttemptNow = this.deps.clock.now().toISOString();
          const ok = await this.deps.gateCommandRepo.claimForDispatch(
            tx,
            cmd.commandId,
            claimAttemptNow,
            claimAttemptNow
          );
          if (ok && txResult.result.employee_id && txResult.result.factory_id) {
            await this.deps.scanStateRepo.updateCommandStatus(
              tx,
              txResult.result.employee_id,
              txResult.result.factory_id,
              cmd.commandId,
              'DISPATCHING'
            );
            if (txResult.result.attempt_id) {
              await this.deps.attemptRepo.updateGateSnapshot(
                tx,
                txResult.result.attempt_id,
                'DISPATCHING',
                cmd.commandId
              );
            }
            return { claimed: true as const, status: 'DISPATCHING' as GateStatus };
          }

          const current = await this.deps.gateCommandRepo.findById(tx, cmd.commandId);
          if (current && current.status === 'PENDING') {
            const expiredResolved = await this.deps.gateCommandRepo.resolve(
              tx,
              cmd.commandId,
              ['PENDING'],
              'FAILED',
              claimAttemptNow,
              'COMMAND_EXPIRED_BEFORE_DISPATCH'
            );
            if (expiredResolved && txResult.result.employee_id && txResult.result.factory_id) {
              await this.deps.scanStateRepo.updateCommandStatus(
                tx,
                txResult.result.employee_id,
                txResult.result.factory_id,
                cmd.commandId,
                'FAILED'
              );
              await this.deps.attemptRepo.updateGateSnapshot(
                tx,
                cmd.attemptId,
                'FAILED',
                cmd.commandId
              );
            }
            return { claimed: false as const, status: 'FAILED' as GateStatus };
          }

          return {
            claimed: false as const,
            status: (current?.status ?? txResult.result.gate) as GateStatus,
          };
        });
      } catch {
        // Post-commit DB error during claim: attendance is already committed, do not dispatch gate
        return { ...txResult.result, gate: 'PENDING' };
      }

      if (!claimOutcome.claimed) {
        return { ...txResult.result, gate: claimOutcome.status };
      }

      // Recalculate remaining TTL right before calling external dispatcher
      const nowBeforeSend = this.deps.clock.now();
      const remainingMs = Date.parse(cmd.expiresAt) - nowBeforeSend.getTime();
      if (remainingMs <= 0) {
        try {
          const persistedGate = await this.resolveCommandAtomically(
            cmd,
            txResult.result.employee_id!,
            txResult.result.factory_id!,
            ['DISPATCHING'],
            'FAILED',
            'COMMAND_EXPIRED_BEFORE_DISPATCH',
            nowBeforeSend.toISOString()
          );
          return { ...txResult.result, gate: persistedGate };
        } catch {
          return { ...txResult.result, gate: 'DISPATCHING' };
        }
      }

      const deadlineMs = Math.min(GATE_DISPATCH_BUDGET_MS, remainingMs);
      let gateStatus: 'EXECUTED' | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'UNKNOWN' =
        'UNKNOWN';
      let errorCode: string | null = null;

      try {
        const dispatchOutcome = await this.deps.gateDispatcher.dispatch(cmd, {
          deadlineMs,
        });
        gateStatus = dispatchOutcome.status;
        errorCode = dispatchOutcome.errorCode ?? null;
      } catch {
        gateStatus = 'UNKNOWN';
        errorCode = 'GATE_DISPATCH_ERROR';
      }

      try {
        const persistedGate = await this.resolveCommandAtomically(
          cmd,
          txResult.result.employee_id!,
          txResult.result.factory_id!,
          ['DISPATCHING'],
          gateStatus,
          errorCode,
          this.deps.clock.now().toISOString()
        );
        return {
          ...txResult.result,
          gate: persistedGate,
        };
      } catch {
        // Post-commit DB error during resolve: preserve RECORDED event_id; DB snapshot remains DISPATCHING
        return {
          ...txResult.result,
          gate: 'DISPATCHING',
        };
      }
    }

    return txResult.result;
  }

  private async resolveCommandAtomically(
    cmd: GateCommand,
    employeeId: string,
    factoryId: string,
    expectedSourceStatuses: ReadonlyArray<'PENDING' | 'DISPATCHING'>,
    gateStatus: Exclude<GateStatus, 'PENDING' | 'DISPATCHING' | 'NOT_APPLICABLE'>,
    errorCode: string | null,
    resolvedAt: string
  ): Promise<GateStatus> {
    return this.deps.txManager.runInTransaction(async (tx) => {
      const transitioned = await this.deps.gateCommandRepo.resolve(
        tx,
        cmd.commandId,
        expectedSourceStatuses,
        gateStatus,
        resolvedAt,
        errorCode
      );
      if (!transitioned) {
        const current = await this.deps.gateCommandRepo.findById(tx, cmd.commandId);
        return current?.status ?? gateStatus;
      }
      await this.deps.scanStateRepo.updateCommandStatus(
        tx,
        employeeId,
        factoryId,
        cmd.commandId,
        gateStatus
      );
      await this.deps.attemptRepo.updateGateSnapshot(
        tx,
        cmd.attemptId,
        gateStatus,
        cmd.commandId
      );
      return gateStatus;
    });
  }

  private async recordReplayDetected(
    tx: TxContext,
    attemptId: string,
    station: { stationId: string; factoryId: string; direction: 'IN' | 'OUT' },
    requestId: string,
    payloadHash: string,
    qrOutcome: { issuer: string; jti: string; employeeId: string },
    nowIso: string,
    vnPeriod: string
  ): Promise<{ commandToDispatch: null; result: ScanResult }> {
    const replayResult: ScanResult = {
      httpStatus: 200,
      request_id: requestId,
      attempt_id: attemptId,
      event_id: null,
      command_id: null,
      attendance: 'REJECTED',
      gate: 'NOT_APPLICABLE',
      sync: 'NOT_APPLICABLE',
      direction: station.direction,
      factory_id: station.factoryId,
      station_id: station.stationId,
      employee_id: qrOutcome.employeeId,
      occurred_at: nowIso,
      vn_period: vnPeriod,
      reason_code: 'REPLAY_DETECTED',
      is_retry_replay: false,
    };
    await this.deps.attemptRepo.save(tx, {
      attemptId,
      stationId: station.stationId,
      requestId,
      payloadHash,
      factoryId: station.factoryId,
      direction: station.direction,
      employeeId: qrOutcome.employeeId,
      qrIssuer: qrOutcome.issuer,
      qrJti: qrOutcome.jti,
      decision: 'REJECTED',
      reasonCode: 'REPLAY_DETECTED',
      occurredAt: nowIso,
      responseSnapshot: replayResult,
    });
    await this.deps.auditWriter.record(tx, {
      auditId: `aud-${randomUUID()}`,
      actorId: qrOutcome.employeeId,
      deviceId: station.stationId,
      action: 'SCAN_ATTEMPT',
      targetType: 'QR_TOKEN',
      targetId: qrOutcome.jti,
      result: 'REJECTED',
      reasonCode: 'REPLAY_DETECTED',
      correlationId: requestId,
      occurredAt: nowIso,
    });
    return { commandToDispatch: null, result: replayResult };
  }
}

export class QueryScanRetryUseCase {
  private readonly txManager: TransactionManagerPort;
  private readonly attemptRepo: AccessAttemptRepositoryPort;

  constructor(
    txManager: TransactionManagerPort,
    attemptRepo: AccessAttemptRepositoryPort
  ) {
    this.txManager = txManager;
    this.attemptRepo = attemptRepo;
  }

  async execute(stationId: string, requestId: string): Promise<ScanResult | null> {
    return this.txManager.runInTransaction(async (tx) => {
      const attempt = await this.attemptRepo.findByStationAndRequestId(
        tx,
        stationId,
        requestId
      );
      if (!attempt) {
        return null;
      }
      return {
        ...attempt.responseSnapshot,
        is_retry_replay: true,
      };
    });
  }
}

export class RecoverGateCommandsUseCase {
  private readonly clock: ClockPort;
  private readonly txManager: TransactionManagerPort;
  private readonly gateCommandRepo: GateCommandRepositoryPort;
  private readonly attemptRepo: AccessAttemptRepositoryPort;
  private readonly scanStateRepo: EmployeeScanStateRepositoryPort;
  private readonly statusQuery?: GateStatusQueryPort;

  constructor(deps: {
    clock: ClockPort;
    txManager: TransactionManagerPort;
    gateCommandRepo: GateCommandRepositoryPort;
    attemptRepo: AccessAttemptRepositoryPort;
    scanStateRepo: EmployeeScanStateRepositoryPort;
    statusQuery?: GateStatusQueryPort;
  }) {
    this.clock = deps.clock;
    this.txManager = deps.txManager;
    this.gateCommandRepo = deps.gateCommandRepo;
    this.attemptRepo = deps.attemptRepo;
    this.scanStateRepo = deps.scanStateRepo;
    this.statusQuery = deps.statusQuery;
  }

  async recover(
    mode: 'startup' | 'live' = 'startup',
    options?: { liveDispatchGraceMs?: number }
  ): Promise<{ resolvedPending: number; resolvedDispatching: number }> {
    const now = this.clock.now();
    const nowIso = now.toISOString();
    const liveGraceMs = options?.liveDispatchGraceMs ?? 2_000;
    const unresolved = await this.txManager.runInTransaction(async (tx) =>
      this.gateCommandRepo.findUnresolved(tx)
    );

    let resolvedPending = 0;
    let resolvedDispatching = 0;

    for (const cmd of unresolved) {
      if (cmd.status === 'PENDING') {
        const isExpired = Date.parse(cmd.expiresAt) <= now.getTime();
        if (mode === 'live' && !isExpired) {
          continue;
        }
        const errorCode = isExpired
          ? 'COMMAND_EXPIRED_BEFORE_DISPATCH'
          : 'COMMAND_ABORTED_ON_RESTART';

        const transitioned = await this.txManager.runInTransaction(async (tx) => {
          const ok = await this.gateCommandRepo.resolve(
            tx,
            cmd.commandId,
            ['PENDING'],
            'FAILED',
            nowIso,
            errorCode
          );
          if (!ok) return false;

          const attempt = await this.attemptRepo.findByAttemptId(tx, cmd.attemptId);
          if (attempt?.employeeId) {
            await this.scanStateRepo.updateCommandStatus(
              tx,
              attempt.employeeId,
              attempt.factoryId,
              cmd.commandId,
              'FAILED'
            );
          }
          await this.attemptRepo.updateGateSnapshot(
            tx,
            cmd.attemptId,
            'FAILED',
            cmd.commandId
          );
          return true;
        });

        if (transitioned) {
          resolvedPending += 1;
        }
        continue;
      }

      if (cmd.status === 'DISPATCHING') {
        if (
          mode === 'live' &&
          cmd.dispatchedAt &&
          Date.parse(cmd.dispatchedAt) + liveGraceMs > now.getTime()
        ) {
          continue;
        }

        let finalStatus: 'EXECUTED' | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'UNKNOWN' =
          'UNKNOWN';
        let errorCode: string | null =
          mode === 'live'
            ? 'DISPATCH_RECONCILED_LIVE'
            : 'DISPATCH_INTERRUPTED_ON_RESTART';

        if (this.statusQuery) {
          try {
            const queried = await this.statusQuery.queryStatus(cmd.commandId);
            if (queried) {
              finalStatus = queried.status;
              errorCode = queried.errorCode ?? null;
            }
          } catch {
            finalStatus = 'UNKNOWN';
            errorCode = 'GATE_STATUS_QUERY_FAILED';
          }
        }

        const transitioned = await this.txManager.runInTransaction(async (tx) => {
          const ok = await this.gateCommandRepo.resolve(
            tx,
            cmd.commandId,
            ['DISPATCHING'],
            finalStatus,
            nowIso,
            errorCode
          );
          if (!ok) return false;

          const attempt = await this.attemptRepo.findByAttemptId(tx, cmd.attemptId);
          if (attempt?.employeeId) {
            await this.scanStateRepo.updateCommandStatus(
              tx,
              attempt.employeeId,
              attempt.factoryId,
              cmd.commandId,
              finalStatus
            );
          }
          await this.attemptRepo.updateGateSnapshot(
            tx,
            cmd.attemptId,
            finalStatus,
            cmd.commandId
          );
          return true;
        });

        if (transitioned) {
          resolvedDispatching += 1;
        }
      }
    }

    return { resolvedPending, resolvedDispatching };
  }
}
