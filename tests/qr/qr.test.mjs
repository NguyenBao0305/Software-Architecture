import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { decodeJwt, generateKeyPair } from 'jose';
import { createQrIssueRouter } from '@tmc/qr/central';
import {
  corruptSignature,
  demoEpoch,
  employeeRef,
  factoryId,
  otherFactoryId,
  qrFixture,
  signFixture,
  testClaims,
} from './qr-fixtures.mjs';

test('issuer creates distinct 30-second tokens for refresh with minimal claims', async () => {
  const { issuer, verifier, policy, clock } = await qrFixture();
  const first = await issuer.issue(employeeRef, factoryId);
  clock.advance(5);
  const second = await issuer.issue(employeeRef, factoryId);
  const firstClaims = decodeJwt(first.token);
  const secondClaims = decodeJwt(second.token);
  assert.deepEqual(Object.keys(firstClaims).sort(), ['aud', 'exp', 'iat', 'iss', 'jti', 'nbf', 'sub', 'v']);
  assert.equal(firstClaims.exp - firstClaims.iat, 30);
  assert.equal(Date.parse(first.expires_at) / 1000, firstClaims.exp);
  assert.notEqual(firstClaims.jti, secondClaims.jti);
  assert.equal((await verifier.verify(first.token, factoryId, policy)).ok, true);
  assert.equal((await verifier.verify(second.token, factoryId, policy)).ok, true);
});

test('T02 rejects forged, malformed and out-of-scope tokens', async (context) => {
  const { issuer, verifier, policy, keys } = await qrFixture();
  const original = await issuer.issue(employeeRef, factoryId);
  const [header, , signature] = original.token.split('.');
  const tamperedBody = Buffer.from(JSON.stringify(testClaims({ sub: 'another_employee' }))).toString('base64url');
  const attacker = await generateKeyPair('Ed25519');
  const badAlgorithmHeader = Buffer.from(JSON.stringify({
    alg: 'none', typ: 'tmc-attendance-qr+jwt', kid: 'central-test-1',
  })).toString('base64url');
  const cases = [
    ['garbage', 'invalid-qr', 'QR_INVALID'],
    ['oversized', 'a'.repeat(2049), 'QR_INVALID'],
    ['signature changed', corruptSignature(original.token), 'QR_INVALID'],
    ['claims changed', [header, tamperedBody, signature].join('.'), 'QR_INVALID'],
    ['wrong signature key with expected kid', await signFixture(attacker.privateKey), 'QR_INVALID'],
    ['wrong issuer', await signFixture(keys.privateKey, testClaims({ iss: 'other' })), 'QR_INVALID'],
    ['wrong audience', (await issuer.issue(employeeRef, otherFactoryId)).token, 'QR_WRONG_FACTORY'],
    ['untrusted kid', await signFixture(keys.privateKey, testClaims(), { kid: 'unknown' }), 'QR_KEY_UNTRUSTED'],
    ['wrong type', await signFixture(keys.privateKey, testClaims(), { typ: 'at+jwt' }), 'QR_INVALID'],
    ['unexpected JOSE key reference', await signFixture(keys.privateKey, testClaims(), { jku: 'https://example.invalid/keys' }), 'QR_INVALID'],
    ['algorithm substitution', [badAlgorithmHeader, tamperedBody, signature].join('.'), 'QR_INVALID'],
    ['unsupported version', await signFixture(keys.privateKey, testClaims({ v: 0 })), 'QR_INVALID'],
    ['long lifetime', await signFixture(keys.privateKey, testClaims({ exp: demoEpoch + 86_400 })), 'QR_INVALID'],
    ['future nbf', await signFixture(keys.privateKey, testClaims({
      iat: demoEpoch + 1, nbf: demoEpoch + 1, exp: demoEpoch + 31,
    })), 'QR_NOT_YET_VALID'],
  ];
  for (const [label, token, reason] of cases) {
    await context.test(label, async () => {
      assert.deepEqual(await verifier.verify(token, factoryId, policy), { ok: false, reason });
    });
  }
});

test('T15 stops exactly at token and policy expiry and rejects an untrusted clock', async () => {
  const { issuer, verifier, policy, clock, keys } = await qrFixture();
  const { token } = await issuer.issue(employeeRef, factoryId);
  clock.advance(29);
  const accepted = await verifier.verify(token, factoryId, policy);
  assert.equal(accepted.ok, true);
  clock.advance(1);
  assert.equal(verifier.recheck(accepted.token, factoryId, policy), 'QR_EXPIRED');
  assert.deepEqual(await verifier.verify(token, factoryId, policy), { ok: false, reason: 'QR_EXPIRED' });

  const fresh = await issuer.issue(employeeRef, factoryId);
  const cutoff = { ...policy, expiresAt: clock.nowSeconds + 1 };
  assert.equal((await verifier.verify(fresh.token, factoryId, cutoff)).ok, true);
  clock.advance(1);
  assert.deepEqual(await verifier.verify(fresh.token, factoryId, cutoff), { ok: false, reason: 'POLICY_UNAVAILABLE' });
  clock.advance(1);
  assert.deepEqual(await verifier.verify(fresh.token, factoryId, cutoff), { ok: false, reason: 'POLICY_UNAVAILABLE' });
  const overstated = { ...policy, expiresAt: policy.issuedAt + 14401 };
  assert.deepEqual(await verifier.verify(fresh.token, factoryId, overstated), { ok: false, reason: 'POLICY_UNAVAILABLE' });
  const beforeRemoval = await verifier.verify(fresh.token, factoryId, policy);
  assert.equal(beforeRemoval.ok, true);
  const removedKey = { ...policy, publicKeys: new Map() };
  assert.equal(verifier.recheck(beforeRemoval.token, factoryId, removedKey), 'QR_KEY_UNTRUSTED');
  assert.deepEqual(await verifier.verify(fresh.token, factoryId, removedKey), { ok: false, reason: 'QR_KEY_UNTRUSTED' });
  const privateKey = { ...policy, publicKeys: new Map([['central-test-1', keys.privateKey]]) };
  assert.deepEqual(await verifier.verify(fresh.token, factoryId, privateKey), { ok: false, reason: 'QR_KEY_UNTRUSTED' });
  clock.trusted = false;
  assert.deepEqual(await verifier.verify(fresh.token, factoryId, policy), { ok: false, reason: 'CLOCK_UNTRUSTED' });
  await assert.rejects(issuer.issue(employeeRef, factoryId), /clock is unavailable/);
});

test('T16 old 24-hour codes and expired cached QR cannot be used as offline fallback', async () => {
  const { issuer, verifier, policy, clock, keys } = await qrFixture();
  const { token } = await issuer.issue(employeeRef, factoryId);
  const legacy = await signFixture(keys.privateKey, testClaims({ exp: demoEpoch + 86400 }), { typ: 'JWT' });

  assert.equal((await verifier.verify(token, factoryId, policy)).ok, true);
  clock.advance(30);
  assert.deepEqual(await verifier.verify(token, factoryId, policy), { ok: false, reason: 'QR_EXPIRED' });
  assert.deepEqual(await verifier.verify(legacy, factoryId, policy), { ok: false, reason: 'QR_INVALID' });
});

test('POST route binds the employee to the authenticated session and keeps token out of audit/cache', async (context) => {
  const { issuer, verifier, policy } = await qrFixture();
  const audit = [];
  let session = null;
  let failAudit = false;
  let issuanceCount = 0;
  const app = express();
  app.use(createQrIssueRouter({
    authenticatedEmployee: async () => session,
    mayIssue: async (actor, factory) => actor === employeeRef && factory === factoryId,
    audit: async (entry) => {
      if (failAudit) throw new Error('audit unavailable');
      audit.push(entry);
    },
    issuer: { issue: async (...args) => {
      issuanceCount++;
      return issuer.issue(...args);
    } },
  }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  context.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1/me';
  const post = (body) => fetch(base + '/qr-tokens', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });

  const input = JSON.stringify({ factory_id: factoryId });
  const unauthenticated = await post(input);
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.headers.get('cache-control'), 'no-store');
  session = { employeeRef };
  assert.equal((await post(JSON.stringify({ factory_id: factoryId, employee_id: 'someone_else' }))).status, 422);
  assert.equal((await post(JSON.stringify({ factory_id: otherFactoryId }))).status, 403);
  assert.equal((await post('{')).status, 422);
  const wrongType = await fetch(base + '/qr-tokens', { method: 'POST', body: input });
  assert.equal(wrongType.status, 415);
  assert.equal((await post(JSON.stringify({ factory_id: 'x'.repeat(2048) }))).status, 413);
  assert.equal((await fetch(base + '/qr-tokens')).status, 404);
  assert.equal((await fetch(base + '/qr')).status, 404);
  assert.equal(issuanceCount, 0);

  const issued = await post(input);
  assert.equal(issued.status, 201);
  assert.equal(issued.headers.get('cache-control'), 'no-store');
  const result = await issued.json();
  assert.equal(decodeJwt(result.token).sub, employeeRef);
  assert.equal((await verifier.verify(result.token, factoryId, policy)).ok, true);
  assert.equal(issuanceCount, 1);
  assert.deepEqual(audit, [
    { action: 'QR_TOKEN_ISSUE', outcome: 'DENIED', actorRef: employeeRef, factoryId: otherFactoryId },
    { action: 'QR_TOKEN_ISSUE', outcome: 'ISSUED', actorRef: employeeRef, factoryId },
  ]);

  failAudit = true;
  const unavailable = await post(input);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { reason_code: 'QR_ISSUE_UNAVAILABLE' });
});
