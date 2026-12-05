import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderWithApp } from '../../test/render-app';
import { ReportExportButton } from './report-export-button';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ReportExportButton (M7-06)', () => {
  it('asks the API for the workbook in the app language and saves it', async () => {
    const createObjectURL = vi.fn(() => 'blob:report');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const { requests } = renderWithApp(
      <ReportExportButton
        query={{ report: 'sales', from: '2026-12-01', to: '2026-12-03', scope: 'branch' }}
      />,
      {
        handler: () => ({ status: 200, body: 'xlsx bytes' }),
        permissions: ['report.export'],
        locale: 'en',
      },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Export to Excel' }));
    expect(await screen.findByText('Excel file downloaded.')).toBeTruthy();
    expect(requests[0]?.path).toBe(
      '/reports/export?report=sales&from=2026-12-01&to=2026-12-03&scope=branch&lang=en',
    );
    expect(createObjectURL).toHaveBeenCalledOnce();
  });

  it('is hidden without report.export', () => {
    renderWithApp(<ReportExportButton query={{ report: 'products', from: 'a', to: 'b' }} />, {
      handler: () => ({ status: 200 }),
      permissions: ['report.products'],
    });
    expect(screen.queryByRole('button', { name: 'Xuất Excel' })).toBeNull();
  });
});
