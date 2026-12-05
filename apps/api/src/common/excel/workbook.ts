import ExcelJS from 'exceljs';

/** How a column's values are written. */
export type SheetColumnKind = 'text' | 'money' | 'integer' | 'decimal' | 'percent';

/** A column of a sheet; the header is already translated. */
export interface SheetColumn<Row> {
  header: string;
  kind: SheetColumnKind;
  value: (row: Row) => string | number | null;
  /** Width in characters; defaults by kind. */
  width?: number;
}

/** Number formats: whole VND with thousands separators, as Excel shows them in either language. */
const NUM_FMT: Record<SheetColumnKind, string | undefined> = {
  text: undefined,
  money: '#,##0',
  integer: '#,##0',
  decimal: '#,##0.###',
  percent: '0.0"%"',
};

const DEFAULT_WIDTH: Record<SheetColumnKind, number> = {
  text: 28,
  money: 16,
  integer: 12,
  decimal: 14,
  percent: 10,
};

/** Excel refuses sheet names over 31 characters or with `\ / ? * [ ] :`. */
export function sheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
}

/** A new workbook for an export or a template (RPT-51, MENU-17). */
export function createWorkbook(): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'FNB Platform';
  workbook.created = new Date();
  return workbook;
}

/**
 * Adds a sheet: a bold, frozen header row, then one row per item. Money and counts are written
 * as numbers so the file can be summed and filtered.
 */
export function addSheet<Row>(
  workbook: ExcelJS.Workbook,
  name: string,
  columns: readonly SheetColumn<Row>[],
  rows: readonly Row[],
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName(name), {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = columns.map((column, index) => ({
    header: column.header,
    key: `c${String(index)}`,
    width: column.width ?? DEFAULT_WIDTH[column.kind],
    ...(NUM_FMT[column.kind] ? { style: { numFmt: NUM_FMT[column.kind] } } : {}),
  }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) {
    sheet.addRow(columns.map((column) => column.value(row)));
  }
  return sheet;
}

/** The workbook as the bytes of an `.xlsx` file. */
export async function workbookBytes(workbook: ExcelJS.Workbook): Promise<Buffer> {
  const data = await workbook.xlsx.writeBuffer();
  return Buffer.from(data);
}

/** Reads an uploaded `.xlsx` file; throws on bytes that are not a workbook. */
export async function readWorkbook(bytes: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  // exceljs types `load` with its own Buffer interface; Node's Buffer is that buffer at run time.
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  return workbook;
}

/** A cell's value as plain text: rich text joined, formulas read by their result. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if ('richText' in value) {
    return value.richText
      .map((part) => part.text)
      .join('')
      .trim();
  }
  if ('text' in value) {
    return value.text.trim();
  }
  if ('result' in value) {
    return value.result === undefined ? '' : cellText(value.result);
  }
  return '';
}
