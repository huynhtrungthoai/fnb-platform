import { z } from 'zod';

import {
  checkProductPricing,
  localizedTextSchema,
  percentSchema,
  priceSchema,
  productKindSchema,
  skuSchema,
} from '@fnb/contract';

import type { CreateProduct, LocalizedText, Product } from '@fnb/contract';

/** Text in both languages that may stay empty; empty Vietnamese means none. */
const optionalTextSchema = z
  .object({ vi: z.string(), en: z.string().optional() })
  .transform((value): LocalizedText | null => {
    const vi = value.vi.trim();
    const en = value.en?.trim() ?? '';
    if (vi === '') {
      return null;
    }
    return en ? { vi, en } : { vi };
  });

/** A code typed as text; empty means none. */
const optionalSkuSchema = z
  .string()
  .trim()
  .refine((value) => value === '' || skuSchema.safeParse(value).success, { error: 'sku' })
  .transform((value) => (value === '' ? null : value.toUpperCase()));

const variantFormSchema = z.object({
  /** Set for a variant that already exists. */
  id: z.string().optional(),
  name: localizedTextSchema,
  sku: optionalSkuSchema,
  price: priceSchema.nullable().transform((value, context) => {
    if (value === null) {
      context.addIssue({ code: 'custom', message: 'required' });
      return z.NEVER;
    }
    return value;
  }),
  isDefault: z.boolean(),
});

/** Fields of the product form (MENU-10 → 14); the modifier groups are kept beside it. */
export const productFormSchema = z
  .object({
    name: localizedTextSchema,
    description: optionalTextSchema,
    sku: optionalSkuSchema,
    categoryId: z.string().min(1, { error: 'required' }),
    kind: productKindSchema,
    price: priceSchema.nullable(),
    unit: optionalTextSchema,
    /** Typed as text; empty: the branch's rate applies (MENU-14). */
    taxRate: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || percentSchema.safeParse(Number(value.replace(',', '.'))).success,
        { error: 'percent' },
      )
      .transform((value) => (value === '' ? null : Number(value.replace(',', '.')))),
    imageMediaId: z.string().nullable(),
    variants: z.array(variantFormSchema).max(20),
  })
  .superRefine((value, context) => {
    // The shared pricing rules (11), on the values the form would send.
    for (const issue of checkProductPricing({
      kind: value.kind,
      price: sentPrice(value.kind, value.price, value.variants.length),
      variants: value.variants,
    })) {
      context.addIssue({ code: 'custom', path: [issue.path], message: issue.rule });
    }
  });

/** Values of the form while editing. */
export type ProductFormInput = z.input<typeof productFormSchema>;

/** Values of the form once valid. */
export type ProductFormOutput = z.output<typeof productFormSchema>;

/** The shared price is only sent for a product without variants that is not priced at sale. */
function sentPrice(kind: string, price: number | null, variantCount: number): number | null {
  return kind === 'open_price' || variantCount > 0 ? null : price;
}

/** Form values of a product, or of a new one in `categoryId`. */
export function productFormValues(product: Product | null, categoryId = ''): ProductFormInput {
  return {
    name: product?.name ?? { vi: '' },
    description: product?.description ?? { vi: '' },
    sku: product?.sku ?? '',
    categoryId: product?.categoryId ?? categoryId,
    kind: product?.kind ?? 'standard',
    price: product?.price ?? null,
    unit: product?.unit ?? { vi: '' },
    taxRate: product?.taxRatePercent === null || !product ? '' : String(product.taxRatePercent),
    imageMediaId: product?.imageMediaId ?? null,
    variants: (product?.variants ?? []).map((variant) => ({
      id: variant.id,
      name: variant.name,
      sku: variant.sku ?? '',
      price: variant.price,
      isDefault: variant.isDefault,
    })),
  };
}

/** Body of `POST /products` or `PATCH /products/:id` from valid form values. */
export function productInput(values: ProductFormOutput): CreateProduct {
  return {
    categoryId: values.categoryId,
    sku: values.sku,
    name: values.name,
    description: values.description,
    imageMediaId: values.imageMediaId,
    kind: values.kind,
    price: sentPrice(values.kind, values.price, values.variants.length),
    unit: values.unit,
    taxRatePercent: values.taxRate,
    variants: values.variants.map((variant) => ({
      ...(variant.id ? { id: variant.id } : {}),
      name: variant.name,
      sku: variant.sku,
      price: variant.price,
      isDefault: variant.isDefault,
    })),
  };
}
