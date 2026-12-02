import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Button } from './button';
import { DangerButton } from './danger-button';
import { Dialog } from './dialog';
import { Input } from './input';

import type { IconName } from './icon';

/** A configured reason offered as a chip (POS-24). */
export interface ConfirmReason {
  id: string;
  label: string;
}

/** What the confirm button sends back. */
export interface ConfirmResult {
  /** Text of the chosen chip or the typed reason; empty when no reason was asked. */
  reason: string;
  /** Id of the chip picked, null when typed. */
  reasonId: string | null;
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (result: ConfirmResult) => void;
  /** `danger` for actions that are hard to undo (docs/ui-rules.md section 5). */
  tone?: 'default' | 'danger';
  title: string;
  description?: string;
  confirmLabel: string;
  confirmIcon?: IconName;
  /** Configured reasons shown as chips; the cashier may also type one. */
  reasons?: readonly ConfirmReason[];
  /** The confirm button stays off until a reason is picked or typed. */
  reasonRequired?: boolean;
  reasonLabel?: string;
  loading?: boolean;
}

/** Asks before an action runs, optionally with a reason. The danger tone fills its confirm button. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  tone = 'default',
  title,
  description,
  confirmLabel,
  confirmIcon = 'triangle-alert',
  reasons = [],
  reasonRequired = false,
  reasonLabel,
  loading = false,
}: ConfirmDialogProps) {
  const { t } = useTranslation('common');
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const picked = reasons.find((reason) => reason.id === reasonId);
  const reason = (picked?.label ?? typed).trim();
  const isBlocked = reasonRequired && reason.length === 0;
  const asksReason = reasonRequired || reasons.length > 0;

  const reset = () => {
    setReasonId(null);
    setTyped('');
  };
  const close = () => {
    reset();
    onClose();
  };
  const confirm = () => {
    onConfirm({ reason, reasonId: picked ? picked.id : null });
    reset();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      {...(description ? { description } : {})}
      size="sm"
      footer={
        <>
          <Button onClick={close} disabled={loading}>
            {t('actions.cancel')}
          </Button>
          {tone === 'danger' ? (
            <DangerButton
              variant="solid"
              icon={confirmIcon}
              loading={loading}
              disabled={isBlocked}
              onClick={confirm}
            >
              {confirmLabel}
            </DangerButton>
          ) : (
            <Button variant="primary" loading={loading} disabled={isBlocked} onClick={confirm}>
              {confirmLabel}
            </Button>
          )}
        </>
      }
    >
      {asksReason ? (
        <div className="flex flex-col gap-3">
          {reasons.length > 0 ? (
            <div
              role="radiogroup"
              aria-label={reasonLabel ?? t('confirm.reason')}
              className="flex flex-wrap gap-2"
            >
              {reasons.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={item.id === reasonId}
                  onClick={() => {
                    setReasonId(item.id === reasonId ? null : item.id);
                  }}
                  className={cn(
                    'h-touch-min rounded-full border px-4 text-base',
                    'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
                    item.id === reasonId
                      ? 'border-primary bg-primary-subtle text-primary-text font-semibold'
                      : 'border-border-strong bg-bg text-text active:bg-bg-muted',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
          <Input
            label={reasonLabel ?? t('confirm.reason')}
            value={picked ? '' : typed}
            disabled={picked !== undefined}
            onChange={(value) => {
              setTyped(value);
            }}
          />
        </div>
      ) : null}
    </Dialog>
  );
}
