import { useRef } from 'react';

import { Button } from './button';

import type { IconName } from './icon';

export interface FileButtonProps {
  /** Text of the button; also names the hidden file field. */
  label: string;
  /** File types offered by the picker, for example `.xlsx`. */
  accept?: string;
  onSelect: (file: File) => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
}

/**
 * A button that opens the file picker (menu import, MENU-17). The file field stays hidden; the
 * same file can be picked twice in a row.
 */
export function FileButton({
  label,
  accept,
  onSelect,
  icon = 'upload',
  variant = 'secondary',
  loading = false,
  disabled = false,
}: FileButtonProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        aria-label={label}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // Cleared so picking the same file again still fires a change.
          event.currentTarget.value = '';
          if (file) {
            onSelect(file);
          }
        }}
      />
      <Button
        variant={variant}
        icon={icon}
        loading={loading}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {label}
      </Button>
    </>
  );
}
