import { useTranslation } from 'react-i18next';

import { Badge } from '@fnb/ui-pos';

export interface DocumentCodeProps {
  /** `CA-Q1-0005`, or the device's provisional `CA-Q1-P01-0012`. */
  code: string;
  /** True until the server gave the real code (M3-41): marked "provisional". */
  isProvisional: boolean;
}

/** The code of a session, voucher or refund, marked while it is still the device's own. */
export function DocumentCode({ code, isProvisional }: DocumentCodeProps) {
  const { t } = useTranslation('pos');
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <code className="text-text-muted text-sm">{code}</code>
      {isProvisional ? (
        <Badge tone="warning" icon="clock">
          {t('documents.provisional')}
        </Badge>
      ) : null}
    </span>
  );
}
