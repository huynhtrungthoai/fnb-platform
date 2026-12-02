import { z } from 'zod';

/** Paper width of a thermal printer (18 "Khổ giấy"). */
export const paperSizeSchema = z.enum(['k57', 'k80']);

/** Paper width of a printer. */
export type PaperSize = z.infer<typeof paperSizeSchema>;

/** How a printer is reached (18): LAN by address, Bluetooth paired per device, USB. */
export const printerConnectionSchema = z.enum(['lan', 'bluetooth', 'usb']);

/** How a printer is reached. */
export type PrinterConnection = z.infer<typeof printerConnectionSchema>;

/** How commands are built (PRINT-08): an image (default, every printer) or text. */
export const renderModeSchema = z.enum(['raster', 'text']);

/** How commands are built. */
export type RenderMode = z.infer<typeof renderModeSchema>;

/** `IP:port` of a LAN printer; the port defaults to 9100 on the POS. */
export const printerAddressSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9.-]+(:\d{1,5})?$/, { error: 'address' })
  .max(120);

/** A printer declared for a branch (PRINT-12, `printers`, M3-29). */
export const printerSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  name: z.string(),
  paper: paperSizeSchema,
  connection: printerConnectionSchema,
  /** LAN only. */
  address: z.string().nullable(),
  renderMode: renderModeSchema,
  /** Null: as the paper (32 on K57, 48 on K80). */
  charsPerLine: z.number().int().nullable(),
  /** A cash drawer is wired to it (PRINT-07). */
  hasDrawer: z.boolean(),
  isActive: z.boolean(),
  updatedAt: z.iso.datetime(),
});

/** A printer of a branch. */
export type Printer = z.infer<typeof printerSchema>;

const printerFields = {
  name: z.string().trim().min(1).max(60),
  paper: paperSizeSchema,
  connection: printerConnectionSchema,
  address: printerAddressSchema
    .nullish()
    .transform((value) => (value === null || value === undefined || value === '' ? null : value)),
  renderMode: renderModeSchema.default('raster'),
  charsPerLine: z
    .number()
    .int()
    .min(16)
    .max(64)
    .nullish()
    .transform((value) => value ?? null),
  hasDrawer: z.boolean().default(false),
};

/** Body of `POST /printers`: a LAN printer needs its address. */
export const createPrinterSchema = z
  .object(printerFields)
  .refine((value) => value.connection !== 'lan' || value.address !== null, {
    path: ['address'],
    error: 'required',
  });

/** Body of `POST /printers`. */
export type CreatePrinter = z.infer<typeof createPrinterSchema>;
/** Body of `POST /printers` before parsing. */
export type CreatePrinterInput = z.input<typeof createPrinterSchema>;

/** Body of `PATCH /printers/:id`; `isActive: false` takes it off the POS list. */
export const updatePrinterSchema = z.object({ ...printerFields, isActive: z.boolean() }).partial();

/** Body of `PATCH /printers/:id`. */
export type UpdatePrinter = z.infer<typeof updatePrinterSchema>;
