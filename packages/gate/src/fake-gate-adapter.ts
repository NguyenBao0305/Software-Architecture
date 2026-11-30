import type { GateOutcome, GateOutcomeReason, GateOutcomeStatus, SimulatorMode } from '@tmc/contracts';
import { systemClock, type Clock, type GateCommand, type GateCommandSender, type GateStatusQuery } from './ports.ts';

interface FakeRecord {
  status: GateOutcomeStatus;
  reason: GateOutcomeReason | null;
  openCount: number;
  deliveries: number;
}
export class FakeGateAdapter implements GateCommandSender {
  mode: SimulatorMode = 'executed';
  readonly records = new Map<string, FakeRecord>();
  protected readonly clock: Clock;
  protected readonly canQuery: boolean;

  constructor(opts: { clock?: Clock; mode?: SimulatorMode } = {}, canQuery = false) {
    this.clock = opts.clock ?? systemClock;
    if (opts.mode) this.mode = opts.mode;
    this.canQuery = canQuery;
  }

  async send(command: GateCommand): Promise<GateOutcome> {
    const existing = this.records.get(command.command_id);
    if (existing) {
      existing.deliveries++;
      return this.visible(command.command_id, existing);
    }
    const rec: FakeRecord = { status: 'ACCEPTED', reason: null, openCount: 0, deliveries: 1 };
    this.records.set(command.command_id, rec);

    if (this.clock.now().getTime() >= command.expires_at.getTime()) {
      rec.status = 'REJECTED';
      rec.reason = 'COMMAND_EXPIRED';
      return this.visible(command.command_id, rec);
    }

    switch (this.mode) {
      case 'executed':
        this.execute(rec);
        return this.visible(command.command_id, rec);
      case 'accepted-only':
        rec.reason = 'ACCEPTED_NOT_CONFIRMED';
        return this.visible(command.command_id, rec);
      case 'rejected':
        rec.status = 'REJECTED';
        rec.reason = 'DEVICE_FAULT';
        return this.visible(command.command_id, rec);
      case 'delayed':
        this.execute(rec);
        return this.out(command.command_id, 'UNKNOWN', 'TIMEOUT');
      case 'timeout':
        rec.reason = 'ACCEPTED_NOT_CONFIRMED';
        return this.out(command.command_id, 'UNKNOWN', 'TIMEOUT');
      case 'response-lost':
        this.execute(rec);
        return this.out(command.command_id, 'UNKNOWN', 'RESPONSE_LOST');
    }
  }

  openCount(commandId: string): number {
    return this.records.get(commandId)?.openCount ?? 0;
  }

  totalOpens(): number {
    let n = 0;
    for (const r of this.records.values()) n += r.openCount;
    return n;
  }

  private execute(rec: FakeRecord): void {
    rec.status = 'EXECUTED';
    rec.reason = null;
    rec.openCount++;
  }

  protected visible(commandId: string, rec: FakeRecord): GateOutcome {
    return this.out(commandId, rec.status, rec.reason);
  }

  protected out(command_id: string, status: GateOutcomeStatus, reason: GateOutcomeReason | null): GateOutcome {
    return { command_id, status, reason, observed_at: this.clock.now().toISOString(), can_query: this.canQuery };
  }
}

export class FakeGateAdapterWithQuery extends FakeGateAdapter implements GateStatusQuery {
  constructor(opts: { clock?: Clock; mode?: SimulatorMode } = {}) {
    super(opts, true);
  }

  async queryStatus(commandId: string): Promise<GateOutcome> {
    const rec = this.records.get(commandId);
    if (!rec) return this.out(commandId, 'FAILED', 'NOT_FOUND');
    return this.visible(commandId, rec);
  }
}
