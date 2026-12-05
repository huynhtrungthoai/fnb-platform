/**
 * Every table of the API, re-exported for the typed Drizzle client.
 * Each module owns its tables in `src/modules/<domain>/schema.ts` and only that module writes them.
 */
export * from '../modules/audit/schema.js';
export * from '../modules/auth/schema.js';
export * from '../modules/branches/schema.js';
export * from '../modules/cash/schema.js';
export * from '../modules/catalog/schema.js';
export * from '../modules/devices/schema.js';
export * from '../modules/inventory/schema.js';
export * from '../modules/kitchen/schema.js';
export * from '../modules/media/schema.js';
export * from '../modules/notifications/schema.js';
export * from '../modules/orders/schema.js';
export * from '../modules/payments/schema.js';
export * from '../modules/rbac/schema.js';
export * from '../modules/sync/schema.js';
export * from '../modules/system/schema.js';
export * from '../modules/users/schema.js';
