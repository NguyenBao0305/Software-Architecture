import type { GateOutcome } from '@tmc/contracts';

export interface GateCommand {
  command_id: string;
  station_id: string;
  direction: 'IN' | 'OUT';
  expires_at: Date;
  correlation_id?: string;
}

export interface SendOptions {
  timeoutMs?: number;
}

export interface GateCommandSender {
  send(command: GateCommand, opts?: SendOptions): Promise<GateOutcome>;
}

export interface GateStatusQuery {
  queryStatus(commandId: string): Promise<GateOutcome>;
}

export interface GateCapabilities {
  query_status: boolean;
}

export interface GatePorts {
  readonly name: string;
  readonly sender: GateCommandSender;
  readonly statusQuery?: GateStatusQuery;
  readonly capabilities: GateCapabilities;
}

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };
