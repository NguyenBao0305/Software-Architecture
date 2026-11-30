const SENSITIVE_KEYS = new Set([
  'qr_token',
  'token',
  'access_token',
  'password',
  'authorization',
  'cookie',
  'x-station-key',
  'station_key',
  'stationkey',
  'secret',
  'dev_key',
  'devkey',
]);

const JWT_PATTERN = /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}$/;

export const REDACTED = '[REDACTED]';

export function isJwtCompact(value: string): boolean {
  return JWT_PATTERN.test(value);
}

export function redact<T>(value: T): T {
  return redactValue(value) as T;
}

function redactValue(value: unknown): unknown {
  if (typeof value === 'string') return isJwtCompact(value) ? REDACTED : value;
  if (Array.isArray(value)) return value.map((item) => redactValue(item));
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value)) {
      output[key] = SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : redactValue(inner);
    }
    return output;
  }
  return value;
}

export function createRedactingLogger(write: (line: string) => void): {
  info(event: unknown): void;
} {
  return {
    info(event: unknown) {
      write(JSON.stringify(redact(event)));
    },
  };
}
