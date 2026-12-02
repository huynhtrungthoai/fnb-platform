import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { DEVICE, IDS, makeSnapshot, makeStaff } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { createDraft, draftStore } from './draft-store';
import { SalePage } from './sale-page';

beforeEach(() => {
  deviceStore.set(DEVICE);
  const staff = makeStaff();
  sessionStore.set({
    userId: staff.userId,
    fullName: staff.fullName,
    roleName: staff.roleName,
    permissions: staff.permissions,
    limits: staff.limits,
    isOffline: false,
    unlockedAt: '2026-12-02T03:00:00.000Z',
  });
  snapshotStore.set(makeSnapshot());
  draftStore.set(createDraft());
});

describe('ProductPicker (POS-02, 04)', () => {
  it('needs the required group before adding, then adds the chosen options', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Hotdog phô mai' }));
    const dialog = await screen.findByRole('dialog');
    const add = within(dialog).getByRole('button', { name: /Thêm vào đơn/ });
    expect(add.hasAttribute('disabled')).toBe(true);
    expect(draftStore.get().cart.lines).toHaveLength(0);
    await user.click(within(dialog).getByRole('radio', { name: /Sốt cay/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: /Phô mai/ }));
    expect(add.textContent).toMatch(/55\.000/);
    await user.click(add);
    const [line] = draftStore.get().cart.lines;
    expect(line?.modifiers.map((modifier) => modifier.modifierId)).toEqual([
      IDS.sauceHot,
      IDS.cheese,
    ]);
  });

  it('adds preset notes as chips next to the free-text note (D-55)', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Hotdog phô mai' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: /Sốt cay/ }));
    const chips = within(dialog).getByRole('group', { name: 'Ghi chú nhanh' });
    await user.click(within(chips).getByRole('button', { name: 'Ít cay' }));
    await user.click(within(chips).getByRole('button', { name: 'Không hành' }));
    expect(within(chips).getByRole('button', { name: 'Ít cay' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await user.click(within(dialog).getByRole('button', { name: /Thêm vào đơn/ }));
    expect(draftStore.get().cart.lines[0]?.note).toBe('Ít cay, Không hành');
  });

  it('starts on the default size and edits a line in place', async () => {
    await renderPage(SalePage);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Burger bò' }));
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('radio', { name: /Lớn/ }).getAttribute('aria-checked')).toBe(
      'true',
    );
    await user.click(within(dialog).getByRole('button', { name: /Thêm vào đơn/ }));
    const lineId = draftStore.get().cart.lines[0]?.id;
    await user.click(screen.getAllByRole('button', { name: 'Sửa tuỳ chọn' })[0] ?? document.body);
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('radio', { name: /Vừa/ }));
    await user.click(within(dialog).getByRole('button', { name: /Cập nhật/ }));
    const [line] = draftStore.get().cart.lines;
    expect(line).toMatchObject({ id: lineId, variantId: IDS.burgerM, unitPrice: 59_000 });
  });
});
