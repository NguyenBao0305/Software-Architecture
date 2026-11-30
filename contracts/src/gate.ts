export const GATE_CONTRACT_VERSION = '1.0' as const;

export type GateOutcomeStatus = 'ACCEPTED' | 'EXECUTED' | 'REJECTED' | 'FAILED' | 'UNKNOWN';

export type GateOutcomeReason =
  | 'ACCEPTED_NOT_CONFIRMED'
  | 'RESPONSE_LOST'
  | 'TIMEOUT'
  | 'UNREACHABLE'
  | 'CONTROLLER_REJECTED'
  | 'COMMAND_EXPIRED'
  | 'DEVICE_FAULT'
  | 'NOT_FOUND'
  | 'PROTOCOL_ERROR';

export interface GateOutcome {
  command_id: string;
  status: GateOutcomeStatus;
  reason: GateOutcomeReason | null;
  observed_at: string;
  can_query: boolean;
}

export interface GateCommandWire {
  command_id: string;
  station_id: string;
  action: 'OPEN';
  direction: 'IN' | 'OUT';
  expires_at: string;
  correlation_id?: string;
}

export type ControllerCommandState = 'RECEIVED' | 'EXECUTED' | 'REJECTED' | 'EXPIRED';

export interface GateCommandWireResponse {
  command_id: string;
  state: ControllerCommandState;
  reason?: 'DEVICE_FAULT' | 'COMMAND_EXPIRED';
  received_at: string;
  executed_at?: string;
  duplicate: boolean;
}

export interface GateCapabilitiesWire {
  contract_version: typeof GATE_CONTRACT_VERSION;
  query_status: boolean;
}

export type SimulatorMode =
  | 'executed'
  | 'accepted-only'
  | 'rejected'
  | 'delayed'
  | 'timeout'
  | 'response-lost';

export const SIMULATOR_MODES: readonly SimulatorMode[] = [
  'executed',
  'accepted-only',
  'rejected',
  'delayed',
  'timeout',
  'response-lost',
];

export interface SimulatorConfig {
  mode: SimulatorMode;
  delayMs: number;
  acceptExecuteAfterMs: number;
  queryEnabled: boolean;
}

export interface SimulatorCommandRecord extends GateCommandWire {
  state: ControllerCommandState;
  reason?: 'DEVICE_FAULT' | 'COMMAND_EXPIRED';
  received_at: string;
  executed_at?: string;
  open_count: number;
  delivery_count: number;
  mode_at_receipt: SimulatorMode;
}
