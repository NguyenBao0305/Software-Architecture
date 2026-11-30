import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SimulatorMode } from '@tmc/contracts';
import { GateOutcomeResolver, type GateCommand, type GatePorts } from '../src/index.ts';

export interface GateHarness {
  setup(): Promise<void>;
  teardown(): Promise<void>;
  ports(opts: { query: boolean }): Promise<GatePorts>;
  setMode(mode: SimulatorMode): Promise<void>;
  opens(commandId: string): Promise<number>;
}

export function cmd(overrides: Partial<GateCommand> = {}): GateCommand {
  return {
    command_id: randomUUID(),
    station_id: 'BD-IN-01',
    direction: 'IN',
    expires_at: new Date(Date.now() + 10_000),
    ...overrides,
  };
}

const fastResolver = (p: GatePorts) => new GateOutcomeResolver(p, { queryIntervalMs: 10, maxQueries: 3 });

export function gateContractSuite(name: string, h: GateHarness): void {
  describe(`Gate contract v1 — ${name}`, () => {
    beforeAll(() => h.setup());
    afterAll(() => h.teardown());

    it('executed → EXECUTED, cổng mở đúng 1 lần', async () => {
      await h.setMode('executed');
      const p = await h.ports({ query: true });
      const c = cmd();
      const out = await p.sender.send(c);
      expect(out.status).toBe('EXECUTED');
      expect(out.command_id).toBe(c.command_id);
      expect(await h.opens(c.command_id)).toBe(1);
    });

    it('gửi lại cùng command_id không mở thêm (idempotent)', async () => {
      await h.setMode('executed');
      const p = await h.ports({ query: true });
      const c = cmd();
      await p.sender.send(c);
      const again = await p.sender.send(c);
      expect(again.status).toBe('EXECUTED');
      expect(await h.opens(c.command_id)).toBe(1);
    });

    it('T13: accepted-only → ACCEPTED, không bị ép thành EXECUTED', async () => {
      await h.setMode('accepted-only');
      const p = await h.ports({ query: true });
      const c = cmd();
      const out = await p.sender.send(c);
      expect(out.status).toBe('ACCEPTED');
      expect(out.reason).toBe('ACCEPTED_NOT_CONFIRMED');
      const resolved = await fastResolver(p).dispatch(cmd());
      expect(resolved.outcome.status).toBe('ACCEPTED');
      expect(resolved.needs_guard_verification).toBe(true);
    });

    it('rejected → REJECTED, cổng không mở', async () => {
      await h.setMode('rejected');
      const p = await h.ports({ query: true });
      const c = cmd();
      const out = await p.sender.send(c);
      expect(out.status).toBe('REJECTED');
      expect(out.reason).toBe('DEVICE_FAULT');
      expect(await h.opens(c.command_id)).toBe(0);
    });

    it('T13: executed-but-response-lost → UNKNOWN; tra cứu làm rõ EXECUTED; chỉ mở 1 lần', async () => {
      await h.setMode('response-lost');
      const p = await h.ports({ query: true });
      const c = cmd();
      const resolved = await fastResolver(p).dispatch(c);
      expect(resolved.outcome.status).toBe('EXECUTED');
      expect(resolved.queries).toBeGreaterThanOrEqual(1);
      expect(resolved.needs_guard_verification).toBe(false);
      expect(await h.opens(c.command_id)).toBe(1);
    });

    it('delayed vượt timeout → UNKNOWN (không phải thành công/thất bại)', async () => {
      await h.setMode('delayed');
      const p = await h.ports({ query: true });
      const out = await p.sender.send(cmd());
      expect(out.status).toBe('UNKNOWN');
      expect(out.reason).toBe('TIMEOUT');
    });

    it('timeout (controller treo) → UNKNOWN, tra cứu vẫn ACCEPTED, cổng không mở', async () => {
      await h.setMode('timeout');
      const p = await h.ports({ query: true });
      const c = cmd();
      const resolved = await fastResolver(p).dispatch(c);
      expect(['UNKNOWN', 'ACCEPTED']).toContain(resolved.outcome.status);
      expect(resolved.needs_guard_verification).toBe(true);
      expect(await h.opens(c.command_id)).toBe(0);
    });

    it('ISP/T23: tắt capability tra cứu → không có statusQuery; UNKNOWN giữ nguyên, cần bảo vệ xác minh', async () => {
      await h.setMode('response-lost');
      const p = await h.ports({ query: false });
      expect(p.statusQuery).toBeUndefined();
      expect(p.capabilities.query_status).toBe(false);
      const c = cmd();
      const resolved = await fastResolver(p).dispatch(c);
      expect(resolved.outcome.status).toBe('UNKNOWN');
      expect(resolved.outcome.can_query).toBe(false);
      expect(resolved.queries).toBe(0);
      expect(resolved.needs_guard_verification).toBe(true);
      expect(await h.opens(c.command_id)).toBe(1);
    });

    it('T14: lệnh đã hết hạn (phát lại dữ liệu cũ) → REJECTED/COMMAND_EXPIRED, không mở cổng lịch sử', async () => {
      await h.setMode('executed');
      const p = await h.ports({ query: true });
      const c = cmd({ expires_at: new Date(Date.now() - 1000) });
      const out = await p.sender.send(c);
      expect(out.status).toBe('REJECTED');
      expect(out.reason).toBe('COMMAND_EXPIRED');
      expect(await h.opens(c.command_id)).toBe(0);
    });

    it('tra cứu command_id chưa từng gửi → FAILED/NOT_FOUND (chắc chắn chưa mở)', async () => {
      await h.setMode('executed');
      const p = await h.ports({ query: true });
      const out = await p.statusQuery!.queryStatus(randomUUID());
      expect(out.status).toBe('FAILED');
      expect(out.reason).toBe('NOT_FOUND');
    });
  });
}
