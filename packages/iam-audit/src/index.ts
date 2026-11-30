export { sha256Hex } from './hash.ts';
export { ForbiddenScopeError, AuditSecretError, AuditTransactionError } from './errors.ts';
export {
  DEMO_PASSWORD,
  DEMO_USERS,
  DEMO_STATIONS,
  DEMO_AGENTS,
  FACTORY_NAMES,
  DemoDirectory,
} from './demo-directory.ts';
export { SessionService } from './session-service.ts';
export type { LoginResult, MeResponse } from './session-service.ts';
export { DeviceCredentialService } from './device-credential.ts';
export type { StationPrincipal, AgentPrincipal } from './device-credential.ts';
export { authorizeAttendanceRead } from './scope.ts';
export type { AttendanceReadScope, AttendanceReadRequest } from './scope.ts';
export { redact, createRedactingLogger, isJwtCompact, REDACTED } from './audit-redaction.ts';
export { AuditUnitOfWork, assertAuditEntrySafe, qrIssueToAuditEntry } from './audit-writer.ts';
export type { AuditEntry, AuditWriterPort, QrIssueAuditEvent } from './audit-writer.ts';
export { SqliteAuditUnit, AUDIT_ENTRIES_DDL, openMemoryAuditDatabase } from './audit-sqlite.ts';
export { AuditQueryService, factoriesOfAuditEntry } from './audit-query.ts';
export type { AuditPage, AuditQuery } from './audit-query.ts';
export { createQrIssueAuth } from './qr-issue-auth.ts';
export type { HeaderReader } from './qr-issue-auth.ts';
export { OidcAuthenticator } from './oidc-authenticator.ts';
export { handleDevLogin, handleDevLogout, handleMe, handleAuditQuery, handleAttendanceScope } from './http-handlers.ts';
export type { HttpResult } from './http-handlers.ts';
