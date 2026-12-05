import type { HttpClient } from '../http-client';
import type { ReportExportInput } from '@fnb/contract';

/** Excel export of the reports (RPT-51). */
export interface ReportExportApi {
  /** The workbook of a report, headers in `lang`. */
  exportReport(query: ReportExportInput): Promise<Blob>;
}

/** Binds the export call to an HTTP client. */
export function createReportExportApi(http: HttpClient): ReportExportApi {
  return {
    exportReport: (query) =>
      http.getBlob('/reports/export', {
        query: {
          report: query.report,
          from: query.from,
          to: query.to,
          date: query.date,
          scope: query.scope,
          orderType: query.orderType,
          groupBy: query.groupBy,
          groupId: query.groupId,
          lang: query.lang,
        },
      }),
  };
}
