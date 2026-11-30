export const qrAlgorithm = 'Ed25519';
export const qrType = 'tmc-attendance-qr+jwt';
export const qrVersion = 1;
export const qrTtlSeconds = 30;
export const maxPolicyLifetimeSeconds = 4 * 60 * 60;

export type Clock = {
  read(): { nowSeconds: number; trusted: boolean };
};

export type QrClaims = Readonly<{
  iss: string;
  sub: string;
  aud: string;
  jti: string;
  iat: number;
  nbf: number;
  exp: number;
  v: typeof qrVersion;
}>;

export function isReference(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(value);
}

export function isEpochSecond(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
