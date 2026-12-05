import { menuImportResultSchema, XLSX_MEDIA_TYPE } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { Locale, MenuImportMode, MenuImportResult } from '@fnb/contract';

/** Menu import and export in Excel (MENU-17). */
export interface MenuExcelApi {
  exportMenu(lang: Locale): Promise<Blob>;
  /** Sends the workbook as it is; `preview` writes nothing. */
  importMenu(file: Blob, mode: MenuImportMode): Promise<MenuImportResult>;
}

/** Binds the menu workbook calls to an HTTP client. */
export function createMenuExcelApi(http: HttpClient): MenuExcelApi {
  return {
    exportMenu: (lang) => http.getBlob('/menu/export', { query: { lang } }),
    importMenu: (file, mode) =>
      http.post('/menu/import', menuImportResultSchema, {
        query: { mode },
        // The server reads the raw body by its type, whatever the browser guessed for the file.
        body: new Blob([file], { type: XLSX_MEDIA_TYPE }),
      }),
  };
}
