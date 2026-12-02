import { useTranslation } from 'react-i18next';

import { errorMessageKey } from '@fnb/api-client';
import { errorCodeSchema } from '@fnb/contract';

/** Text of an error code in the current language; unknown codes get the generic message. */
export function useErrorCodeText() {
  const { t } = useTranslation('errors');
  return (code: string | null | undefined, params: Record<string, unknown> = {}): string => {
    const known = errorCodeSchema.safeParse(code);
    if (known.success) {
      return t(known.data, params);
    }
    return code === 'NETWORK_ERROR' ? t('network') : t('generic', { code: code ?? '' });
  };
}

/** Translated message of an API error (plans/40-i18n-copy.md section 5); never the server's text. */
export function useApiErrorMessage() {
  const codeText = useErrorCodeText();
  return (error: unknown): string => {
    const { key, params } = errorMessageKey(error);
    return codeText(
      key === 'errors:network' ? 'NETWORK_ERROR' : key.slice('errors:'.length),
      params,
    );
  };
}
