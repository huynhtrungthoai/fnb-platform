import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../test/render';
import { ApprovalDialog } from './approval-dialog';
import { CartLine } from './cart-line';
import { CashCountInput } from './cash-count-input';
import { ConfirmDialog } from './confirm-dialog';
import { ModifierGroupPicker } from './modifier-group-picker';
import { MoneyInput } from './money-input';
import { applyNumPadKey } from './num-pad';
import { Can, PermissionProvider } from './permissions';
import { PinInput } from './pin-input';
import { PosShell } from './pos-shell';
import { ProductTile } from './product-tile';
import { QuantityStepper } from './quantity-stepper';
import { ReceiptPreview } from './receipt-preview';
import { StaffPicker } from './staff-picker';

describe('NumPad keys', () => {
  it('drops leading zeros for amounts and keeps them for a PIN', () => {
    expect(applyNumPadKey('0', '5', 9)).toBe('5');
    expect(applyNumPadKey('12', '000', 9)).toBe('12000');
    expect(applyNumPadKey('', '0', 6, true)).toBe('0');
    expect(applyNumPadKey('01234', '5', 6, true)).toBe('012345');
    expect(applyNumPadKey('012345', '6', 6, true)).toBe('012345');
    expect(applyNumPadKey('123', 'back', 6)).toBe('12');
    expect(applyNumPadKey('123', 'clear', 6)).toBe('');
  });
});

describe('PinInput', () => {
  it('reports the PIN once the sixth digit is typed', async () => {
    const onComplete = vi.fn();
    function Harness() {
      const [pin, setPin] = useState('');
      return <PinInput value={pin} onChange={setPin} onComplete={onComplete} />;
    }
    renderWithI18n(<Harness />);
    for (const digit of ['0', '1', '2', '3', '4', '5']) {
      await userEvent.click(screen.getByRole('button', { name: digit }));
    }
    expect(onComplete).toHaveBeenCalledWith('012345');
  });

  it('shows the error as an alert', () => {
    renderWithI18n(<PinInput value="" onChange={vi.fn()} error="PIN chưa đúng" />);
    expect(screen.getByRole('alert').textContent).toContain('PIN chưa đúng');
  });
});

describe('MoneyInput and QuantityStepper', () => {
  it('types an amount and fills a quick amount', async () => {
    const onChange = vi.fn();
    renderWithI18n(
      <MoneyInput label="Khách đưa" value={50} onChange={onChange} quickAmounts={[200_000]} />,
    );
    await userEvent.click(screen.getByRole('button', { name: '000' }));
    expect(onChange).toHaveBeenLastCalledWith(50_000);
    await userEvent.click(screen.getByRole('button', { name: /200\.000/ }));
    expect(onChange).toHaveBeenLastCalledWith(200_000);
  });

  it('turns a button off at its limit', () => {
    renderWithI18n(<QuantityStepper value={1} min={1} max={2} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Giảm số lượng' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: 'Tăng số lượng' }).hasAttribute('disabled')).toBe(
      false,
    );
  });

  it('adds up the counted notes', async () => {
    const onChange = vi.fn();
    renderWithI18n(
      <CashCountInput
        denominations={[100_000, 50_000]}
        counts={{ 100_000: 2 }}
        onChange={onChange}
      />,
    );
    expect(screen.getByText('Tổng tiền đếm').parentElement?.textContent).toContain('200.000');
    const [, increaseFifty] = screen.getAllByRole('button', { name: 'Tăng số lượng' });
    await userEvent.click(increaseFifty ?? document.body);
    expect(onChange).toHaveBeenCalledWith({ 100_000: 2, 50_000: 1 });
  });
});

describe('StaffPicker and ApprovalDialog', () => {
  it('cannot pick a locked person', () => {
    renderWithI18n(
      <StaffPicker
        label="Nhân viên"
        selectedId={null}
        onSelect={vi.fn()}
        staff={[
          { id: 'a', name: 'Nguyễn Lan', role: 'Thu ngân' },
          { id: 'b', name: 'Trần Minh', isLocked: true },
        ]}
      />,
    );
    expect(screen.getByRole('radio', { name: /Trần Minh/ }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Đã khoá')).toBeTruthy();
  });

  it('asks the approver for a PIN and shows a wrong PIN', async () => {
    const onApprove = vi.fn(async (_id: string, pin: string) =>
      Promise.resolve(pin === '111111' ? null : 'PIN chưa đúng'),
    );
    renderWithI18n(
      <ApprovalDialog
        open
        onClose={vi.fn()}
        action="Giảm 20%"
        approvers={[{ id: 'm', name: 'Lê Hà', role: 'Quản lý' }]}
        onApprove={onApprove}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: /Lê Hà/ }));
    for (let index = 0; index < 6; index += 1) {
      await userEvent.click(screen.getByRole('button', { name: '2' }));
    }
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('PIN chưa đúng');
    });
    expect(onApprove).toHaveBeenCalledWith('m', '222222');
  });
});

describe('ConfirmDialog', () => {
  it('needs a reason, from a chip or typed', async () => {
    const onConfirm = vi.fn();
    renderWithI18n(
      <ConfirmDialog
        open
        tone="danger"
        onClose={vi.fn()}
        onConfirm={onConfirm}
        title="Huỷ đơn?"
        confirmLabel="Huỷ đơn"
        reasonRequired
        reasons={[{ id: 'r1', label: 'Khách đổi ý' }]}
      />,
    );
    const confirm = screen.getByRole('button', { name: 'Huỷ đơn' });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await userEvent.click(screen.getByRole('radio', { name: 'Khách đổi ý' }));
    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith({ reason: 'Khách đổi ý', reasonId: 'r1' });
  });
});

describe('selling components', () => {
  it('marks options off once a pick-many group is full', async () => {
    const onToggle = vi.fn();
    renderWithI18n(
      <ModifierGroupPicker
        onToggle={onToggle}
        groups={[
          {
            id: 'g',
            name: 'Topping',
            min: 1,
            max: 1,
            maxRepeat: 1,
            missing: 1,
            isFull: false,
            options: [
              { id: 'a', name: 'Phô mai', priceDelta: 10_000, quantity: 0 },
              { id: 'b', name: 'Hành phi', priceDelta: 5_000, quantity: 0, isSoldOut: true },
            ],
          },
          {
            id: 'h',
            name: 'Thêm',
            min: 0,
            max: 1 + 1,
            maxRepeat: 1,
            missing: 0,
            isFull: true,
            options: [
              { id: 'c', name: 'Trứng', priceDelta: 0, quantity: 1 },
              { id: 'd', name: 'Dưa', priceDelta: 0, quantity: 1 },
              { id: 'e', name: 'Xốt', priceDelta: 0, quantity: 0 },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByText('Chưa chọn')).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Hành phi/ }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('checkbox', { name: 'Xốt' }).hasAttribute('disabled')).toBe(true);
    await userEvent.click(screen.getByRole('radio', { name: /Phô mai/ }));
    expect(onToggle).toHaveBeenCalledWith('g', 'a');
  });

  it('dims a sold-out product and shows the cart quantity', () => {
    renderWithI18n(
      <>
        <ProductTile
          product={{ id: 'p', name: 'Burger', priceText: '59.000 ₫' }}
          qty={2}
          onTap={vi.fn()}
        />
        <ProductTile
          product={{ id: 'q', name: 'Hotdog', priceText: '35.000 ₫', isSoldOut: true }}
          onTap={vi.fn()}
        />
      </>,
    );
    expect(screen.getByRole('button', { name: 'Burger, đã có 2 trong đơn' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Hotdog/ }).hasAttribute('disabled')).toBe(true);
  });

  it('offers edit actions only on lines not sent to the kitchen', () => {
    renderWithI18n(
      <ul>
        <CartLine
          line={{ id: 'l', name: 'Burger', quantity: 1, amount: 59_000, isEditable: false }}
          onQty={vi.fn()}
          onRemove={vi.fn()}
          onEditOptions={vi.fn()}
        />
      </ul>,
    );
    expect(screen.queryByText('Sửa tuỳ chọn')).toBeNull();
  });

  it('shows the receipt text and hides gated actions', () => {
    renderWithI18n(
      <PermissionProvider permissions={['order.create']}>
        <ReceiptPreview text={'BILL\nTong'} paper="k57" />
        <Can permission="order.refund" fallback={<span>no refund</span>}>
          <span>refund</span>
        </Can>
      </PermissionProvider>,
    );
    expect(screen.getByLabelText('Xem trước bill khổ K57').textContent).toContain('BILL');
    expect(screen.getByText('no refund')).toBeTruthy();
  });
});

describe('PosShell', () => {
  it('shows the offline banner with the waiting commands', () => {
    renderWithI18n(
      <PosShell branch="Quận 1" network="offline" sync={{ pending: 3, failed: 0 }}>
        <p>work</p>
      </PosShell>,
    );
    expect(screen.getAllByText(/3 lệnh chờ đồng bộ/).length).toBeGreaterThan(0);
    expect(screen.getByText('Chờ đồng bộ 3')).toBeTruthy();
  });
});
