import type { DemoDirectory } from './demo-directory.ts';
import type { SessionService } from './session-service.ts';
import type { QrIssueAuditEvent } from './audit-writer.ts';

export interface HeaderReader {
  header(name: string): string | undefined;
}

/**
 * Ba dependency mà `createQrIssueRouter` của TV4 yêu cầu.
 * Danh tính lấy từ phiên, không lấy `employee_id` trong body.
 * Nhân viên `INACTIVE` không được cấp QR.
 */
export function createQrIssueAuth(deps: {
  sessions: SessionService;
  directory: DemoDirectory;
  audit: (entry: QrIssueAuditEvent) => Promise<void>;
}): {
  authenticatedEmployee(request: HeaderReader): Promise<{ employeeRef: string } | null>;
  mayIssue(employeeRef: string, factoryId: string): Promise<boolean>;
  audit(entry: QrIssueAuditEvent): Promise<void>;
} {
  return {
    async authenticatedEmployee(request) {
      const actor = deps.sessions.actorFromAuthorization(request.header('authorization'));
      if (!actor?.employeeId) return null;
      return { employeeRef: actor.employeeId };
    },
    async mayIssue(employeeRef, factoryId) {
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(factoryId)) return false;
      const user = deps.directory.findByEmployeeId(employeeRef);
      if (!user || user.employmentStatus !== 'ACTIVE') return false;
      return user.allowedFactories.includes(factoryId);
    },
    audit: (entry) => deps.audit(entry),
  };
}
