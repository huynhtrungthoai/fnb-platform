import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../test/render';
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
