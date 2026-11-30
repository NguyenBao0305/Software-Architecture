import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { after, before, beforeEach, test } from 'node:test';
import pg from 'pg';
import { PostgresQrRedemptions } from '@tmc/qr/postgres';
import { corruptSignature, employeeRef, factoryId, qrFixture } from './qr-fixtures.mjs';

const connectionString = process.env.TMC_QR_TEST_DATABASE_URL;
if (!connectionString) throw new Error('Set TMC_QR_TEST_DATABASE_URL to a test PostgreSQL database.');

const schema = 'tmc_qr_test_' + randomUUID().replaceAll('-', '');
const admin = new pg.Pool({ connectionString });
const pool = new pg.Pool({ connectionString, options: '-c search_path=' + schema });
const redemptions = new PostgresQrRedemptions();
const stations = new Map([['station-in-a', 'IN'], ['station-in-b', 'IN'], ['station-out', 'OUT']]);

before(async () => {
  await admin.query('CREATE SCHEMA ' + schema);
  const migration = await readFile(new URL('../../infra/migrations/agent/0001_qr_redemption.sql', import.meta.url), 'utf8');
  await pool.query(migration);
  // Companion module tables are test fixtures. Only qr_redemption uses the production migration.
  await pool.query(`
    CREATE TABLE attempt (
      attempt_id uuid PRIMARY KEY, station_id text NOT NULL, request_id text NOT NULL,
      payload_hash text NOT NULL, reason text NOT NULL, event_id uuid,
      UNIQUE (station_id, request_id)
    );
    CREATE TABLE attendance (
      event_id uuid PRIMARY KEY, employee_ref text NOT NULL,
      direction text NOT NULL, occurred_at timestamptz NOT NULL
    );
    CREATE TABLE gate_command (event_id uuid PRIMARY KEY);
    CREATE TABLE sync_outbox (event_id uuid PRIMARY KEY);
    CREATE TABLE audit (attempt_id uuid PRIMARY KEY, entry jsonb NOT NULL);
  `);
});

after(async () => {
  await pool.end();
  try {
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  } finally {
    await admin.end();
  }
});

beforeEach(async () => {
  await pool.query('TRUNCATE attempt, qr_redemption, attendance, gate_command, sync_outbox, audit');
});

async function transaction(operation) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await operation(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// Emulates TV1's transaction boundary, with a known kiosk identity and an allowed fixture employee.
function scan(agent, stationId, requestId, token, failBeforeCommit = false) {
  const direction = stations.get(stationId);
  if (!direction) throw new Error('fixture station is not authenticated');
  const payloadHash = createHash('sha256').update(token).digest('hex');
  const attemptId = randomUUID();
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(1, hashtext($1))', [stationId + ':' + requestId]);
    const previous = await client.query(
      'SELECT reason, event_id, payload_hash FROM attempt WHERE station_id = $1 AND request_id = $2',
      [stationId, requestId],
    );
    if (previous.rowCount) {
      const { payload_hash, ...result } = previous.rows[0];
      return payload_hash === payloadHash ? result : { reason: 'REQUEST_CONFLICT', event_id: null };
    }

    async function record(reason, eventId = null) {
      await client.query('INSERT INTO attempt VALUES ($1, $2, $3, $4, $5, $6)', [
        attemptId, stationId, requestId, payloadHash, reason, eventId,
      ]);
      await client.query('INSERT INTO audit VALUES ($1, $2)', [
        attemptId, { station_id: stationId, action: 'SCAN', reason, request_id: requestId },
      ]);
      return { reason, event_id: eventId };
    }

    const verification = await agent.verifier.verify(token, factoryId, agent.policy);
    if (!verification.ok) return record(verification.reason);

    const verified = verification.token;
    const employee = verified.claims.sub;
    await client.query('SELECT pg_advisory_xact_lock(2, hashtext($1))', [employee]);
    const last = await client.query(
      'SELECT event_id, direction, occurred_at FROM attendance WHERE employee_ref = $1 ORDER BY occurred_at DESC LIMIT 1',
      [employee],
    );
    const reason = agent.verifier.recheck(verified, factoryId, agent.policy);
    if (reason) return record(reason);

    const now = agent.clock.read().nowSeconds * 1000;
    const duplicate = last.rows[0]?.direction === direction && now - last.rows[0].occurred_at.getTime() < 10_000;
    const redemption = await redemptions.consume(client, {
      token: verified, attemptId, occurredAt: new Date(now), outcome: duplicate ? 'DUPLICATE_IGNORED' : 'ACCEPTED',
    });
    if (redemption === 'REPLAY_DETECTED') return record(redemption);
    if (duplicate) return record('DUPLICATE_IGNORED', last.rows[0].event_id);

    const eventId = randomUUID();
    await client.query('INSERT INTO attendance VALUES ($1, $2, $3, $4)', [eventId, employee, direction, new Date(now)]);
    await client.query('INSERT INTO gate_command VALUES ($1)', [eventId]);
    await client.query('INSERT INTO sync_outbox VALUES ($1)', [eventId]);
    const result = await record('ACCEPTED', eventId);
    if (failBeforeCommit) throw new Error('fixture failure before commit');
    return result;
  });
}

async function counts() {
  const result = await pool.query(`
    SELECT (SELECT count(*)::int FROM attendance) AS attendance,
           (SELECT count(*)::int FROM gate_command) AS commands,
           (SELECT count(*)::int FROM sync_outbox) AS outbox,
           (SELECT count(*)::int FROM qr_redemption) AS redeemed
  `);
  return result.rows[0];
}

test('T02 bad signature and expired token produce audit without QR or attendance/gate effects', async () => {
  const agent = await qrFixture();
  const { token } = await agent.issuer.issue(employeeRef, factoryId);
  assert.equal((await scan(agent, 'station-in-a', 'scan-1', corruptSignature(token))).reason, 'QR_INVALID');
  agent.clock.advance(30);
  assert.equal((await scan(agent, 'station-in-a', 'scan-2', token)).reason, 'QR_EXPIRED');
  assert.deepEqual(await counts(), { attendance: 0, commands: 0, outbox: 0, redeemed: 0 });
  const result = await pool.query('SELECT entry FROM audit ORDER BY entry->>\'request_id\'');
  assert.deepEqual(result.rows.map(({ entry }) => entry), [
    { station_id: 'station-in-a', action: 'SCAN', reason: 'QR_INVALID', request_id: 'scan-1' },
    { station_id: 'station-in-a', action: 'SCAN', reason: 'QR_EXPIRED', request_id: 'scan-2' },
  ]);
});

test('T03 replay, T05 retry after expiry and request conflict are distinct', async () => {
  const agent = await qrFixture();
  const { token } = await agent.issuer.issue(employeeRef, factoryId);
  const first = await scan(agent, 'station-in-a', 'original', token);
  assert.equal(first.reason, 'ACCEPTED');
  assert.equal((await scan(agent, 'station-in-a', 'new-request', token)).reason, 'REPLAY_DETECTED');
  agent.clock.advance(30);
  assert.deepEqual(await scan(agent, 'station-in-a', 'original', token), first);
  assert.equal((await scan(agent, 'station-in-a', 'original', corruptSignature(token))).reason, 'REQUEST_CONFLICT');
  assert.equal((await scan(agent, 'station-in-b', 'original', token)).reason, 'QR_EXPIRED');
  assert.deepEqual(await counts(), { attendance: 1, commands: 1, outbox: 1, redeemed: 1 });
});

test('T04 simultaneous scans of one token at two stations commit one attendance and one command', async () => {
  const agent = await qrFixture();
  const { token } = await agent.issuer.issue(employeeRef, factoryId);
  const results = await Promise.all([
    scan(agent, 'station-in-a', 'a', token),
    scan(agent, 'station-in-b', 'b', token),
  ]);
  assert.deepEqual(results.map(({ reason }) => reason).sort(), ['ACCEPTED', 'REPLAY_DETECTED']);
  assert.deepEqual(await counts(), { attendance: 1, commands: 1, outbox: 1, redeemed: 1 });
});

test('T04 unique index resolves competing SQL inserts without app-side deduplication', async () => {
  const agent = await qrFixture();
  const { token } = await agent.issuer.issue(employeeRef, factoryId);
  const trusted = await agent.verifier.verify(token, factoryId, agent.policy);
  assert.equal(trusted.ok, true);
  const entry = () => ({
    token: trusted.token,
    attemptId: randomUUID(),
    occurredAt: new Date(agent.clock.nowSeconds * 1000),
    outcome: 'ACCEPTED',
  });

  const contender = await pool.connect();
  try {
    await contender.query('BEGIN');
    const waiter = await contender.query('SELECT pg_backend_pid() AS pid');
    let insertion;
    await transaction(async (first) => {
      const winner = await first.query('SELECT pg_backend_pid() AS pid');
      assert.equal(await redemptions.consume(first, entry()), 'CONSUMED');

      // Start the conflicting insert before the transaction above commits.
      insertion = redemptions.consume(contender, entry());
      insertion.catch(() => {});
      let blockers = [];
      for (let poll = 0; poll < 50 && blockers.length === 0; poll++) {
        const result = await pool.query('SELECT pg_blocking_pids($1) AS pids', [waiter.rows[0].pid]);
        blockers = result.rows[0].pids;
        if (!blockers.length) await wait(10);
      }
      assert.ok(blockers.includes(winner.rows[0].pid), 'competing insert waited on the uncommitted token');
    });
    assert.equal(await insertion, 'REPLAY_DETECTED');
    await contender.query('COMMIT');
  } catch (error) {
    await contender.query('ROLLBACK');
    throw error;
  } finally {
    contender.release();
  }
  assert.equal((await counts()).redeemed, 1);
});

test('T07 fresh token ignored by same-direction rule is consumed and cannot be reused later', async () => {
  const agent = await qrFixture();
  const first = await agent.issuer.issue(employeeRef, factoryId);
  const saved = await scan(agent, 'station-in-a', 'first', first.token);
  agent.clock.advance(5);
  const second = await agent.issuer.issue(employeeRef, factoryId);
  assert.deepEqual(await scan(agent, 'station-in-a', 'duplicate', second.token), {
    reason: 'DUPLICATE_IGNORED', event_id: saved.event_id,
  });
  agent.clock.advance(6);
  assert.equal((await scan(agent, 'station-in-b', 'replay', second.token)).reason, 'REPLAY_DETECTED');
  const outcomes = await pool.query('SELECT outcome FROM qr_redemption ORDER BY redeemed_at');
  assert.deepEqual(outcomes.rows.map(({ outcome }) => outcome), ['ACCEPTED', 'DUPLICATE_IGNORED']);
  assert.deepEqual(await counts(), { attendance: 1, commands: 1, outbox: 1, redeemed: 2 });
});

test('T08 IN, OUT, IN with fresh tokens yields three events', async () => {
  const agent = await qrFixture();
  for (const stationId of ['station-in-a', 'station-out', 'station-in-a']) {
    const { token } = await agent.issuer.issue(employeeRef, factoryId);
    assert.equal((await scan(agent, stationId, randomUUID(), token)).reason, 'ACCEPTED');
    agent.clock.advance(1);
  }
  const rows = await pool.query('SELECT direction FROM attendance ORDER BY occurred_at');
  assert.deepEqual(rows.rows.map(({ direction }) => direction), ['IN', 'OUT', 'IN']);
  assert.deepEqual(await counts(), { attendance: 3, commands: 3, outbox: 3, redeemed: 3 });
});

test('rollback before commit restores the token and rolls back all scan effects', async () => {
  const agent = await qrFixture();
  const { token } = await agent.issuer.issue(employeeRef, factoryId);
  await assert.rejects(scan(agent, 'station-in-a', 'retry-me', token, true), /fixture failure/);
  assert.deepEqual(await counts(), { attendance: 0, commands: 0, outbox: 0, redeemed: 0 });
  const attempts = await pool.query('SELECT count(*)::int AS count FROM attempt');
  assert.equal(attempts.rows[0].count, 0);
  assert.equal((await scan(agent, 'station-in-a', 'retry-me', token)).reason, 'ACCEPTED');
  assert.deepEqual(await counts(), { attendance: 1, commands: 1, outbox: 1, redeemed: 1 });
});
