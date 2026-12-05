import type { ErrorCode, ValidationIssue } from '@fnb/contract';

/**
 * HTTP status of each business error code. Typed as a full record so a new code in
 * `@fnb/contract` does not compile until it has a status here.
 */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  PERMISSION_DENIED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  TOKEN_EXPIRED: 401,
  BRANCH_REQUIRED: 400,
  BRANCH_CODE_TAKEN: 409,
  BRANCH_INACTIVE: 409,
  USERNAME_TAKEN: 409,
  CANNOT_MODIFY_SELF: 409,
  ROLE_ESCALATION: 403,
  LAST_OWNER: 409,
  INVALID_CREDENTIALS: 401,
  ACCOUNT_DISABLED: 403,
  ACCOUNT_LOCKED: 423,
  ACCOUNT_PROTECTED: 403,
  PIN_CHANGE_REQUIRED: 403,
  NOT_APPROVABLE: 400,
  APPROVAL_INVALID: 403,
  ROLE_LOCKED: 409,
  ROLE_IS_SYSTEM: 409,
  ROLE_NOT_SYSTEM: 409,
  ROLE_IN_USE: 409,
  DEVICE_INVALID: 401,
  DEVICE_REVOKED: 401,
  MEDIA_UNSUPPORTED: 415,
  MEDIA_TOO_LARGE: 413,
  CATEGORY_NOT_EMPTY: 409,
  SKU_TAKEN: 409,
  MODIFIER_GROUP_IN_USE: 409,
  DEVICE_SESSION_REQUIRED: 403,
  ORDER_LINE_INVALID: 400,
  ORDER_TOTAL_MISMATCH: 409,
  CALC_VERSION_MISMATCH: 409,
  PRICE_MISMATCH: 409,
  ORDER_NOT_EDITABLE: 409,
  INVOICE_NUMBER_TAKEN: 409,
  LIMIT_EXCEEDED: 403,
  OFFLINE_PERMISSION_VIOLATION: 403,
  ORDER_PAID: 409,
  ORDER_NOT_VOIDABLE: 409,
  ITEM_NOT_VOIDABLE: 409,
  CASH_SESSION_REQUIRED: 409,
  PAYMENT_METHOD_UNAVAILABLE: 409,
  PAYMENT_EXCEEDS_DUE: 409,
  CASH_TENDERED_TOO_LOW: 400,
  PAYMENT_ROUNDING_MISMATCH: 409,
  ORDER_NOT_PAYABLE: 409,
  ORDER_NOT_IN_KITCHEN: 409,
  TICKET_NOT_OPEN: 409,
  TICKET_NOT_DONE: 409,
  NOTHING_TO_REFUND: 409,
  REFUND_EXCEEDS_PAID: 409,
  REFUND_QUANTITY_INVALID: 409,
  REFUND_AFTER_REJECT: 409,
  DEVICE_HAS_NO_DRAWER: 409,
  CASH_SESSION_ALREADY_OPEN: 409,
  CASH_SESSION_NOT_OPEN: 409,
  CASH_SESSION_APPROVED: 409,
  CASH_SESSION_HAS_UNPAID_ORDERS: 409,
  CASH_DIFFERENCE_NOTE_REQUIRED: 400,
  CASH_FLAGGED_REFUNDS_NOTE_REQUIRED: 400,
  CASH_SESSION_NOT_APPROVABLE: 409,
  CASH_ACCOUNT_INACTIVE: 409,
  CASH_CATEGORY_MISMATCH: 400,
  CASH_CATEGORY_SYSTEM: 409,
  CASH_ENTRY_NOT_VOIDABLE: 409,
  SYNC_SEQ_GAP: 409,
  SYNC_BUSY: 409,
  SYNC_UNKNOWN_COMMAND: 400,
  SYNC_SEQ_CONFLICT: 409,
  SYNC_CLOCK_SKEW: 409,
  INVOICE_NUMBER_INVALID: 400,
  INTERNAL_ERROR: 500,
  INGREDIENT_CODE_TAKEN: 409,
  INGREDIENT_GROUP_IN_USE: 409,
  INGREDIENT_INACTIVE: 409,
  RECIPE_TARGET_INVALID: 400,
  SUPPLIER_INACTIVE: 409,
  STOCK_DOCUMENT_NOT_DRAFT: 409,
  STOCK_DOCUMENT_NOT_COMPLETED: 409,
  STOCK_DOCUMENT_ALREADY_REVERSED: 409,
  STOCK_DOCUMENT_EMPTY: 400,
  GOODS_RECEIPT_ALREADY_PAID: 409,
  INGREDIENT_UNIT_INVALID: 400,
  REFUND_NOT_RETURNABLE: 409,
  STOCK_COUNT_CLOSED: 409,
  STOCK_COUNT_EMPTY: 400,
  STOCK_COUNT_ITEM_INVALID: 400,
  IMPORT_FILE_INVALID: 400,
  IMPORT_FILE_TOO_LARGE: 413,
};

/** Extra facts of an error. `params` reaches the client; `cause` only reaches the log. */
export interface AppErrorOptions {
  params?: Record<string, unknown>;
  issues?: ValidationIssue[];
  cause?: unknown;
}

/**
 * A business error with a stable code. Services throw this; the exception filter turns it
 * into the error body. The message is for logs and developers, never shown to users.
 */
export class AppError extends Error {
  readonly status: number;
  readonly params?: Record<string, unknown>;
  readonly issues?: ValidationIssue[];

  constructor(
    readonly code: ErrorCode,
    message?: string,
    options: AppErrorOptions = {},
  ) {
    super(message ?? code, { cause: options.cause });
    this.name = 'AppError';
    this.status = ERROR_STATUS[code];
    this.params = options.params;
    this.issues = options.issues;
  }
}

/** The usual "row does not exist (or is not visible to this caller)" error. */
export const notFound = (entity: string, id?: string): AppError =>
  new AppError('NOT_FOUND', `${entity} not found`, { params: { entity, ...(id ? { id } : {}) } });
