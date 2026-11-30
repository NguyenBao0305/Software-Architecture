import { randomUUID } from 'node:crypto';
import { generateKeyPair, SignJWT } from 'jose';
import { AgentQrVerifier } from '@tmc/qr';
import { CentralQrIssuer } from '@tmc/qr/central';

export const demoEpoch = 1_796_000_000;
export const issuerId = 'urn:tmc:central';
export const factoryId = 'BINH_DUONG';
export const otherFactoryId = 'LONG_AN';
export const employeeRef = 'employee_test_01';

export class FakeClock {
  nowSeconds = demoEpoch;
  trusted = true;

  read() {
    return { nowSeconds: this.nowSeconds, trusted: this.trusted };
  }

  advance(seconds) {
    this.nowSeconds += seconds;
  }
}

export async function qrFixture() {
  const keys = await generateKeyPair('Ed25519');
  const clock = new FakeClock();
  return {
    clock,
    keys,
    issuer: new CentralQrIssuer(issuerId, 'central-test-1', keys.privateKey, clock),
    verifier: new AgentQrVerifier(issuerId, clock),
    policy: {
      factoryId,
      issuedAt: demoEpoch - 60,
      expiresAt: demoEpoch + (4 * 60 * 60) - 60,
      publicKeys: new Map([['central-test-1', keys.publicKey]]),
    },
  };
}

export function testClaims(overrides = {}) {
  return {
    iss: issuerId,
    sub: employeeRef,
    aud: factoryId,
    jti: randomUUID(),
    iat: demoEpoch,
    nbf: demoEpoch,
    exp: demoEpoch + 30,
    v: 1,
    ...overrides,
  };
}

export function signFixture(privateKey, claims = testClaims(), header = {}) {
  return new SignJWT(claims)
    .setProtectedHeader({
      alg: 'Ed25519', typ: 'tmc-attendance-qr+jwt', kid: 'central-test-1', ...header,
    })
    .sign(privateKey);
}

export function corruptSignature(token) {
  const [header, payload, signature] = token.split('.');
  const altered = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
  return [header, payload, altered].join('.');
}
