import { AppError } from '../errors/app-error.js';

import type { ValidationIssue } from '@fnb/contract';
import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/**
 * Converts Zod issues to `{ path, rule }` pairs: where it failed and which rule, never a sentence.
 * A custom refinement names its rule in `params.rule` (for example `required`); otherwise the
 * Zod issue code is the rule.
 */
export function toValidationIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((issue) => {
    const rule: unknown = issue.code === 'custom' ? issue.params?.rule : undefined;
    return { path: issue.path.join('.'), rule: typeof rule === 'string' ? rule : issue.code };
  });
}

/**
 * Parses one request part (body, query or a route parameter) with a Zod schema (D-10).
 * The handler receives the parsed value, so defaults and coercions of the schema apply.
 */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new AppError('VALIDATION_FAILED', 'Request validation failed', {
        issues: toValidationIssues(result.error),
      });
    }
    return result.data;
  }
}
