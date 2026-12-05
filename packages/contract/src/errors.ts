import { z } from 'zod';

/**
 * Stable business error codes returned by the API (plans/40-i18n-copy.md section 5).
 * The API never returns display text: clients translate `errors:<CODE>` from `@fnb/i18n`.
 * `scripts/check-i18n.mjs` fails when a code listed here has no translation.
 */
export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'PERMISSION_DENIED',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'TOKEN_EXPIRED',
  'BRANCH_REQUIRED',
  'BRANCH_CODE_TAKEN',
  'BRANCH_INACTIVE',
  'USERNAME_TAKEN',
  'CANNOT_MODIFY_SELF',
  'ROLE_ESCALATION',
  'LAST_OWNER',
  'INVALID_CREDENTIALS',
  'ACCOUNT_DISABLED',
  'ACCOUNT_LOCKED',
  'ACCOUNT_PROTECTED',
  'PIN_CHANGE_REQUIRED',
  'NOT_APPROVABLE',
  'APPROVAL_INVALID',
  'ROLE_LOCKED',
  'ROLE_IS_SYSTEM',
  'ROLE_NOT_SYSTEM',
  'ROLE_IN_USE',
  'DEVICE_INVALID',
  'DEVICE_REVOKED',
  'MEDIA_UNSUPPORTED',
  'MEDIA_TOO_LARGE',
  'CATEGORY_NOT_EMPTY',
  'SKU_TAKEN',
  'MODIFIER_GROUP_IN_USE',
  'DEVICE_SESSION_REQUIRED',
  'ORDER_LINE_INVALID',
  'ORDER_TOTAL_MISMATCH',
  'CALC_VERSION_MISMATCH',
  'PRICE_MISMATCH',
  'ORDER_NOT_EDITABLE',
  'INVOICE_NUMBER_TAKEN',
  'LIMIT_EXCEEDED',
  'OFFLINE_PERMISSION_VIOLATION',
  'ORDER_PAID',
  'ORDER_NOT_VOIDABLE',
  'ITEM_NOT_VOIDABLE',
  'CASH_SESSION_REQUIRED',
  'PAYMENT_METHOD_UNAVAILABLE',
  'PAYMENT_EXCEEDS_DUE',
  'CASH_TENDERED_TOO_LOW',
  'PAYMENT_ROUNDING_MISMATCH',
  'ORDER_NOT_PAYABLE',
  'ORDER_NOT_IN_KITCHEN',
  'TICKET_NOT_OPEN',
  'TICKET_NOT_DONE',
  'NOTHING_TO_REFUND',
  'REFUND_EXCEEDS_PAID',
  'REFUND_QUANTITY_INVALID',
  'REFUND_AFTER_REJECT',
  'DEVICE_HAS_NO_DRAWER',
  'CASH_SESSION_ALREADY_OPEN',
  'CASH_SESSION_NOT_OPEN',
  'CASH_SESSION_APPROVED',
  'CASH_SESSION_HAS_UNPAID_ORDERS',
  'CASH_DIFFERENCE_NOTE_REQUIRED',
  'CASH_FLAGGED_REFUNDS_NOTE_REQUIRED',
  'CASH_SESSION_NOT_APPROVABLE',
  'CASH_ACCOUNT_INACTIVE',
  'CASH_CATEGORY_MISMATCH',
  'CASH_CATEGORY_SYSTEM',
  'CASH_ENTRY_NOT_VOIDABLE',
  'SYNC_SEQ_GAP',
  'SYNC_BUSY',
  'SYNC_UNKNOWN_COMMAND',
  'SYNC_SEQ_CONFLICT',
  'SYNC_CLOCK_SKEW',
  'INVOICE_NUMBER_INVALID',
  'INTERNAL_ERROR',
  'INGREDIENT_CODE_TAKEN',
  'INGREDIENT_GROUP_IN_USE',
  'INGREDIENT_INACTIVE',
  'RECIPE_TARGET_INVALID',
  'SUPPLIER_INACTIVE',
  'STOCK_DOCUMENT_NOT_DRAFT',
  'STOCK_DOCUMENT_NOT_COMPLETED',
  'STOCK_DOCUMENT_ALREADY_REVERSED',
  'STOCK_DOCUMENT_EMPTY',
  'GOODS_RECEIPT_ALREADY_PAID',
  'INGREDIENT_UNIT_INVALID',
  'REFUND_NOT_RETURNABLE',
  'STOCK_COUNT_CLOSED',
  'STOCK_COUNT_EMPTY',
  'STOCK_COUNT_ITEM_INVALID',
  'IMPORT_FILE_INVALID',
  'IMPORT_FILE_TOO_LARGE',
] as const;

/** Schema of a business error code. */
export const errorCodeSchema = z.enum(ERROR_CODES);

/** A business error code. */
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** One failed validation rule: where it failed and which rule, never a sentence. */
export const validationIssueSchema = z.object({
  /** Path of the field, for example `items.0.quantity`. */
  path: z.string(),
  /** Rule that failed, for example `too_small` or `invalid_format`. */
  rule: z.string(),
});

/** One failed validation rule. */
export type ValidationIssue = z.infer<typeof validationIssueSchema>;

/** Body of every error response. */
export const apiErrorSchema = z.object({
  error: z.object({
    // A newer API may send a code this client does not know yet; it then shows the generic message.
    code: z.string(),
    /** Values for the translated message, for example `{ requiredPermission: 'user.manage' }`. */
    params: z.record(z.string(), z.unknown()).optional(),
    /** Present on `VALIDATION_FAILED`. */
    issues: z.array(validationIssueSchema).optional(),
    /** Id to quote when reporting a problem; the same id is in the server log. */
    requestId: z.string().optional(),
  }),
});

/** Body of every error response. */
export type ApiError = z.infer<typeof apiErrorSchema>;
