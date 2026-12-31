import {
  isPlainObject,
  type ApiErrorBody,
  type ErrorCode,
} from '../../shared/contracts.js';

export const ERROR_STATUS_CODES: Readonly<Record<ErrorCode, number>> = Object.freeze({
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  gone: 410,
  payload_too_large: 413,
  unprocessable_entity: 422,
  rate_limited: 429,
  sample_cleaning: 503,
  service_unavailable: 503,
});

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly action: string;
  readonly retryAt: string | undefined;

  constructor(code: ErrorCode, message: string, action: string, retryAt?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = ERROR_STATUS_CODES[code];
    this.action = action;
    this.retryAt = retryAt;
  }

  toBody(): ApiErrorBody {
    return {
      code: this.code,
      message: this.message,
      action: this.action,
      ...(this.retryAt ? { retryAt: this.retryAt } : {}),
    };
  }
}

export function assertExactKeys(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new ApiError('bad_request', 'Request body must be a JSON object.', 'Send a valid JSON object.');
  }
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(value)) {
    if (!allowedSet.has(key)) {
      throw new ApiError('bad_request', `Unexpected field "${key}".`, 'Remove unsupported fields and retry.');
    }
  }
  return value;
}
