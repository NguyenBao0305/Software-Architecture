import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createGateDispatcherBridge,
  type AttendanceGateCommand,
  type GateOutcome,
  type GatePorts,
  type GateWireCommand,
} from '../../packages/core/src/index.ts';

type Mode = 'executed' | 'accepted-only' | 'rejected' | 'response-lost';

function command(id: string): AttendanceGateCommand {
  return {
    commandId: id,
    attemptId: `att-${id}`,
    eventId: `evt-${id}`,
    stationId: 'BD-IN-01',
    controllerId: 'CTRL-BD-01',
    direction: 'IN',
    status: 'PENDING',
    expiresAt: '2026-11-30T12:00:05.000Z',
    dispatchedAt: null,
    resolvedAt: null,
    errorCode: null,
  };
}

function outcome(commandId: string, status: GateOutcome['status'], reason: string | null, canQuery: boolean): GateOutcome {
  return {
    command_id: commandId,
    status,
    reason,
    observed_at: '2026-11-30T12:00:00.000Z',
    can_query: canQuery,
  };
}

/** Adapter tối thiểu theo nghĩa trạng thái của TV5, để T23 không phụ thuộc workspace Vue. */
function scriptedPorts(mode: Mode, queryEnabled: boolean): GatePorts & { opens: number } {
  const state = { opens: 0, status: 'ACCEPTED' as GateOutcome['status'] };
  const sender = {
    async send(wire: GateWireCommand): Promise<GateOutcome> {
      if (mode === 'executed') {
        state.opens += 1;
        state.status = 'EXECUTED';
        return outcome(wire.command_id, 'EXECUTED', null, queryEnabled);
      }
      if (mode === 'accepted-only') {
        state.status = 'ACCEPTED';
        return outcome(wire.command_id, 'ACCEPTED', 'ACCEPTED_NOT_CONFIRMED', queryEnabled);
      }
      if (mode === 'rejected') {
        state.status = 'REJECTED';
        return outcome(wire.command_id, 'REJECTED', 'DEVICE_FAULT', queryEnabled);
      }
      state.opens += 1;
      state.status = 'EXECUTED';
      return outcome(wire.command_id, 'UNKNOWN', 'RESPONSE_LOST', queryEnabled);
    },
  };
  const ports: GatePorts = {
    name: `scripted-${mode}`,
    capabilities: { query_status: queryEnabled },
    sender,
    ...(queryEnabled
      ? {
          statusQuery: {
            async queryStatus(commandId: string) {
              return outcome(commandId, state.status, state.status === 'EXECUTED' ? null : 'RESPONSE_LOST', true);
            },
          },
        }
      : {}),
  };
  return Object.assign(ports, { get opens() { return state.opens; } });
}

describe('T23 — thay adapter nhưng giữ nghĩa trạng thái cổng', () => {
  it('EXECUTED, ACCEPTED, REJECTED và UNKNOWN đi qua cùng bridge', async () => {
    const executed = scriptedPorts('executed', true);
    const accepted = scriptedPorts('accepted-only', true);
    const rejected = scriptedPorts('rejected', false);
    const lost = scriptedPorts('response-lost', true);

    assert.equal((await createGateDispatcherBridge(executed).dispatcher.dispatch(command('1'))).status, 'EXECUTED');
    assert.equal(executed.opens, 1);
    const acceptedResult = await createGateDispatcherBridge(accepted).dispatcher.dispatch(command('2'));
    assert.deepEqual(acceptedResult, { status: 'ACCEPTED', errorCode: 'GATE_ACCEPTED_NOT_CONFIRMED' });
    assert.notEqual(acceptedResult.status, 'EXECUTED');

    const rejectedBridge = createGateDispatcherBridge(rejected);
    assert.equal(rejectedBridge.statusQuery, undefined);
    assert.equal((await rejectedBridge.dispatcher.dispatch(command('3'))).status, 'REJECTED');
    assert.equal(rejected.opens, 0);

    const lostBridge = createGateDispatcherBridge(lost);
    assert.equal((await lostBridge.dispatcher.dispatch(command('4'))).status, 'UNKNOWN');
    const lookedUp = await lostBridge.statusQuery?.queryStatus('4');
    assert.equal(lookedUp?.status, 'EXECUTED');
    assert.equal(lost.opens, 1);
  });
});
