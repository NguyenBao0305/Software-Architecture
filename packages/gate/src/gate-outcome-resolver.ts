import type { GateOutcome } from '@tmc/contracts';
import type { GateCommand, GatePorts } from './ports.ts';

export interface ResolvedGateOutcome {
  outcome: GateOutcome;
  queries: number;
  needs_guard_verification: boolean;
}

export interface ResolverOptions {
  maxQueries?: number;
  queryIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const FINAL = new Set(['EXECUTED', 'REJECTED', 'FAILED']);

export class GateOutcomeResolver {
  private readonly maxQueries: number;
  private readonly interval: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly ports: GatePorts;

  constructor(ports: GatePorts, opts: ResolverOptions = {}) {
    this.ports = ports;
    this.maxQueries = opts.maxQueries ?? 3;
    this.interval = opts.queryIntervalMs ?? 500;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async dispatch(command: GateCommand): Promise<ResolvedGateOutcome> {
    const first = await this.ports.sender.send(command);
    return this.clarify(first);
  }

  async clarify(initial: GateOutcome): Promise<ResolvedGateOutcome> {
    let outcome = initial;
    let queries = 0;
    const query = this.ports.statusQuery;
    while (!FINAL.has(outcome.status) && query && queries < this.maxQueries) {
      await this.sleep(this.interval);
      queries++;
      const next = await query.queryStatus(outcome.command_id);
      if (next.status !== 'UNKNOWN') outcome = next;
    }
    return { outcome, queries, needs_guard_verification: !FINAL.has(outcome.status) };
  }
}
