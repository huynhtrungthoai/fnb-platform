/** How long a command waits before it is sent again after a system error (SYNC-04). */
export interface RetryPolicy {
  /** Wait after the first failure. */
  baseDelayMs: number;
  /** Longest wait; the delay doubles up to it. */
  maxDelayMs: number;
}

/** 2 s, 4 s, 8 s … up to 5 minutes. System errors are retried without limit: sales happened. */
export const DEFAULT_RETRY_POLICY: RetryPolicy = { baseDelayMs: 2_000, maxDelayMs: 300_000 };

/**
 * Delay before attempt `attempts + 1`: exponential, capped, with "equal jitter" (half fixed,
 * half random) so many devices coming back online do not retry at the same instant.
 * @param random Returns a number in [0, 1); tests pass a fixed one.
 */
export function getRetryDelay(
  attempts: number,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY,
  random: () => number = Math.random,
): number {
  const exponent = Math.max(attempts - 1, 0);
  const delay = Math.min(policy.baseDelayMs * 2 ** Math.min(exponent, 30), policy.maxDelayMs);
  const half = delay / 2;
  return Math.round(half + half * Math.min(Math.max(random(), 0), 1));
}
