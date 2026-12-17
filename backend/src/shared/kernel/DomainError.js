class DomainError extends Error {
  constructor(message, statusCode = 400, code = 'DOMAIN_ERROR') {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

class ValidationError extends DomainError {
  constructor(message, code = 'VALIDATION_ERROR') {
    super(message, 400, code);
  }
}

class UnauthorizedError extends DomainError {
  constructor(message = 'يجب تسجيل الدخول أولاً.', code = 'UNAUTHORIZED') {
    super(message, 401, code);
  }
}

class ForbiddenError extends DomainError {
  constructor(message = 'ليس لديك صلاحية تنفيذ هذا الإجراء.', code = 'FORBIDDEN') {
    super(message, 403, code);
  }
}

class NotFoundError extends DomainError {
  constructor(message = 'العنصر المطلوب غير موجود.', code = 'NOT_FOUND') {
    super(message, 404, code);
  }
}

class ConflictError extends DomainError {
  constructor(message, code = 'CONFLICT') {
    super(message, 409, code);
  }
}

class PolicyBlockedError extends DomainError {
  constructor(message, code = 'POLICY_BLOCKED') {
    super(message, 403, code);
  }
}

module.exports = {
  DomainError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
  PolicyBlockedError,
};
