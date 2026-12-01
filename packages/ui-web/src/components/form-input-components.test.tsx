import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithI18n } from '../test/render';
import { ImageUpload } from './image-upload';
import { LocalizedInput } from './localized-input';
import { MoneyInput } from './money-input';

import type { LocalizedText } from '@fnb/contract';

function Amount({ onValue }: { onValue: (value: number | null) => void }) {
  const [value, setValue] = useState<number | null>(45_000);
  return (
    <MoneyInput
      label="Giá bán"
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue(next);
      }}
    />
  );
}

describe('MoneyInput', () => {
  it('groups digits as typed and reports whole VND, null when emptied', async () => {
    const onValue = vi.fn();
    renderWithI18n(<Amount onValue={onValue} />);
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Giá bán' });
    expect(field.value).toBe('45.000');
    expect(screen.getByText('₫')).toBeTruthy();
    await userEvent.clear(field);
    expect(onValue).toHaveBeenLastCalledWith(null);
    await userEvent.type(field, '55a000');
    expect(onValue).toHaveBeenLastCalledWith(55_000);
    expect(field.value).toBe('55.000');
  });
});

describe('ImageUpload', () => {
  it('picks a file, or takes a dropped one', async () => {
    const onSelect = vi.fn();
    const { container } = renderWithI18n(
      <ImageUpload label="Ảnh món" src={null} onSelect={onSelect} hint="JPG, PNG" />,
    );
    expect(screen.getByRole('group', { name: 'Ảnh món' })).toBeTruthy();
    const file = new File(['x'], 'hotdog.png', { type: 'image/png' });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) {
      throw new Error('no file input');
    }
    await userEvent.upload(input, file);
    expect(onSelect).toHaveBeenCalledWith(file);
    fireEvent.drop(screen.getByRole('group', { name: 'Ảnh món' }), {
      dataTransfer: { files: [file] },
    });
    expect(onSelect).toHaveBeenCalledTimes(2);
  });

  it('shows the image with change and remove, and blocks while uploading', async () => {
    const onRemove = vi.fn();
    renderWithI18n(
      <ImageUpload
        label="Photo"
        src="http://img.test/a.webp"
        onSelect={vi.fn()}
        onRemove={onRemove}
      />,
      'en',
    );
    expect(screen.getByRole('img', { name: 'Photo' }).getAttribute('src')).toBe(
      'http://img.test/a.webp',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Remove image' }));
    expect(onRemove).toHaveBeenCalled();
  });

  it('disables the buttons while uploading', () => {
    renderWithI18n(<ImageUpload label="Ảnh" src={null} onSelect={vi.fn()} uploading />);
    expect(screen.getByRole('button', { name: 'Chọn ảnh' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('Đang tải ảnh lên')).toBeTruthy();
  });
});

describe('LocalizedInput multiline', () => {
  it('uses text areas for both languages', () => {
    const value: LocalizedText = { vi: 'Phô mai' };
    renderWithI18n(<LocalizedInput label="Mô tả" value={value} onChange={vi.fn()} multiline />);
    expect(screen.getByRole('textbox', { name: 'Mô tả (VI)' }).tagName).toBe('TEXTAREA');
    expect(screen.getByRole('textbox', { name: 'Mô tả (EN)' }).tagName).toBe('TEXTAREA');
  });
});
