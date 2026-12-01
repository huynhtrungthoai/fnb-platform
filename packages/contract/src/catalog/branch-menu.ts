import { z } from 'zod';

import { priceSchema } from './products.js';

/**
 * A sold-out mark (MENU-24, 32). `until` is the start of the next business day, after which the
 * item sells again by itself, or null when it waits to be reopened by hand.
 */
export const soldOutSchema = z.object({
  since: z.iso.datetime(),
  until: z.iso.datetime().nullable(),
});

/** A sold-out mark. */
export type SoldOut = z.infer<typeof soldOutSchema>;

/** How one branch sells a product, when it differs from the shared menu. */
export const branchProductSettingSchema = z.object({
  productId: z.uuid(),
  /** False: not sold at this branch (MENU-30). */
  isEnabled: z.boolean(),
  /** Branch price; null uses the shared price (MENU-31). */
  price: priceSchema.nullable(),
  /** Set only while sold out now. */
  soldOut: soldOutSchema.nullable(),
});

/** How one branch sells a product. */
export type BranchProductSetting = z.infer<typeof branchProductSettingSchema>;

/** Branch price of a variant. */
export const branchVariantSettingSchema = z.object({
  variantId: z.uuid(),
  price: priceSchema,
});

/** How one branch sells a modifier option, when it differs from the shared menu. */
export const branchModifierSettingSchema = z.object({
  modifierId: z.uuid(),
  price: priceSchema.nullable(),
  soldOut: soldOutSchema.nullable(),
});

/**
 * What a branch does differently from the shared menu (TD3). Items not listed sell with the
 * shared settings: enabled, shared price, available.
 */
export const branchMenuSchema = z.object({
  branchId: z.uuid(),
  products: z.array(branchProductSettingSchema),
  variants: z.array(branchVariantSettingSchema),
  modifiers: z.array(branchModifierSettingSchema),
});

/** What a branch does differently from the shared menu. */
export type BranchMenu = z.infer<typeof branchMenuSchema>;

const MAX_ITEMS = 1000;

/**
 * Body of `PATCH /branches/:branchId/menu` (MENU-30, 31): only the items that change.
 * `price: null` removes the branch price, so the shared one applies again.
 */
export const updateBranchMenuSchema = z.object({
  products: z
    .array(
      z.object({
        productId: z.uuid(),
        price: priceSchema.nullable().optional(),
        isEnabled: z.boolean().optional(),
      }),
    )
    .max(MAX_ITEMS)
    .default([]),
  variants: z
    .array(z.object({ variantId: z.uuid(), price: priceSchema.nullable() }))
    .max(MAX_ITEMS)
    .default([]),
  modifiers: z
    .array(z.object({ modifierId: z.uuid(), price: priceSchema.nullable() }))
    .max(MAX_ITEMS)
    .default([]),
});

/** Body of `PATCH /branches/:branchId/menu`. */
export type UpdateBranchMenu = z.infer<typeof updateBranchMenuSchema>;

const itemIdsSchema = z.object({
  productIds: z.array(z.uuid()).max(MAX_ITEMS).default([]),
  modifierIds: z.array(z.uuid()).max(MAX_ITEMS).default([]),
});

const hasItems = (value: { productIds: string[]; modifierIds: string[] }): boolean =>
  value.productIds.length + value.modifierIds.length > 0;

/**
 * Body of `POST /branches/:branchId/menu/sold-out` (MENU-24, 32). By default the mark ends at
 * the start of the next business day; `manual` keeps it until reopened.
 */
export const markSoldOutSchema = itemIdsSchema
  .extend({ until: z.enum(['next_business_day', 'manual']).default('next_business_day') })
  .refine(hasItems, { path: ['productIds'], params: { rule: 'required' } });

/** Body of `POST /branches/:branchId/menu/sold-out`. */
export type MarkSoldOut = z.infer<typeof markSoldOutSchema>;

/** Body of `POST /branches/:branchId/menu/back-in-stock`. */
export const markBackInStockSchema = itemIdsSchema.refine(hasItems, {
  path: ['productIds'],
  params: { rule: 'required' },
});

/** Body of `POST /branches/:branchId/menu/back-in-stock`. */
export type MarkBackInStock = z.infer<typeof markBackInStockSchema>;

/** True while a sold-out mark is in force at `now`. */
export function isSoldOutAt(
  mark: { soldOutAt: Date | null; soldOutUntil: Date | null },
  now: Date,
): boolean {
  return mark.soldOutAt !== null && (mark.soldOutUntil === null || mark.soldOutUntil > now);
}

/**
 * Body of `POST /branches/:branchId/menu/copy` (MENU-33): replaces the branch's prices and/or
 * selling switches with those of another branch. Sold-out marks are never copied: they describe
 * the day at one branch.
 */
export const copyBranchMenuSchema = z
  .object({
    sourceBranchId: z.uuid(),
    prices: z.boolean().default(true),
    isEnabled: z.boolean().default(true),
  })
  .refine((value) => value.prices || value.isEnabled, {
    path: ['prices'],
    params: { rule: 'required' },
  });

/** Body of `POST /branches/:branchId/menu/copy`. */
export type CopyBranchMenu = z.infer<typeof copyBranchMenuSchema>;
