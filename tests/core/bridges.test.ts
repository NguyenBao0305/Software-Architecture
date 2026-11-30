import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adaptTv4Redemption,
  classifyQrFailure,
  createGateDispatcherBridge,
  fixedClock,
  mapRedemptionForTv4,
  toClockPort,
  toQrClock,
  verifiedClaimsToTv1,
  type AttendanceGateCommand,
  type GatePorts,
  type QrRedemptionPort,
  type Tv4QrRejection,
} from '../../packages/core/src/index.ts';

const JWT_REASONS: Tv4QrRejection[] = [
  'QR_INVALID',
  'QR_EXPIRED',
  'QR_NOT_YET_VALID',
  'QR_WRONG_FACTORY',
  'QR_KEY_UNTRUSTED',
  'POLICY_UNAVAILABLE',
  'CLOCK_UNTRUSTED',
];

function command(): AttendanceGateCommand {
  return {
    commandId: 'cmd-1',
    attemptId: 'att-1',
    eventId: 'evt-1',
    stationId: 'BD-IN-01',
    controllerId: 'CTRL-BD-01',
    direction: 'IN',
    status: 'PENDING',
    expiresAt: '2026-11-30T12:00:02.000Z',
    dispatchedAt: null,
    resolvedAt: null,
    errorCode: null,
  };
}

describe('Đồng hồ và ánh xạ QR', () => {
  it('đổi giờ TV1 sang giây của TV4, phần millisecond bị cắt', () => {
    const port = fixedClock(new Date('2026-11-30T12:00:01.900Z'), true);
    const reading = toQrClock(port).read();
    assert.equal(reading.trusted, true);
    assert.equal(reading.nowSeconds, Math.floor(Date.parse('2026-11-30T12:00:01.900Z') / 1000));
  });

  it('đồng hồ không tin cậy vẫn không tin cậy sau khi đổi chiều', () => {
    const qr = toQrClock(fixedClock(new Date('2026-11-30T12:00:00.000Z'), false));
    const back = toClockPort(qr);
    assert.equal(back.isTrusted(), false);
    assert.equal(back.now().toISOString(), '2026-11-30T12:00:00.000Z');
  });

  it('phân loại đủ lỗi TV4 và không đổi POLICY_UNAVAILABLE thành QR_INVALID', () => {
    const classified = Object.fromEntries(JWT_REASONS.map((reason) => [reason, classifyQrFailure(reason)]));
    assert.deepEqual(classified.QR_EXPIRED, { kind: 'reject', reasonCode: 'QR_EXPIRED', auditReason: 'QR_EXPIRED' });
    assert.deepEqual(classified.QR_WRONG_FACTORY, { kind: 'reject', reasonCode: 'WRONG_FACTORY', auditReason: 'QR_WRONG_FACTORY' });
    assert.equal(classified.QR_NOT_YET_VALID.kind, 'reject');
    if (classified.QR_NOT_YET_VALID.kind === 'reject') {
      assert.equal(classified.QR_NOT_YET_VALID.reasonCode, 'QR_INVALID');
    }
    if (classified.QR_KEY_UNTRUSTED.kind === 'reject') {
      assert.equal(classified.QR_KEY_UNTRUSTED.auditReason, 'QR_KEY_UNTRUSTED');
    }
    assert.deepEqual(classified.POLICY_UNAVAILABLE, { kind: 'hold_policy', reasonCode: 'POLICY_UNAVAILABLE' });
    assert.deepEqual(classified.CLOCK_UNTRUSTED, { kind: 'halt', reasonCode: 'CLOCK_UNTRUSTED' });
  });

  it('claim hợp lệ giữ issuer, nhân viên và nhà máy', () => {
    assert.deepEqual(verifiedClaimsToTv1({ iss: 'tmc', sub: 'EMP0001', aud: 'BD', jti: 'abc' }), {
      valid: true,
      issuer: 'tmc',
      employeeId: 'EMP0001',
      factoryId: 'BD',
      jti: 'abc',
    });
  });

  it('SUPPORT_REQUIRED không gọi sổ TV4; RECORDED đổi thành ACCEPTED', async () => {
    assert.deepEqual(mapRedemptionForTv4('SUPPORT_REQUIRED'), { callTv4: false, reason: 'SUPPORT_REQUIRED' });
    assert.deepEqual(mapRedemptionForTv4('RECORDED'), { callTv4: true, outcome: 'ACCEPTED' });

    const tv4Calls: string[] = [];
    const supportCalls: string[] = [];
    const support: QrRedemptionPort = {
      async tryRedeem(_tx, input) {
        supportCalls.push(input.outcome);
        return { ok: true };
      },
    };
    const port = adaptTv4Redemption(
      {
        async consume(_tx, redemption) {
          tv4Calls.push(redemption.outcome);
          return redemption.jti === 'used' ? 'REPLAY_DETECTED' : 'CONSUMED';
        },
      },
      support,
    );
    const base = {
      issuer: 'tmc',
      employeeId: 'EMP0001',
      factoryId: 'BD',
      attemptId: 'att-1',
      redeemedAt: '2026-11-30T12:00:00.000Z',
    };
    assert.deepEqual(await port.tryRedeem({}, { ...base, jti: 'new', outcome: 'RECORDED' }), { ok: true });
    assert.deepEqual(await port.tryRedeem({}, { ...base, jti: 'used', outcome: 'DUPLICATE_IGNORED' }), { ok: false });
    assert.deepEqual(await port.tryRedeem({}, { ...base, jti: 'support', outcome: 'SUPPORT_REQUIRED' }), { ok: true });
    assert.deepEqual(tv4Calls, ['ACCEPTED', 'DUPLICATE_IGNORED']);
    assert.deepEqual(supportCalls, ['SUPPORT_REQUIRED']);
  });
});

describe('Bridge cổng', () => {
  it('giữ ACCEPTED và UNKNOWN, không gọi tra cứu khi capability tắt', async () => {
    const ports: GatePorts = {
      name: 'khong-tra-cuu',
      capabilities: { query_status: false },
      sender: {
        async send(command) {
          assert.equal(command.command_id, 'cmd-1');
          assert.equal(command.station_id, 'BD-IN-01');
          return {
            command_id: command.command_id,
            status: 'ACCEPTED',
            reason: 'ACCEPTED_NOT_CONFIRMED',
            observed_at: '2026-11-30T12:00:00.000Z',
            can_query: false,
          };
        },
      },
      statusQuery: {
        async queryStatus() {
          throw new Error('không được gọi tra cứu');
        },
      },
    };
    const bridge = createGateDispatcherBridge(ports);
    assert.equal(bridge.statusQuery, undefined);
    const result = await bridge.dispatcher.dispatch(command(), { deadlineMs: 1000 });
    assert.deepEqual(result, { status: 'ACCEPTED', errorCode: 'GATE_ACCEPTED_NOT_CONFIRMED' });
  });

  it('tra cứu trả UNKNOWN thì kết quả vẫn là UNKNOWN, không thành null', async () => {
    const ports: GatePorts = {
      name: 'co-tra-cuu',
      capabilities: { query_status: true },
      sender: {
        async send(command) {
          return {
            command_id: command.command_id,
            status: 'UNKNOWN',
            reason: 'RESPONSE_LOST',
            observed_at: '2026-11-30T12:00:00.000Z',
            can_query: true,
          };
        },
      },
      statusQuery: {
        async queryStatus(commandId) {
          return {
            command_id: commandId,
            status: 'UNKNOWN',
            reason: 'RESPONSE_LOST',
            observed_at: '2026-11-30T12:00:01.000Z',
            can_query: true,
          };
        },
      },
    };
    const bridge = createGateDispatcherBridge(ports);
    assert.deepEqual(await bridge.dispatcher.dispatch(command()), { status: 'UNKNOWN', errorCode: 'GATE_RESPONSE_LOST' });
    assert.ok(bridge.statusQuery);
    assert.deepEqual(await bridge.statusQuery.queryStatus('cmd-1'), { status: 'UNKNOWN', errorCode: 'GATE_RESPONSE_LOST' });
  });
});
