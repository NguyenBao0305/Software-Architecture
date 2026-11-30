export class ForbiddenScopeError extends Error {
  readonly code = 'FORBIDDEN_SCOPE';
  constructor(message: string) {
    super(message);
    this.name = 'ForbiddenScopeError';
  }
}

export class AuditSecretError extends Error {
  readonly code = 'AUDIT_SECRET_REJECTED';
  constructor(field: string) {
    super(`Audit không được chứa token ở trường ${field}`);
    this.name = 'AuditSecretError';
  }
}

export class AuditTransactionError extends Error {
  readonly code = 'AUDIT_OUTSIDE_TRANSACTION';
  constructor() {
    super('Audit chỉ được ghi trong transaction đang mở');
    this.name = 'AuditTransactionError';
  }
}
