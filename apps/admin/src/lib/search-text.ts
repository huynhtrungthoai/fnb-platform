/**
 * Text for matching a typed search against names without accents (11, "Tìm kiếm"), the same way
 * the API does: lower case, no diacritics, `đ` as `d`. For short lists filtered on screen.
 */
export function searchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}
