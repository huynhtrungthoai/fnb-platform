import { IDS } from '../../test/fixtures';

import type { ReportFilters } from './report-filters';

/** Filters of the report tests: 1–3 December 2026, working branch, every order type. */
export const FILTERS: ReportFilters = {
  tab: 'sales',
  from: '2026-12-01',
  to: '2026-12-03',
  compare: false,
  orderType: '',
  scope: 'branch',
  groupBy: 'day',
};

/** The working branch of the report tests. */
export const Q1 = { id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' };

/** A person named in a report. */
export const person = (name: string, index = 1) => ({
  id: `01930000-0000-7000-8000-00000000050${String(index)}`,
  name,
});
