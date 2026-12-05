import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCreateStockAdjustment, useCreateStockIssue, useIngredients } from '@fnb/api-client';
import {
  createStockAdjustmentSchema,
  createStockIssueSchema,
  stockIssueReasonSchema,
} from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import { Button, Dialog, IconButton, Input, Select, Textarea, toast } from '@fnb/ui-web';
import { uuidv7 } from '@fnb/utils';

import { useApiErrorMessage } from '../../lib/form-errors';
import { Notice } from '../../shared-components/notice';
import { QuantityInput } from '../../shared-components/quantity-input';

import type { StockIssueReason } from '@fnb/contract';

interface Line {
  key: string;
  ingredientId: string;
  quantity: number | null;
  note: string;
}

const newLine = (index: number): Line => ({
  key: `line-${String(index)}-${String(Date.now())}`,
  ingredientId: '',
  quantity: null,
  note: '',
});

export interface StockIssueDialogProps {
  /** `issue`: a write-off (XH, INV-23); `adjustment`: signed changes (DC, INV-24). */
  kind: 'issue' | 'adjustment';
  onClose: () => void;
}

/**
 * Writes stock off or adjusts it. Both are booked at once at the average cost; the id is made
 * here so sending twice books once. A mistake is reversed from the document.
 */
export function StockIssueDialog({ kind, onClose }: StockIssueDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const ingredients = useIngredients();
  const createIssue = useCreateStockIssue();
  const createAdjustment = useCreateStockAdjustment();
  const [id] = useState(() => uuidv7());
  const [reason, setReason] = useState<StockIssueReason>('damaged');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([newLine(0)]);
  const [isSubmitted, setSubmitted] = useState(false);
  const byId = new Map((ingredients.data ?? []).map((row) => [row.id, row]));
  const body = {
    id,
    note: note.trim() === '' ? null : note.trim(),
    lines: lines.map((line) => ({
      ingredientId: line.ingredientId,
      quantity: line.quantity ?? 0,
      note: line.note.trim() === '' ? null : line.note.trim(),
    })),
  };
  const issue = createStockIssueSchema.safeParse({ ...body, reason });
  const adjustment = createStockAdjustmentSchema.safeParse(body);
  const isValid = kind === 'issue' ? issue.success : adjustment.success;
  const busy = createIssue.isPending || createAdjustment.isPending;

  const setLine = (key: string, patch: Partial<Line>) => {
    setLines((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };
  const submit = () => {
    setSubmitted(true);
    const onSuccess = (document: { code: string }) => {
      toast({ tone: 'success', message: t('issues.saved', { code: document.code }) });
      onClose();
    };
    const onError = (error: unknown) => {
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    };
    if (kind === 'issue' && issue.success) {
      createIssue.mutate(issue.data, { onSuccess, onError });
    } else if (kind === 'adjustment' && adjustment.success) {
      createAdjustment.mutate(adjustment.data, { onSuccess, onError });
    }
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={kind === 'issue' ? t('issues.newIssueTitle') : t('issues.newAdjustmentTitle')}
      description={
        kind === 'issue' ? t('issues.newIssueDescription') : t('issues.newAdjustmentDescription')
      }
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button variant="primary" icon="check" loading={busy} onClick={submit}>
            {t('issues.book')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {kind === 'issue' ? (
          <Select
            label={t('issues.reason')}
            options={stockIssueReasonSchema.options.map((value) => ({
              value,
              label: t(`issues.reasons.${value}`),
            }))}
            value={reason}
            onChange={(value) => {
              const parsed = stockIssueReasonSchema.safeParse(value);
              setReason(parsed.success ? parsed.data : 'other');
            }}
          />
        ) : null}
        <Textarea
          label={kind === 'issue' ? t('issues.note') : t('issues.adjustmentNote')}
          value={note}
          maxLength={500}
          onChange={setNote}
          error={
            isSubmitted && kind === 'adjustment' && note.trim() === ''
              ? t('issues.errors.note')
              : undefined
          }
        />
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-semibold">{t('issues.lines')}</legend>
          {kind === 'adjustment' ? (
            <p className="text-text-muted text-sm">{t('issues.signedHint')}</p>
          ) : null}
          {lines.map((line, index) => {
            const ingredient = byId.get(line.ingredientId);
            return (
              <div key={line.key} className="flex flex-col gap-2 md:flex-row md:items-start">
                <div className="min-w-0 grow">
                  <Select
                    label={t('issues.ingredient', { index: index + 1 })}
                    options={(ingredients.data ?? []).map((row) => ({
                      value: row.id,
                      label: `${localize(row.name, locale)} · ${row.code}`,
                    }))}
                    value={line.ingredientId}
                    placeholder={t('recipes.pickIngredient')}
                    onChange={(ingredientId) => {
                      setLine(line.key, { ingredientId });
                    }}
                  />
                </div>
                <QuantityInput
                  label={t('issues.quantity')}
                  value={line.quantity}
                  unit={localize(ingredient?.baseUnit, locale)}
                  allowNegative={kind === 'adjustment'}
                  onChange={(quantity) => {
                    setLine(line.key, { quantity });
                  }}
                />
                <Input
                  label={t('issues.lineNote')}
                  value={line.note}
                  maxLength={200}
                  onChange={(value) => {
                    setLine(line.key, { note: value });
                  }}
                />
                <IconButton
                  icon="trash"
                  label={t('issues.removeLine', { index: index + 1 })}
                  disabled={lines.length === 1}
                  onClick={() => {
                    setLines((rows) => rows.filter((row) => row.key !== line.key));
                  }}
                />
              </div>
            );
          })}
          <div>
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                setLines((rows) => [...rows, newLine(rows.length)]);
              }}
            >
              {t('recipes.addLine')}
            </Button>
          </div>
        </fieldset>
        {isSubmitted && !isValid ? (
          <Notice tone="danger">
            {kind === 'issue' ? t('issues.errors.issueLines') : t('issues.errors.adjustmentLines')}
          </Notice>
        ) : null}
      </div>
    </Dialog>
  );
}
