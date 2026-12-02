import { z } from 'zod';

import { localizedTextSchema } from './localized-text.js';

/** Templates a branch can set up (PRINT-20). Kitchen and void tickets come with M4. */
export const printTemplateTypeSchema = z.enum(['receipt']);

/** A template a branch can set up. */
export type PrintTemplateType = z.infer<typeof printTemplateTypeSchema>;

/** Blocks of the receipt a branch turns on or off (PRINT-21); same keys as `pos-core`. */
export const receiptBlocksSchema = z.object({
  logo: z.boolean(),
  storeInfo: z.boolean(),
  taxCode: z.boolean(),
  /** Off by default: prices include tax (D-28). */
  vat: z.boolean(),
  queueNumber: z.boolean(),
  wifi: z.boolean(),
  /** Printed on the provisional bill only. */
  transferQr: z.boolean(),
  greeting: z.boolean(),
});

/**
 * The receipt template of a branch (PRINT-21, 22; M3-32): blocks, bilingual greeting, wifi line
 * and options. The bill and the provisional bill share it. Customer receipts print in Vietnamese
 * (D-39); `en` and `both` stay possible.
 */
export const receiptTemplateSchema = z.object({
  blocks: receiptBlocksSchema,
  greeting: localizedTextSchema.nullable(),
  wifi: z.string().trim().max(80).nullable(),
  language: z.enum(['vi', 'en', 'both']),
  copies: z.number().int().min(1).max(3),
  fontSize: z.enum(['normal', 'large']),
});

/** The receipt template of a branch. */
export type ReceiptTemplateSettings = z.infer<typeof receiptTemplateSchema>;

/** `GET /print-templates/receipt`: the branch's template; `updatedAt` null while it is the default. */
export const printTemplateSchema = z.object({
  branchId: z.uuid(),
  type: printTemplateTypeSchema,
  template: receiptTemplateSchema,
  updatedAt: z.iso.datetime().nullable(),
});

/** A branch's template. */
export type PrintTemplate = z.infer<typeof printTemplateSchema>;

/** The template a branch starts with, as the mockup ships it. */
export const DEFAULT_RECEIPT_TEMPLATE_SETTINGS: ReceiptTemplateSettings = {
  blocks: {
    logo: true,
    storeInfo: true,
    taxCode: false,
    vat: false,
    queueNumber: true,
    wifi: true,
    transferQr: false,
    greeting: true,
  },
  greeting: null,
  wifi: null,
  language: 'vi',
  copies: 1,
  fontSize: 'normal',
};
