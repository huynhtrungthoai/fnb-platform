const POSTGRES_UNIQUE_VIOLATION = '23505';
const POSTGRES_FOREIGN_KEY_VIOLATION = '23503';

/** Postgres error code of a failed query; drizzle wraps the driver error in `cause`. */
function hasPostgresCode(error: unknown, code: string): boolean {
  const candidates = [error, error instanceof Error ? error.cause : undefined];
  return candidates.some(
    (candidate) =>
      typeof candidate === 'object' &&
      candidate !== null &&
      'code' in candidate &&
      candidate.code === code,
  );
}

/** True when a query failed on a unique constraint. */
export function isUniqueViolation(error: unknown): boolean {
  return hasPostgresCode(error, POSTGRES_UNIQUE_VIOLATION);
}

/** True when a query referenced a row that does not exist. */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasPostgresCode(error, POSTGRES_FOREIGN_KEY_VIOLATION);
}
