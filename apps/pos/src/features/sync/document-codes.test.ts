import { beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../lib/db';
import { loadShift, saveShift } from '../shift/shift-store';
import { applyDocumentCodes, isFinalCode, provisionalCode } from './document-codes';

import type { LocalShift } from '../shift/shift-store';
import type { SyncCommand } from '@fnb/contract';

const SHIFT: LocalShift = {
  id: '00000000-0000-7000-8000-000000000001',
  code: 'CA-Q1-P01-0003',
  status: 'open',
  openedAt: '2026-12-02T02:00:00.000Z',
  openedBy: 'cashier',
  openedByName: 'Nguyễn Lan',
  openingFloat: 0,
  movements: [
    {
      id: '00000000-0000-7000-8000-000000000002',
      kind: 'pay_in',
      amount: 50_000,
      reason: 'Tiền lẻ',
      at: '2026-12-02T03:00:00.000Z',
      byName: 'Nguyễn Lan',
      approverUserId: null,
      code: 'NT-Q1-P01-0004',
    },
  ],
  closedAt: null,
  countedAmount: null,
  note: null,
};

const command = (id: string, type: string, payloadId: string): SyncCommand => ({
  id,
  seq: 1,
  type,
  aggregateId: SHIFT.id,
  occurredAt: '2026-12-02T03:00:00.000Z',
  catalogVersion: null,
  calcVersion: null,
  payload: { id: payloadId },
});

beforeEach(async () => {
  await db.kv.clear();
});

describe('document codes (M3-41)', () => {
  it('builds provisional codes from the device code and outbox number', () => {
    expect(provisionalCode('refund', 'Q1-P01', 12)).toBe('HT-Q1-P01-0012');
    expect(provisionalCode('refund', null, 12)).toBeNull();
    expect(isFinalCode('HT-Q1-0012')).toBe(true);
    expect(isFinalCode('HT-Q1-P01-0012')).toBe(false);
    expect(isFinalCode(null)).toBe(false);
  });

  it('replaces provisional codes with the ones the server answered', async () => {
    await saveShift(SHIFT);
    const open = '00000000-0000-7000-8000-0000000000a1';
    const move = '00000000-0000-7000-8000-0000000000a2';
    await applyDocumentCodes(
      [
        command(open, 'cash_session.open', SHIFT.id),
        command(move, 'cash_session.movement', SHIFT.movements[0]?.id ?? ''),
      ],
      [
        { id: open, outcome: 'accepted', errorCode: null, documentCode: 'CA-Q1-0005' },
        { id: move, outcome: 'accepted', errorCode: null, documentCode: 'NT-Q1-0002' },
      ],
    );
    const shift = await loadShift();
    expect(shift?.code).toBe('CA-Q1-0005');
    expect(shift?.movements[0]?.code).toBe('NT-Q1-0002');
  });
});
