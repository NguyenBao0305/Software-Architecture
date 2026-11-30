import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { DemoDirectory, DEMO_PASSWORD } from '../../packages/iam-audit/src/demo-directory.ts';
import { SessionService } from '../../packages/iam-audit/src/session-service.ts';
import { AuditUnitOfWork, qrIssueToAuditEntry } from '../../packages/iam-audit/src/audit-writer.ts';
import { AuditQueryService } from '../../packages/iam-audit/src/audit-query.ts';
import { createRedactingLogger, REDACTED } from '../../packages/iam-audit/src/audit-redaction.ts';
import { SqliteAuditUnit, openMemoryAuditDatabase } from '../../packages/iam-audit/src/audit-sqlite.ts';
import { AuditSecretError } from '../../packages/iam-audit/src/errors.ts';
import { handleAuditQuery } from '../../packages/iam-audit/src/http-handlers.ts';
import { sha256Hex } from '../../packages/iam-audit/src/hash.ts';

const TOKEN = 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJFTVAwMDAxIn0.c2lnbmF0dXJl';

function actorHeader(username: string): { sessions: SessionService; header: string } {
  const sessions = new SessionService(new DemoDirectory(), () => new Date('2026-11-30T12:00:00.000Z'));
  const login = sessions.login(username, DEMO_PASSWORD);
  assert.ok(login);
  return { sessions, header: `Bearer ${login.access_token}` };
}

describe('T19 — audit và dữ liệu nhạy cảm', () => {
  it('logger che token, mật khẩu và Bearer; mã nhân viên còn lại', () => {
    const lines: string[] = [];
    const logger = createRedactingLogger((line) => lines.push(line));
    logger.info({
      employee_id: 'EMP0001',
      qr_token: TOKEN,
      password: DEMO_PASSWORD,
      authorization: 'Bearer demo-token',
      nested: { access_token: 'abc' },
    });
    const text = lines[0] ?? '';
    assert.equal(text.includes(TOKEN), false);
    assert.equal(text.includes(DEMO_PASSWORD), false);
    assert.equal(text.includes('Bearer demo-token'), false);
    assert.equal(text.includes('EMP0001'), true);
    assert.equal(text.includes(REDACTED), true);
  });

  it('ghi audit trong transaction, rollback khi có token, và không lưu token', async () => {
    const unit = new AuditUnitOfWork();
    const entry = qrIssueToAuditEntry(
      { action: 'QR_TOKEN_ISSUE', outcome: 'ISSUED', actorRef: 'EMP0001', factoryId: 'BD' },
      '2026-11-30T12:00:00.000Z',
      'corr-1',
    );
    await unit.manager.runInTransaction(async (tx) => {
      await unit.writer.record(tx, entry);
    });
    assert.equal(unit.committed().length, 1);
    assert.equal(JSON.stringify(unit.committed()).includes(TOKEN), false);
    assert.equal(unit.committed()[0]?.targetId, 'BD');
    assert.equal(unit.committed()[0]?.deviceId, null);

    await assert.rejects(
      () =>
        unit.manager.runInTransaction(async (tx) => {
          await unit.writer.record(tx, { ...entry, auditId: 'aud-leak', targetId: TOKEN });
        }),
      AuditSecretError,
    );
    assert.equal(unit.committed().some((row) => row.auditId === 'aud-leak'), false);
  });

  it('SQLite giữ bản ghi sau commit và bỏ bản ghi khi rollback', async () => {
    const store = new SqliteAuditUnit(openMemoryAuditDatabase());
    const entry = qrIssueToAuditEntry(
      { action: 'QR_TOKEN_ISSUE', outcome: 'DENIED', actorRef: 'EMP0001', factoryId: 'LA' },
      '2026-11-30T12:00:01.000Z',
      'corr-2',
    );
    await store.manager.runInTransaction(async (tx) => {
      await store.writer.record(tx, entry);
    });
    await assert.rejects(() =>
      store.manager.runInTransaction(async (tx) => {
        await store.writer.record(tx, {
          ...entry,
          auditId: 'aud-rollback',
          correlationId: 'corr-3',
        });
        throw new Error('lỗi nghiệp vụ');
      }),
    );
    const rows = store.rows();
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.result, 'DENIED');
    assert.equal(rows[0]?.reasonCode, 'FACTORY_ACCESS_DENIED');
    assert.equal(JSON.stringify(rows).includes(TOKEN), false);
  });

  it('bảo vệ chỉ xem audit nhà máy mình; nhân viên và điều hành bị từ chối', async () => {
    const unit = new AuditUnitOfWork();
    await unit.manager.runInTransaction(async (tx) => {
      await unit.writer.record(
        tx,
        qrIssueToAuditEntry(
          { action: 'QR_TOKEN_ISSUE', outcome: 'ISSUED', actorRef: 'EMP0001', factoryId: 'BD' },
          '2026-11-30T12:00:00.000Z',
          'c-bd',
        ),
      );
      await unit.writer.record(tx, {
        auditId: 'aud-la',
        actorId: 'EMP0003',
        deviceId: 'LA-IN-01',
        action: 'SCAN_ATTEMPT',
        targetType: 'GATE_STATION',
        targetId: 'LA-IN-01',
        result: 'RECORDED',
        reasonCode: 'OK',
        correlationId: 'req-la',
        occurredAt: '2026-11-30T12:00:02.000Z',
      });
    });
    const query = new AuditQueryService(() => unit.committed());
    const guard = actorHeader('bv.bd');
    const page = handleAuditQuery(guard.sessions, query, guard.header, {});
    assert.equal(page.status, 200);
    const items = (page.body as { items: { auditId: string }[] }).items;
    assert.deepEqual(items.map((item) => item.auditId), [unit.committed()[0]?.auditId]);

    const outside = handleAuditQuery(guard.sessions, query, guard.header, { factoryId: 'LA' });
    assert.equal(outside.status, 403);

    for (const username of ['nv.an', 'gd', 'hr.bd']) {
      const actor = actorHeader(username);
      assert.equal(handleAuditQuery(actor.sessions, query, actor.header, {}).status, 403, username);
    }

    const admin = actorHeader('admin');
    const all = handleAuditQuery(admin.sessions, query, admin.header, {});
    assert.equal((all.body as { pagination: { total: number } }).pagination.total, 2);
  });

  it('file SQL không chứa mật khẩu hay khóa thiết bị dạng đọc được', () => {
    const sql = readFileSync(new URL('../../infra/seed/002_tv3_demo_identities.sql', import.meta.url), 'utf8');
    assert.equal(sql.includes(DEMO_PASSWORD), false);
    assert.equal(sql.includes('dev-key-'), false);
    assert.equal(sql.includes('dev-agent-'), false);
    assert.equal(sql.includes(sha256Hex(DEMO_PASSWORD)), true);
    assert.equal(sql.includes(sha256Hex('dev-key-BD-IN-01')), true);
    assert.equal(sql.includes('nv.an'), true);
    assert.equal(sql.includes('hr.bd'), true);
  });
});
