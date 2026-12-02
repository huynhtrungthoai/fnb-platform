import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { ApprovalDialog } from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { approversFor, checkApproverPin, needsApproval } from './approval';

import type { Requirement } from './approval';

interface Pending {
  requirement: Requirement;
  action: string;
  onApproved: (approverUserId: string | null) => void;
}

/**
 * Runs an action that may need a manager on the spot (06 section 6): straight away when the
 * person working may do it, otherwise after an approver types their PIN in `ApprovalDialog`.
 * Works offline: PINs are checked against the snapshot.
 */
export function useApproval() {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const session = useStore(sessionStore);
  const snapshot = useStore(snapshotStore);
  const [pending, setPending] = useState<Pending | null>(null);

  /** Calls `onApproved(null)` at once, or with the approver's id once approved. */
  const request = (
    requirement: Requirement,
    action: string,
    onApproved: (approverUserId: string | null) => void,
  ) => {
    if (!needsApproval(session, requirement)) {
      onApproved(null);
      return;
    }
    setPending({ requirement, action, onApproved });
  };

  const approvers = pending
    ? approversFor(snapshot, pending.requirement, session?.userId ?? null).map((person) => ({
        id: person.userId,
        name: person.fullName,
        role: localize(person.roleName, locale),
        isLocked: person.isLocked,
      }))
    : [];

  const dialog = (
    <ApprovalDialog
      open={pending !== null}
      action={pending?.action ?? ''}
      approvers={approvers}
      onClose={() => {
        setPending(null);
      }}
      onApprove={async (approverId, pin) => {
        const problem = await checkApproverPin(snapshot, approverId, pin);
        if (problem === null) {
          pending?.onApproved(approverId);
          setPending(null);
          return null;
        }
        switch (problem) {
          case 'wrong_pin':
            return t('approval.errors.wrongPin');
          case 'locked':
            return t('approval.errors.locked');
          case 'unavailable':
            return t('approval.errors.unavailable');
        }
      }}
    />
  );

  return { request, dialog };
}
