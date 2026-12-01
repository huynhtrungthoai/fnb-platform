import { sql } from 'drizzle-orm';

import type { AnyColumn, SQL } from 'drizzle-orm';

/** Escapes `%`, `_` and `\` so a search term matches literally inside a LIKE pattern. */
export const escapeLike = (term: string): string => term.replace(/[\\%_]/g, (char) => `\\${char}`);

/**
 * True when a `name_search` column (accent-free, lower-case, both languages; 40 section 4.1)
 * contains the term. The term goes through the same `fnb_search_text` as the column, so
 * "pho mai", "Phô Mai" and "PHO MAI" all match "Hotdog phô mai".
 */
export function matchesNameSearch(column: AnyColumn, term: string): SQL {
  return sql`${column} like '%' || fnb_search_text(jsonb_build_object('vi', ${escapeLike(term)}::text)) || '%'`;
}
