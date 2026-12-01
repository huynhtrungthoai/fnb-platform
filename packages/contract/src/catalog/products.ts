import { z } from 'zod';

import { percentSchema } from '../branches.js';
import { localizedTextSchema } from '../localized-text.js';
import { paginationQuerySchema } from '../pagination.js';

import type { ValidationIssue } from '../errors.js';

/**
 * How a product is sold (MENU-12): `standard`; `open_price`, priced by the cashier at sale
 * (weighed or market-price items, no shared price); `addon`, only sold with another product.
 */
export const productKindSchema = z.enum(['standard', 'open_price', 'addon']);

/** How a product is sold. */
export type ProductKind = z.infer<typeof productKindSchema>;

/** Money in whole VND, never negative. */
export const priceSchema = z.number().int().min(0).max(1_000_000_000);

/** Product or variant code (SKU); upper-cased, unique among live rows. */
export const skuSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._-]{0,39}$/);

/** A variant of a product (MENU-11), each with its own price. */
export const productVariantSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  sku: z.string().nullable(),
  price: priceSchema,
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
});

/** A variant of a product. */
export type ProductVariant = z.infer<typeof productVariantSchema>;

/**
 * How one branch sells a product, returned by `GET /products?branchId=` (MENU-18). Prices are
 * the branch's own; null where the shared price applies.
 */
export const productAtBranchSchema = z.object({
  isEnabled: z.boolean(),
  price: priceSchema.nullable(),
  /** Branch price of each variant that has one, by variant id. */
  variantPrices: z.record(z.string(), priceSchema),
  soldOut: z.object({ since: z.iso.datetime(), until: z.iso.datetime().nullable() }).nullable(),
});

/** How one branch sells a product. */
export type ProductAtBranch = z.infer<typeof productAtBranchSchema>;

/** A product (MENU-10 → 16), as returned by the API. */
export const productSchema = z.object({
  id: z.uuid(),
  categoryId: z.uuid(),
  sku: z.string().nullable(),
  name: localizedTextSchema,
  description: localizedTextSchema.nullable(),
  imageMediaId: z.uuid().nullable(),
  kind: productKindSchema,
  /** Shared price of a product without variants; null with variants or for `open_price`. */
  price: priceSchema.nullable(),
  unit: localizedTextSchema.nullable(),
  /** Null: the branch's rate applies (MENU-14). Prices already include tax (D-28). */
  taxRatePercent: percentSchema.nullable(),
  /** False once sold no more (MENU-15); different from sold out for the day. */
  isActive: z.boolean(),
  sortOrder: z.number().int(),
  /** In display order; empty when the product has a single price. */
  variants: z.array(productVariantSchema),
  /** Modifier groups offered, in order (MENU-23). */
  modifierGroupIds: z.array(z.uuid()),
  /** Set when the list was asked for one branch (`branchId`); null otherwise. */
  atBranch: productAtBranchSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** A product. */
export type Product = z.infer<typeof productSchema>;

/** A variant in a create or update body: with `id` it edits that variant, without it adds one. */
export const productVariantInputSchema = z.object({
  id: z.uuid().optional(),
  name: localizedTextSchema,
  sku: skuSchema.nullable().default(null),
  price: priceSchema,
  isDefault: z.boolean().default(false),
});

/** A variant in a create or update body. */
export type ProductVariantInput = z.infer<typeof productVariantInputSchema>;

const productFields = {
  categoryId: z.uuid(),
  sku: skuSchema.nullable(),
  name: localizedTextSchema,
  description: localizedTextSchema.nullable(),
  imageMediaId: z.uuid().nullable(),
  kind: productKindSchema,
  price: priceSchema.nullable(),
  unit: localizedTextSchema.nullable(),
  taxRatePercent: percentSchema.nullable(),
  /** The full list, in display order; variants left out are deleted. */
  variants: z.array(productVariantInputSchema).max(20),
};

/** What decides how a product is priced. */
export interface ProductPricing {
  kind: ProductKind;
  price: number | null;
  variants: readonly Pick<ProductVariantInput, 'isDefault'>[];
}

/**
 * Pricing rules of a product (11, "Quy tắc nghiệp vụ"), shared by the Admin form and the API:
 *  - `open_price` has no shared price and no variants: the cashier types the price
 *  - otherwise a product without variants needs a price
 *  - at most one variant is the default
 */
export function checkProductPricing(product: ProductPricing): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (product.kind === 'open_price') {
    if (product.price !== null) {
      issues.push({ path: 'price', rule: 'open_price' });
    }
    if (product.variants.length > 0) {
      issues.push({ path: 'variants', rule: 'open_price' });
    }
    return issues;
  }
  if (product.variants.length === 0 && product.price === null) {
    issues.push({ path: 'price', rule: 'required' });
  }
  if (product.variants.filter((variant) => variant.isDefault).length > 1) {
    issues.push({ path: 'variants', rule: 'one_default' });
  }
  return issues;
}

function refinePricing(value: ProductPricing, context: z.RefinementCtx): void {
  for (const issue of checkProductPricing(value)) {
    context.addIssue({
      code: 'custom',
      path: [issue.path],
      message: issue.rule,
      params: { rule: issue.rule },
    });
  }
}

/** Body of `POST /products`. */
export const createProductSchema = z
  .object({
    ...productFields,
    sku: productFields.sku.default(null),
    description: productFields.description.default(null),
    imageMediaId: productFields.imageMediaId.default(null),
    kind: productFields.kind.default('standard'),
    price: productFields.price.default(null),
    unit: productFields.unit.default(null),
    taxRatePercent: productFields.taxRatePercent.default(null),
    variants: productFields.variants.default([]),
  })
  .superRefine(refinePricing);

/** Body of `POST /products`. */
export type CreateProduct = z.infer<typeof createProductSchema>;

/**
 * Body of `PATCH /products/:id`; fields left out stay as they are. The pricing rules are checked
 * by the API on the product as it would be after the change.
 */
export const updateProductSchema = z.object(productFields).partial();

/** Body of `PATCH /products/:id`. */
export type UpdateProduct = z.infer<typeof updateProductSchema>;

/** Query of `GET /products` (MENU-18). */
export const productListQuerySchema = paginationQuerySchema
  .extend({
    /** Matches the name in either language without accents, or the code. */
    search: z.string().trim().max(60).optional(),
    /** A category, with its sub-categories. */
    categoryId: z.uuid().optional(),
    /** `inactive`: stopped for good (MENU-15). */
    status: z.enum(['active', 'inactive', 'all']).default('all'),
    kind: productKindSchema.optional(),
    /** Adds `atBranch` to each product, and allows `availability`. */
    branchId: z.uuid().optional(),
    /** At `branchId`: sold now, sold out now, or switched off there (MENU-30, 32). */
    availability: z.enum(['available', 'sold_out', 'disabled']).optional(),
  })
  .refine((query) => query.availability === undefined || query.branchId !== undefined, {
    path: ['branchId'],
    params: { rule: 'required' },
  });

/** Query of `GET /products`. */
export type ProductListQuery = z.infer<typeof productListQuerySchema>;
