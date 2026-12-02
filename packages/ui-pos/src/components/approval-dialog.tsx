import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Dialog } from './dialog';
import { PinInput } from './pin-input';
import { Spinner } from './spinner';
import { StaffPicker } from './staff-picker';

import type { StaffSummary } from './staff-picker';

export interface ApprovalDialogProps {
  open: boolean;
  onClose: () => void;
  /** What needs approval, for example "Giảm 20% vượt hạn mức 10%". */
  action: string;
  /** People who may approve it on this device (from the offline snapshot). */
  approvers: readonly StaffSummary[];
  /**
   * Checks the approver's PIN. Resolves to null when approved, or to the message to show (wrong
   * PIN, locked). Works offline: the app checks against the snapshot (06 section 7.3).
   */
  onApprove: (approverId: string, pin: string) => Promise<string | null>;
}

/** A manager approves on the spot with their PIN (06 section 6). */
export function ApprovalDialog({
  open,
  onClose,
  action,
  approvers,
  onApprove,
}: ApprovalDialogProps) {
  const { t } = useTranslation('common');
  const [approverId, setApproverId] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [isChecking, setIsChecking] = useState(false);
  const approver = approvers.find((person) => person.id === approverId);

  const close = () => {
    setApproverId(null);
    setPin('');
    setError(undefined);
    onClose();
  };

  const submit = async (typed: string) => {
    if (!approverId) {
      return;
    }
    setIsChecking(true);
    try {
      const problem = await onApprove(approverId, typed);
      if (problem === null) {
        setApproverId(null);
        setPin('');
        setError(undefined);
      } else {
        setError(problem);
        setPin('');
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={t('posUi.approval.title')}
      description={action}
      size="md"
    >
      {approvers.length === 0 ? (
        <p className="text-text-muted text-base">{t('posUi.approval.noApprover')}</p>
      ) : approver ? (
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            className="h-touch-min text-text-muted text-base underline-offset-4 active:underline"
            onClick={() => {
              setApproverId(null);
              setPin('');
              setError(undefined);
            }}
          >
            {t('posUi.approval.changeApprover', { name: approver.name })}
          </button>
          <PinInput
            value={pin}
            onChange={(value) => {
              setPin(value);
              setError(undefined);
            }}
            onComplete={(typed) => void submit(typed)}
            disabled={isChecking}
            label={t('posUi.approval.pinOf', { name: approver.name })}
            {...(error ? { error } : {})}
          />
          {isChecking ? <Spinner label={t('posUi.approval.checking')} /> : null}
        </div>
      ) : (
        <StaffPicker
          label={t('posUi.approval.pickApprover')}
          staff={approvers}
          selectedId={approverId}
          onSelect={setApproverId}
        />
      )}
    </Dialog>
  );
}
