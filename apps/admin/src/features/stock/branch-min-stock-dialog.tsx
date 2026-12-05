import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSetBranchMinStock } from '@fnb/api-client';
import { formatQuantity, localize, resolveLocale } from '@fnb/i18n';
import { Button, Dialog, toast } from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { QuantityInput } from '../../shared-components/quantity-input';

import type { StockLevel, StockRow } from '@fnb/contract';

export interface BranchMinStockDialogProps {
  row: StockRow;
  /** The working branch's stock of the ingredient. */
  level: StockLevel;
  branchName: string;
  onClose: () => void;
}

/**
 * The working branch's own minimum of an ingredient (INV-44, M6-15). Without one, the
 * ingredient's default applies.
 */
export function BranchMinStockDialog({
  row,
  level,
  branchName,
  onClose,
}: BranchMinStockDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const save = useSetBranchMinStock();
  const [minStock, setMinStock] = useState<number | null>(level.minStock);
  const name = localize(row.name, locale);
  const submit = (value: number | null) => {
    save.mutate(
      { ingredientId: row.ingredientId, minStock: value },
      {
        onSuccess: () => {
          toast({ tone: 'success', message: t('stock.min.saved', { name, branch: branchName }) });
          onClose();
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };
  return (
    <Dialog
      open
      size="sm"
      onClose={onClose}
      title={t('stock.min.title', { name, branch: branchName })}
      description={t('stock.min.description', {
        quantity: formatQuantity(row.minStock, row.baseUnit, locale),
      })}
      footer={
        <>
          {level.isBranchMinStock ? (
            <Button
              loading={save.isPending}
              onClick={() => {
                submit(null);
              }}
            >
              {t('stock.min.useDefault')}
            </Button>
          ) : null}
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            loading={save.isPending}
            disabled={minStock === null}
            onClick={() => {
              submit(minStock);
            }}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <QuantityInput
        label={t('stock.min.field')}
        value={minStock}
        unit={localize(row.baseUnit, locale)}
        onChange={setMinStock}
        hint={level.isBranchMinStock ? t('stock.min.ownHint') : t('stock.min.defaultHint')}
      />
    </Dialog>
  );
}
