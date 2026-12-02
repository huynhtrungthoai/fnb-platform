import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';

import { createI18n } from '@fnb/i18n';

import { UpdatePrompt } from './update-prompt';

const updateServiceWorker = vi.fn(() => Promise.resolve());

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    offlineReady: [false, () => undefined],
    needRefresh: [true, () => undefined],
    updateServiceWorker,
  }),
}));

describe('UpdatePrompt (SYNC-08)', () => {
  it('waits for the cashier before loading a new version', async () => {
    const i18n = createI18n({ locale: 'vi', plugins: [initReactI18next] });
    render(
      <I18nextProvider i18n={i18n}>
        <UpdatePrompt />
      </I18nextProvider>,
    );
    expect(screen.getByRole('status').textContent).toMatch(/phiên bản mới/);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tải lại' }));
    expect(updateServiceWorker).toHaveBeenCalledWith(true);
  });
});
