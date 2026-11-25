import { randomUUID } from 'node:crypto';
import { json, Router } from 'express';
import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { SignJWT } from 'jose';
import { isEpochSecond, isReference, qrAlgorithm, qrTtlSeconds, qrType, qrVersion } from './profile.js';
import type { Clock } from './profile.js';

export type QrIssueResult = Readonly<{
  token: string;
  expires_at: string;
}>;

export interface QrIssuer {
  issue(employeeRef: string, factoryId: string): Promise<QrIssueResult>;
}

export class CentralQrIssuer implements QrIssuer {
  constructor(
    private readonly issuer: string,
    private readonly keyId: string,
    private readonly privateKey: CryptoKey,
    private readonly clock: Clock,
  ) {
    if (!issuer || issuer.length > 160 || !isReference(keyId)) {
      throw new TypeError('Invalid configured QR issuer or key id');
    }
    if (privateKey.type !== 'private' || privateKey.algorithm.name !== qrAlgorithm) {
      throw new TypeError('An Ed25519 private key is required on Central');
    }
  }

  async issue(employeeRef: string, factoryId: string): Promise<QrIssueResult> {
    if (!isReference(employeeRef) || !isReference(factoryId)) throw new TypeError('Invalid QR references');
    const time = this.clock.read();
    if (!time.trusted || !isEpochSecond(time.nowSeconds)) throw new Error('Central clock is unavailable');

    const expiresAt = time.nowSeconds + qrTtlSeconds;
    const token = await new SignJWT({ v: qrVersion })
      .setProtectedHeader({ alg: qrAlgorithm, typ: qrType, kid: this.keyId })
      .setIssuer(this.issuer)
      .setSubject(employeeRef)
      .setAudience(factoryId)
      .setJti(randomUUID())
      .setIssuedAt(time.nowSeconds)
      .setNotBefore(time.nowSeconds)
      .setExpirationTime(expiresAt)
      .sign(this.privateKey);

    return { token, expires_at: new Date(expiresAt * 1000).toISOString() };
  }
}

type QrIssueAudit = Readonly<{
  action: 'QR_TOKEN_ISSUE';
  outcome: 'ISSUED' | 'DENIED';
  actorRef: string;
  factoryId: string;
}>;

type QrIssueDependencies = {
  // Integrate with the trusted Central session. Never resolve identity from body or raw headers.
  authenticatedEmployee(request: Request): Promise<{ employeeRef: string } | null>;
  mayIssue(employeeRef: string, factoryId: string): Promise<boolean>;
  audit(entry: QrIssueAudit): Promise<void>;
  issuer: QrIssuer;
};

export function createQrIssueRouter(dependencies: QrIssueDependencies): Router {
  const router = Router();
  const handleError: ErrorRequestHandler = (error, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    if (error?.type === 'entity.parse.failed') {
      response.status(422).json({ reason_code: 'INVALID_QR_REQUEST' });
    } else if (error?.type === 'entity.too.large') {
      response.status(413).json({ reason_code: 'INVALID_QR_REQUEST' });
    } else if (error?.type === 'charset.unsupported' || error?.type === 'encoding.unsupported') {
      response.status(415).json({ reason_code: 'INVALID_QR_REQUEST' });
    } else {
      response.status(503).json({ reason_code: 'QR_ISSUE_UNAVAILABLE' });
    }
  };

  router.post(
    '/api/v1/me/qr-tokens',
    (request: Request, response: Response, next: NextFunction) => {
      response.set('Cache-Control', 'no-store');
      if (!request.is('application/json')) {
        response.status(415).json({ reason_code: 'INVALID_QR_REQUEST' });
        return;
      }
      next();
    },
    json({ limit: '2kb', inflate: false }),
    async (request: Request, response: Response) => {
      const employee = await dependencies.authenticatedEmployee(request);
      if (!employee) {
        response.status(401).json({ reason_code: 'AUTH_REQUIRED' });
        return;
      }

      const body: unknown = request.body;
      if (typeof body !== 'object' || body === null || Object.keys(body).length !== 1
        || !('factory_id' in body) || !isReference(body.factory_id)) {
        response.status(422).json({ reason_code: 'INVALID_QR_REQUEST' });
        return;
      }

      const factoryId = body.factory_id;
      const actorRef = employee.employeeRef;
      if (!await dependencies.mayIssue(actorRef, factoryId)) {
        await dependencies.audit({ action: 'QR_TOKEN_ISSUE', outcome: 'DENIED', actorRef, factoryId });
        response.status(403).json({ reason_code: 'FACTORY_ACCESS_DENIED' });
        return;
      }

      const result = await dependencies.issuer.issue(actorRef, factoryId);
      await dependencies.audit({ action: 'QR_TOKEN_ISSUE', outcome: 'ISSUED', actorRef, factoryId });
      response.status(201).json(result);
    },
    handleError,
  );
  return router;
}
