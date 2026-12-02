import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../test/render';
import { ChipGroup } from './chip-group';

describe('ChipGroup', () => {
  it('marks the chosen chips and reports the one tapped', async () => {
    const onToggle = vi.fn();
    renderWithI18n(
      <ChipGroup
        label="Ghi chú nhanh"
        options={[
          { value: 'a', label: 'Ít cay' },
          { value: 'b', label: 'Không hành' },
        ]}
        selected={['a']}
        onToggle={onToggle}
      />,
    );
    expect(screen.getByRole('group', { name: 'Ghi chú nhanh' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ít cay' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Không hành' }));
    expect(onToggle).toHaveBeenCalledWith('b');
  });

  it('renders nothing without options', () => {
    const { container } = renderWithI18n(
      <ChipGroup label="Ghi chú" options={[]} selected={[]} onToggle={() => undefined} />,
    );
    expect(container.textContent).toBe('');
  });
});
