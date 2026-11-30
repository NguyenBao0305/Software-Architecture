import type {
  AttendanceGateCommand,
  GateDispatcherPort,
  GateDispatchResult,
  GateStatusQueryPort,
} from './scan-vocabulary.ts';

export type GateOutcomeStatus = 'ACCEPTED' | 'EXECUTED' | 'REJECTED' | 'FAILED' | 'UNKNOWN';

export interface GateOutcome {
  command_id: string;
  status: GateOutcomeStatus;
  reason: string | null;
  observed_at: string;
  can_query: boolean;
}

export interface GateWireCommand {
  command_id: string;
  station_id: string;
  direction: 'IN' | 'OUT';
  expires_at: Date;
  correlation_id?: string;
}

export interface GatePorts {
  readonly name: string;
  readonly sender: {
    send(command: GateWireCommand, opts?: { timeoutMs?: number }): Promise<GateOutcome>;
  };
  readonly statusQuery?: {
    queryStatus(commandId: string): Promise<GateOutcome>;
  };
  readonly capabilities: { query_status: boolean };
}

function toResult(outcome: GateOutcome): GateDispatchResult {
  const errorCode = outcome.reason && outcome.status !== 'EXECUTED' ? `GATE_${outcome.reason}` : undefined;
  return errorCode ? { status: outcome.status, errorCode } : { status: outcome.status };
}

function toWire(command: AttendanceGateCommand): GateWireCommand {
  return {
    command_id: command.commandId,
    station_id: command.stationId,
    direction: command.direction,
    expires_at: new Date(command.expiresAt),
    correlation_id: command.attemptId,
  };
}

/**
 * Đổi `GatePorts` của TV5 thành port mà use case TV1 gọi sau commit.
 * Không đổi `ACCEPTED` hay `UNKNOWN` thành `EXECUTED`.
 * Không gọi tra cứu khi `query_status` tắt hoặc adapter không có `statusQuery`.
 *
 * Khác với `createAttendanceGatePorts` của TV5: khi tra cứu ra `UNKNOWN`,
 * bridge này trả `{ status: 'UNKNOWN' }`, không trả `null`.
 */
export function createGateDispatcherBridge(ports: GatePorts): {
  dispatcher: GateDispatcherPort;
  statusQuery?: GateStatusQueryPort;
} {
  const dispatcher: GateDispatcherPort = {
    async dispatch(command, options) {
      const outcome = await ports.sender.send(toWire(command), options ? { timeoutMs: options.deadlineMs } : {});
      return toResult(outcome);
    },
  };

  if (!ports.capabilities.query_status || !ports.statusQuery) return { dispatcher };

  const query = ports.statusQuery;
  return {
    dispatcher,
    statusQuery: {
      async queryStatus(commandId) {
        return toResult(await query.queryStatus(commandId));
      },
    },
  };
}
