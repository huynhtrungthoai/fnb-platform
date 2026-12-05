import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../test/render';
import { Chart } from './chart';
import { DateRangePicker } from './date-range-picker';
import { ReceiptPreview } from './receipt-preview';
import { StatCard } from './stat-card';

describe('StatCard', () => {
  it('shows a figure with its label and note', () => {
    renderWithI18n(<StatCard label="Số đơn" value="186" note="174 POS" />);
    expect(screen.getByText('Số đơn')).toBeTruthy();
    expect(screen.getByText('186')).toBeTruthy();
    expect(screen.getByText('174 POS')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('becomes a toggle button with onSelect', async () => {
    const onSelect = vi.fn();
    renderWithI18n(<StatCard label="Két chính" value="0" selected onSelect={onSelect} />);
    const button = screen.getByRole('button', { name: /Két chính/ });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(button);
    expect(onSelect).toHaveBeenCalledOnce();
  });
});

describe('ReceiptPreview', () => {
  it('names the paper and keeps the text as printed', () => {
    renderWithI18n(<ReceiptPreview paper="k80" caption="K80" text={'TỔNG     198.000'} />);
    const figure = screen.getByRole('figure', { name: /K80/ });
    expect(figure.querySelector('pre')?.textContent).toBe('TỔNG     198.000');
  });
});

describe('Chart', () => {
  const points = [
    { key: '10', label: '10h', value: 400_000, valueLabel: '400.000 ₫' },
    {
      key: '11',
      label: '11h',
      value: 1_200_000,
      valueLabel: '1.200.000 ₫',
      tone: 'muted' as const,
    },
  ];

  it('draws one bar per point and reads the figures out as a table', () => {
    const { container } = renderWithI18n(
      <Chart
        label="Doanh thu theo giờ"
        points={points}
        labelHeader="Giờ"
        valueHeader="Doanh thu"
        showValues
      />,
    );
    expect(screen.getByRole('figure', { name: 'Doanh thu theo giờ' })).toBeTruthy();
    const bars = container.querySelectorAll('rect');
    expect(bars).toHaveLength(2);
    // The largest value fills the height; the other is a third of it.
    expect(bars[1]?.getAttribute('height')).toBe('100');
    expect(Number(bars[0]?.getAttribute('height'))).toBeCloseTo(33.33, 1);
    expect(bars[1]?.getAttribute('class')).toContain('fill-bg-muted');
    expect(screen.getByRole('table', { name: 'Doanh thu theo giờ' })).toBeTruthy();
    expect(screen.getByRole('rowheader', { name: '11h' })).toBeTruthy();
  });

  it('shows the empty content when every value is 0', () => {
    renderWithI18n(
      <Chart
        label="Doanh thu"
        points={[{ key: 'a', label: 'a', value: 0, valueLabel: '0' }]}
        labelHeader="Giờ"
        valueHeader="Doanh thu"
        empty={<p>Chưa có đơn</p>}
      />,
    );
    expect(screen.getByText('Chưa có đơn')).toBeTruthy();
    expect(screen.queryByRole('figure')).toBeNull();
  });

  it('draws horizontal bars and a line', () => {
    const { container, unmount } = renderWithI18n(
      <Chart
        label="Món"
        orientation="horizontal"
        points={points}
        labelHeader="Món"
        valueHeader="SL"
      />,
    );
    expect(container.querySelectorAll('rect')[1]?.getAttribute('width')).toBe('100');
    unmount();
    const line = renderWithI18n(
      <Chart label="Theo ngày" type="line" points={points} labelHeader="Ngày" valueHeader="DT" />,
    );
    expect(line.container.querySelector('polyline')?.getAttribute('points')).toBe(
      '0,66.66666666666667 100,0',
    );
  });
});

describe('DateRangePicker', () => {
  it('applies a preset and keeps the period in order', async () => {
    const onChange = vi.fn();
    renderWithI18n(
      <DateRangePicker
        label="Kỳ báo cáo"
        value={{ from: '2026-12-01', to: '2026-12-05' }}
        onChange={onChange}
        fromLabel="Từ ngày"
        toLabel="Đến ngày"
        presets={[
          { key: 'today', label: 'Hôm nay', range: { from: '2026-12-05', to: '2026-12-05' } },
          { key: 'month', label: 'Tháng này', range: { from: '2026-12-01', to: '2026-12-05' } },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Tháng này' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Hôm nay' }));
    expect(onChange).toHaveBeenCalledWith({ from: '2026-12-05', to: '2026-12-05' });
  });
});
