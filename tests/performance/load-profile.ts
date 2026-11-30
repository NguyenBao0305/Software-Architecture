import { createGateDispatcherBridge, type GatePorts } from '../../packages/core/src/index.ts';
import { AuditUnitOfWork } from '../../packages/iam-audit/src/audit-writer.ts';
import { DeviceCredentialService } from '../../packages/iam-audit/src/device-credential.ts';

export interface LoadReport {
  profile: 'short' | 'standard';
  factoryIds: string[];
  samplesPerFactory: number;
  recorded: number;
  retryDuplicates: number;
  errors: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  overTwoSeconds: number;
  /** Ngưỡng 2 giây của đề đo tới giao diện kiosk. Harness này chưa đo chỗ đó. */
  kioskBoundary: 'NOT RUN';
  /** Chưa gọi ScanAttendanceUseCase nên không kết luận mất hay trùng công nghiệp vụ. */
  attendanceLedger: 'NOT RUN';
  note: string;
}

function percentile(sorted: number[], percent: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((percent / 100) * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function fastGate(): GatePorts {
  return {
    name: 'do-tai-thanh-phan',
    capabilities: { query_status: false },
    sender: {
      async send(command) {
        return {
          command_id: command.command_id,
          status: 'EXECUTED',
          reason: null,
          observed_at: new Date().toISOString(),
          can_query: false,
        };
      },
    },
  };
}

/**
 * Đo đường xác thực trạm, ghi audit và gọi bridge cổng.
 * Không thay bài 800 lượt / 30 phút đo tới khi kiosk hiện kết quả.
 */
export async function runComponentLoad(options: {
  profile: 'short' | 'standard';
  samplesPerFactory: number;
  concurrency: number;
}): Promise<LoadReport> {
  const devices = new DeviceCredentialService();
  const audits = new AuditUnitOfWork();
  const gate = createGateDispatcherBridge(fastGate());
  const ledger = new Set<string>();
  const samples: number[] = [];
  let errors = 0;
  let retryDuplicates = 0;
  const factories = [
    { factoryId: 'BD', stationId: 'BD-IN-01', stationKey: 'dev-key-BD-IN-01' },
    { factoryId: 'LA', stationId: 'LA-IN-01', stationKey: 'dev-key-LA-IN-01' },
  ] as const;

  const jobs: Array<() => Promise<void>> = [];
  for (const factory of factories) {
    for (let index = 0; index < options.samplesPerFactory; index += 1) {
      const requestId = `${factory.factoryId}-${index}`;
      jobs.push(async () => {
        const started = performance.now();
        try {
          const station = devices.authenticateStation({
            stationId: factory.stationId,
            stationKey: factory.stationKey,
            agentFactoryId: factory.factoryId,
          });
          if (!station.ok) throw new Error('xác thực trạm thất bại');
          await audits.manager.runInTransaction(async (tx) => {
            await audits.writer.record(tx, {
              auditId: `aud-${requestId}`,
              actorId: 'EMP0001',
              deviceId: station.station.stationId,
              action: 'SCAN_ATTEMPT',
              targetType: 'GATE_STATION',
              targetId: station.station.stationId,
              result: 'RECORDED',
              reasonCode: 'OK',
              correlationId: requestId,
              occurredAt: new Date().toISOString(),
            });
          });
          const dispatched = await gate.dispatcher.dispatch({
            commandId: `cmd-${requestId}`,
            attemptId: `att-${requestId}`,
            eventId: `evt-${requestId}`,
            stationId: station.station.stationId,
            controllerId: 'CTRL',
            direction: 'IN',
            status: 'PENDING',
            expiresAt: new Date(Date.now() + 2000).toISOString(),
            dispatchedAt: null,
            resolvedAt: null,
            errorCode: null,
          });
          if (dispatched.status !== 'EXECUTED') throw new Error('trạng thái cổng không đúng');
          const sizeBefore = ledger.size;
          ledger.add(requestId);
          ledger.add(requestId);
          if (ledger.size !== sizeBefore + 1) retryDuplicates += 1;
        } catch {
          errors += 1;
        } finally {
          samples.push(performance.now() - started);
        }
      });
    }
  }

  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      if (job) await job();
    }
  }
  await Promise.all(Array.from({ length: options.concurrency }, () => worker()));
  const sorted = [...samples].sort((left, right) => left - right);

  return {
    profile: options.profile,
    factoryIds: factories.map((factory) => factory.factoryId),
    samplesPerFactory: options.samplesPerFactory,
    recorded: ledger.size,
    retryDuplicates,
    errors,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.at(-1) ?? 0,
    overTwoSeconds: samples.filter((sample) => sample > 2000).length,
    kioskBoundary: 'NOT RUN',
    attendanceLedger: 'NOT RUN',
    note: 'Đo thành phần IAM, audit và bridge cổng trong bộ nhớ. Không tính là đạt ngưỡng 2 giây của kiosk.',
  };
}
