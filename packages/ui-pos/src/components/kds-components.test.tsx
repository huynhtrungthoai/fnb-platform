import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../test/render';
import { ItemTotals } from './item-totals';
import { KdsShell } from './kds-shell';
import { TicketCard } from './ticket-card';

describe('KdsShell', () => {
  it('switches stations and says plainly when the link to the server is lost', async () => {
    const onStation = vi.fn();
    renderWithI18n(
      <KdsShell
        title="Màn hình bếp"
        stations={[
          { id: 'all', label: 'Tất cả', count: 3 },
          { id: 'hot', label: 'Bếp nóng', count: 2 },
        ]}
        activeStation="all"
        onStation={onStation}
        stationsLabel="Trạm chế biến"
        counts={{ waiting: 1, preparing: 1, late: 1 }}
        isOnline={false}
        clock="19:32"
      >
        <p>board</p>
      </KdsShell>,
    );
    expect(screen.getByRole('tab', { name: /Tất cả/ }).getAttribute('aria-selected')).toBe('true');
    await userEvent.click(screen.getByRole('tab', { name: /Bếp nóng/ }));
    expect(onStation).toHaveBeenCalledWith('hot');
    expect(screen.getByRole('alert').textContent).toMatch(/không nhận phiếu mới/);
  });
});

describe('TicketCard', () => {
  it('moves a line on tap, keeps cancelled lines read only and runs the main action', async () => {
    const onItemToggle = vi.fn();
    const onClick = vi.fn();
    renderWithI18n(
      <TicketCard
        label="Phiếu #038"
        number="#038"
        meta="Mang đi · gọi lúc 19:18"
        elapsed="14:20"
        tone="late"
        stateLabel="Quá giờ"
        flag={{ kind: 'rush', label: 'Gọi gấp' }}
        noteLabel={(note) => `Ghi chú: ${note}`}
        cancelledLabel="Đã huỷ"
        items={[
          {
            id: 'a',
            quantity: 2,
            name: 'Hotdog',
            note: 'Ít cay',
            state: 'waiting',
            label: '2 Hotdog, chờ',
          },
          { id: 'b', quantity: 1, name: 'Khoai', state: 'cancelled', label: '1 Khoai, huỷ' },
        ]}
        onItemToggle={onItemToggle}
        action={{ label: 'Bắt đầu làm', kind: 'start', onClick }}
      />,
    );
    expect(screen.getByText('Ghi chú: Ít cay')).toBeTruthy();
    expect(screen.getByText('Gọi gấp')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '2 Hotdog, chờ' }));
    expect(onItemToggle).toHaveBeenCalledWith('a');
    expect(screen.queryByRole('button', { name: '1 Khoai, huỷ' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Bắt đầu làm' }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('ItemTotals', () => {
  it('lists what is left to make, or says nothing is', () => {
    const { rerender } = renderWithI18n(
      <ItemTotals title="Tổng món" emptyLabel="Hết" items={[{ name: 'Hotdog', quantity: 5 }]} />,
    );
    expect(screen.getByRole('complementary', { name: 'Tổng món' }).textContent).toContain(
      '5Hotdog',
    );
    rerender(<ItemTotals title="Tổng món" emptyLabel="Hết" items={[]} />);
    expect(screen.getByText('Hết')).toBeTruthy();
  });
});
