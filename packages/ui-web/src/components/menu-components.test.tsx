import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../test/render';
import { Money } from './money';
import { SortableList } from './sortable-list';
import { Switch } from './switch';

interface Item {
  id: string;
  name: string;
}

const ITEMS: Item[] = [
  { id: 'a', name: 'Hotdog' },
  { id: 'b', name: 'Đồ uống' },
];

describe('SortableList', () => {
  it('renders each row with a named drag handle and the keyboard instructions', () => {
    renderWithI18n(
      <SortableList
        label="Nhóm món"
        items={ITEMS}
        getId={(item) => item.id}
        getLabel={(item) => item.name}
        onReorder={vi.fn()}
        renderItem={(item, row) => (
          <div>
            {row.handle}
            <span>{item.name}</span>
          </div>
        )}
      />,
    );
    expect(screen.getByRole('list', { name: 'Nhóm món' })).toBeTruthy();
    const handle = screen.getByRole('button', { name: 'Kéo để đổi vị trí của Đồ uống' });
    const describedBy = handle.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent).toContain('phím cách');
  });

  it('disables the handles', () => {
    renderWithI18n(
      <SortableList
        label="Nhóm món"
        items={ITEMS}
        getId={(item) => item.id}
        getLabel={(item) => item.name}
        onReorder={vi.fn()}
        disabled
        renderItem={(_item, row) => row.handle}
      />,
      'en',
    );
    const handles = screen.getAllByRole('button', { name: /Drag to move/ });
    expect(handles.every((handle) => handle.hasAttribute('disabled'))).toBe(true);
  });
});

describe('Switch', () => {
  it('toggles from its label', async () => {
    function Harness() {
      const [isOn, setIsOn] = useState(true);
      return <Switch checked={isOn} onChange={setIsOn} label="Hiện trên POS" />;
    }
    renderWithI18n(<Harness />);
    const control = screen.getByRole('switch', { name: 'Hiện trên POS' });
    expect(control.getAttribute('aria-checked')).toBe('true');
    await userEvent.click(screen.getByText('Hiện trên POS'));
    expect(control.getAttribute('aria-checked')).toBe('false');
  });
});

describe('Money', () => {
  it('formats amounts and ranges in the current language', () => {
    const { unmount } = renderWithI18n(<Money amount={59_000} to={69_000} />);
    expect(screen.getByText(/59\.000.*69\.000/)).toBeTruthy();
    unmount();
    renderWithI18n(<Money amount={35_000} />, 'en');
    expect(screen.getByText(/35,000/)).toBeTruthy();
  });
});
