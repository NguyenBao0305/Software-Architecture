import type { GateOutcome } from '@tmc/contracts';
import type { GatePorts } from './ports.ts';
export interface AttendanceGateCommand {
  commandId: string;
  attemptId: string;
  eventId: string;
  stationId: string;
  controllerId: string;
  direction: 'IN' | 'OUT';
  status: string;
  expiresAt: string;
  dispatchedAt: string | null;
  resolvedAt: string | null;
  errorCode: string | null;
}

export interface GateDispatchResult {
  status: 'EXECUTED' | 'ACCEPTED' | 'REJECTED' | 'FAILED' | 'UNKNOWN';
  errorCode?: string;
}

export interface GateDispatcherPort {
  dispatch(command: AttendanceGateCommand, options?: { deadlineMs: number }): Promise<GateDispatchResult>;
}

export interface AttendanceGateStatusQueryPort {
  queryStatus(commandId: string): Promise<GateDispatchResult | null>;
}

export function toErrorCode(o: GateOutcome): string | undefined {
  return o.reason && o.status !== 'EXECUTED' ? `GATE_${o.reason}` : undefined;
}

function toResult(o: GateOutcome): GateDispatchResult {
  const code = toErrorCode(o);
  return code ? { status: o.status, errorCode: code } : { status: o.status };
}

export function createAttendanceGatePorts(ports: GatePorts): {
  dispatcher: GateDispatcherPort;
  statusQuery?: AttendanceGateStatusQueryPort;
} {
  const dispatcher: GateDispatcherPort = {
    async dispatch(cmd, options) {
      const out = await ports.sender.send(
        {
          command_id: cmd.commandId,
          station_id: cmd.stationId,
          direction: cmd.direction,
          expires_at: new Date(cmd.expiresAt),
          correlation_id: cmd.attemptId,
        },
        options ? { timeoutMs: options.deadlineMs } : {},
      );
      return toResult(out);
    },
  };
  const query = ports.statusQuery;
  if (!query) return { dispatcher };
  return {
    dispatcher,
    statusQuery: {
      async queryStatus(commandId) {
        const out = await query.queryStatus(commandId);
        if (out.status === 'UNKNOWN') return null;
        return toResult(out);
      },
    },
  };
}
