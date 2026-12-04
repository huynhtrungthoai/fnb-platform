import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';

const text = (max: number) => z.string().trim().max(max).nullable().default(null);

/** A supplier (INV-03), shared by every branch. */
export const supplierSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  contactName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  address: z.string().nullable(),
  taxCode: z.string().nullable(),
  note: z.string().nullable(),
  isActive: z.boolean(),
  /** Ingredients it usually supplies. */
  ingredientIds: z.array(z.uuid()),
  /** Last completed goods receipt from it, at any branch. */
  lastReceiptAt: z.iso.datetime().nullable(),
  lastReceiptTotal: z.number().int().nullable(),
  updatedAt: z.iso.datetime(),
});

/** A supplier. */
export type Supplier = z.infer<typeof supplierSchema>;

/** Body of `POST /inventory/suppliers`. */
export const createSupplierSchema = z.object({
  name: z.string().trim().min(1).max(120),
  contactName: text(120),
  phone: text(30),
  email: text(120),
  address: text(300),
  taxCode: text(30),
  note: text(500),
  ingredientIds: z.array(z.uuid()).max(500).default([]),
});

/** Body of `POST /inventory/suppliers`. */
export type CreateSupplier = z.infer<typeof createSupplierSchema>;
/** Input of `POST /inventory/suppliers` before defaults. */
export type CreateSupplierInput = z.input<typeof createSupplierSchema>;

/** Body of `PATCH /inventory/suppliers/:id`; `ingredientIds` replaces the list. */
export const updateSupplierSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  contactName: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().max(120).nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  taxCode: z.string().trim().max(30).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  ingredientIds: z.array(z.uuid()).max(500).optional(),
});

/** Body of `PATCH /inventory/suppliers/:id`. */
export type UpdateSupplier = z.infer<typeof updateSupplierSchema>;

/** Last price paid to a supplier for an ingredient (INV-03), from completed goods receipts. */
export const supplierPriceSchema = z.object({
  ingredientId: z.uuid(),
  unitName: localizedTextSchema,
  unitFactor: z.number(),
  unitPrice: z.number().int(),
  receivedAt: z.iso.datetime(),
  receiptCode: z.string(),
});

/** Last price paid for an ingredient. */
export type SupplierPrice = z.infer<typeof supplierPriceSchema>;

/** A stock location of a branch (INV-04); phase 1 has one default warehouse per branch. */
export const warehouseSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  name: localizedTextSchema,
  isDefault: z.boolean(),
});

/** A warehouse. */
export type Warehouse = z.infer<typeof warehouseSchema>;
