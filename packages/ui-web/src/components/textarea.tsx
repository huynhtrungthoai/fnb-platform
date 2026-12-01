import { useId } from 'react';

import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { TextareaHTMLAttributes } from 'react';

export interface TextareaProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'value' | 'onChange'
> {
  /** Visible label; every control has one. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
}

/** Multi-line text field, such as a product description. */
export function Textarea({
  label,
  value,
  onChange,
  hint,
  error,
  disabled,
  className,
  id,
  rows = 3,
  ...rest
}: TextareaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const messageId = `${fieldId}-message`;
  const hasError = Boolean(error);
  const message = error ?? hint;
  return (
    <div className={cn('flex flex-col gap-1', className)}>
      <label htmlFor={fieldId} className="text-text text-sm font-medium">
        {label}
      </label>
      <textarea
        {...rest}
        id={fieldId}
        rows={rows}
        value={value}
        disabled={disabled}
        aria-invalid={hasError || undefined}
        aria-describedby={message ? messageId : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={cn(
          'rounded-control bg-bg text-control text-text placeholder:text-text-subtle border px-3 py-2',
          'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
          hasError ? 'border-danger' : 'border-border-strong',
          disabled ? 'opacity-50' : '',
        )}
      />
      {message ? (
        <p
          id={messageId}
          className={cn(
            'flex items-center gap-1 text-sm',
            hasError ? 'text-danger-text' : 'text-text-muted',
          )}
        >
          {hasError ? <Icon name="circle-alert" size={16} /> : null}
          <span>{message}</span>
        </p>
      ) : null}
    </div>
  );
}
