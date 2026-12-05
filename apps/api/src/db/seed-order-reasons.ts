import { count } from 'drizzle-orm';

import { orderReasons } from '../modules/orders/schema.js';

import type { Database } from './database.js';
import type { LocalizedText, ReasonKind } from '@fnb/contract';

/** Reasons a new installation starts with (POS-24); the owner edits them on Admin (M3-29). */
export const DEFAULT_ORDER_REASONS: readonly {
  kind: ReasonKind;
  name: LocalizedText;
  returnsToStock?: boolean;
}[] = [
  { kind: 'void', name: { vi: 'Khách đổi ý', en: 'Customer changed their mind' } },
  { kind: 'void', name: { vi: 'Nhập nhầm món', en: 'Entered by mistake' } },
  { kind: 'void', name: { vi: 'Hết nguyên liệu', en: 'Out of ingredients' } },
  { kind: 'discount', name: { vi: 'Khách quen', en: 'Regular customer' } },
  { kind: 'discount', name: { vi: 'Nhân viên', en: 'Staff' } },
  { kind: 'discount', name: { vi: 'Món làm chậm', en: 'Slow service' } },
  { kind: 'refund', name: { vi: 'Món không đạt', en: 'Item not up to standard' } },
  { kind: 'refund', name: { vi: 'Làm sai món', en: 'Wrong item made' } },
  // D-68: the guest changed their mind, so what the kitchen had not made goes back to stock.
  {
    kind: 'refund',
    name: { vi: 'Khách huỷ sau khi trả tiền', en: 'Cancelled after payment' },
    returnsToStock: true,
  },
];

/** Adds the default reasons once: skipped as soon as the table has ever had a row. */
export async function seedOrderReasons(db: Database): Promise<void> {
  const [row] = await db.select({ total: count() }).from(orderReasons);
  if ((row?.total ?? 0) > 0) {
    return;
  }
  await db
    .insert(orderReasons)
    .values(DEFAULT_ORDER_REASONS.map((reason, index) => ({ ...reason, sortOrder: index })));
}
