import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Button } from './button';
import { Icon } from './icon';
import { Spinner } from './spinner';

import type { DragEvent } from 'react';

const DEFAULT_ACCEPT = 'image/jpeg,image/png,image/webp';

export interface ImageUploadProps {
  /** Visible label; every control has one. */
  label: string;
  /** Address of the current image; null shows the drop zone. */
  src: string | null;
  /** A file was picked or dropped; the screen uploads it and sets `src`. */
  onSelect: (file: File) => void;
  /** Takes the image away; leave out when the image cannot be removed. */
  onRemove?: () => void;
  /** Shape of the frame: square for products, 4:3 for banners. */
  aspect?: '1:1' | '4:3';
  /** Shows progress and blocks another pick while the upload runs. */
  uploading?: boolean;
  /** Accepted types and the size limit, under the zone. */
  hint?: string;
  error?: string;
  /** MIME types of the file picker. */
  accept?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Upload one image (03 section 7.3): drag a file onto the frame or pick one; with an image, change
 * or remove it. The component never calls the API: the screen uploads the file.
 */
export function ImageUpload({
  label,
  src,
  onSelect,
  onRemove,
  aspect = '1:1',
  uploading = false,
  hint,
  error,
  accept = DEFAULT_ACCEPT,
  disabled = false,
  className,
}: ImageUploadProps) {
  const { t } = useTranslation('common');
  const id = useId();
  const labelId = `${id}-label`;
  const messageId = `${id}-message`;
  const input = useRef<HTMLInputElement>(null);
  const [isDragOver, setDragOver] = useState(false);
  const isBlocked = disabled || uploading;
  const message = error ?? hint;

  const pick = () => {
    input.current?.click();
  };
  const take = (files: FileList | null) => {
    const file = files?.[0];
    if (file && !isBlocked) {
      onSelect(file);
    }
  };
  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isBlocked) {
      setDragOver(true);
    }
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    take(event.dataTransfer.files);
  };

  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <span id={labelId} className="text-text text-sm font-medium">
        {label}
      </span>
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={message ? messageId : undefined}
        aria-busy={uploading || undefined}
        onDragOver={onDragOver}
        onDragLeave={() => {
          setDragOver(false);
        }}
        onDrop={onDrop}
        className={cn(
          'relative flex flex-col items-center justify-center gap-2 overflow-hidden rounded-lg border p-4 text-center',
          aspect === '1:1' ? 'aspect-square' : 'aspect-4/3',
          src ? 'border-border bg-bg-subtle' : 'border-border-strong bg-bg-subtle border-dashed',
          isDragOver ? 'border-primary bg-primary-subtle' : '',
          error ? 'border-danger' : '',
          disabled ? 'opacity-50' : '',
        )}
      >
        {src ? (
          <img src={src} alt={label} className="absolute inset-0 size-full object-cover" />
        ) : (
          <>
            <Icon name="image" size={24} className="text-text-muted" />
            <span className="text-text-muted text-sm">{t('imageUpload.dropHere')}</span>
          </>
        )}
        {uploading ? (
          <span className="bg-bg/80 absolute inset-0 flex items-center justify-center">
            <Spinner label={t('imageUpload.uploading')} />
          </span>
        ) : null}
        {src ? null : (
          <Button size="sm" onClick={pick} disabled={isBlocked}>
            {t('imageUpload.choose')}
          </Button>
        )}
      </div>
      {src ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon="image" onClick={pick} disabled={isBlocked}>
            {t('imageUpload.change')}
          </Button>
          {onRemove ? (
            <Button size="sm" variant="ghost" icon="trash" onClick={onRemove} disabled={isBlocked}>
              {t('imageUpload.remove')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        disabled={isBlocked}
        onChange={(event) => {
          take(event.target.files);
          // Picking the same file again must fire `change` again.
          event.target.value = '';
        }}
      />
      {message ? (
        <p
          id={messageId}
          className={cn(
            'flex items-center gap-1 text-sm',
            error ? 'text-danger-text' : 'text-text-muted',
          )}
        >
          {error ? <Icon name="circle-alert" size={16} /> : null}
          <span>{message}</span>
        </p>
      ) : null}
    </div>
  );
}
