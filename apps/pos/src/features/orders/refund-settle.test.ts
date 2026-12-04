import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createPosDatabase } from '../../lib/db';
import { createFakeApi, tokens } from '../../test/fake-api';
import { makeStaff } from '../../test/fixtures';
import { getLocalOrder, localOrderSchema, saveLocalOrder } from '../payment/order-history';
import { createSyncEngine } from '../sync/sync-engine';
import { listBranchRefunds } from './branch-refunds';
import { giveBranchRefund, giveRefund, settleRefund } from './refund';

import type { PosDatabase } from '../../lib/db';
import type { FakeHandler } from '../../test/fake-api';
import type { StaffSession } from '../session/session-store';
import type { SyncEngine } from '../sync/sync-engine';
import type { RefundRequest } from './refund';
import type { SyncCommand } from '@fnb/contract';

/**
 * D-62: an online refund waits for the server. Above what is left (another device refunded the
 * order first) the server rejects it and the device rolls it back; no answer turns it offline.
 */

let database: PosDatabase;
let engine: SyncEngine;
let counter = 0;
const staff = makeStaff();
const session: StaffSession = {
  userId: staff.userId,
  fullName: staff.fullName,
  roleName: staff.roleName,
  permissions: staff.permissions,
  limits: staff.limits,
  isOffline: false,
  unlockedAt: '2026-12-02T03:00:00.000Z',
};
const SHIFT_ID = '00000000-0000-7000-8000-0000000000c2';

function commandsOf(body: unknown): SyncCommand[] {
  return (body as { commands?: SyncCommand[] } | null)?.commands ?? [];
}

/** The server refuses every refund above what is left. */
const rejecting: FakeHandler = (request) => ({
  status: 200,
  body: {
    data: {
      results: commandsOf(request.body).map((command) => ({
        id: command.id,
        outcome: 'rejected',
        errorCode: 'REFUND_QUANTITY_INVALID',
        documentCode: null,
      })),
      contiguousSeq: commandsOf(request.body).at(-1)?.seq ?? 0,
    },
  },
});

function useServer(handler: FakeHandler) {
  const fake = createFakeApi(handler);
  fake.api.http.tokenStore.set(tokens());
  engine = createSyncEngine({ api: fake.api, database });
  return fake;
}

/**
 * D-65: the server rejected the online copy; a copy that says the cash was given is recorded,
 * flagged, with the branch code.
 */
function answerOf(command: SyncCommand) {
  return command.payload.cashHandedOut === true
    ? {
        id: command.id,
        outcome: 'flagged' as const,
        errorCode: 'REFUND_AFTER_REJECT',
        documentCode: 'HT-Q1-0002',
      }
    : {
        id: command.id,
        outcome: 'rejected' as const,
        errorCode: 'REFUND_QUANTITY_INVALID',
        documentCode: null,
      };
}

const recordingHandedOut: FakeHandler = (request) => ({
  status: 200,
  body: {
    data: {
      results: commandsOf(request.body).map(answerOf),
      contiguousSeq: commandsOf(request.body).at(-1)?.seq ?? 0,
    },
  },
});

beforeEach(() => {
  counter += 1;
  database = createPosDatabase(`refund-settle-${counter}`);
});

afterEach(async () => {
  engine.stop();
  await database.delete();
});

const order = localOrderSchema.parse({
  id: '00000000-0000-7000-8000-0000000000c1',
  orderType: 'takeaway',
  cart: { lines: [], note: null },
  invoiceNumber: 'Q1-P01-000001',
  customerName: null,
  customerPhone: null,
  deliveryAddress: null,
  guestCount: null,
  surcharges: [],
  lineDiscounts: {},
  orderDiscount: null,
  synced: null,
  payments: [],
  total: 29_000,
  queueNumber: null,
  queuePrefix: null,
  cashierName: 'Nguyễn Lan',
  cashSessionId: null,
  businessDate: '2026-12-02',
  paidAt: '2026-12-02T04:00:00.000Z',
  createdAt: '2026-12-02T04:00:00.000Z',
  updatedAt: '2026-12-02T04:00:00.000Z',
});

const request: RefundRequest = {
  plan: { isFull: true, lines: [], amount: 29_000, left: 29_000 },
  reason: 'Khách đổi ý',
  reasonId: null,
  approverUserId: null,
  approverName: null,
};

const context = (isOnline: boolean) => ({
  session,
  engine,
  database,
  deviceCode: 'Q1-P01',
  cashSessionId: SHIFT_ID,
  isOnline,
});

describe('online refunds the server rejects (D-62)', () => {
  it('rolls back a refund of an order of this device and settles the command', async () => {
    useServer(rejecting);
    await saveLocalOrder(order, database);
    const saved = await giveRefund(order, request, context(true));
    const refundId = saved.refunds[0]?.id ?? '';
    const [entry] = await engine.listOpen();
    expect(entry?.payload).toMatchObject({ isOnline: true, amount: 29_000, items: null });

    const settled = await settleRefund(saved, refundId, context(true));
    expect(settled.outcome).toEqual({ status: 'refused', errorCode: 'REFUND_QUANTITY_INVALID' });
    // The shift no longer counts it: the refund is off the order.
    expect(settled.order.refunds).toEqual([]);
    expect((await getLocalOrder(order.id, database))?.refunds).toEqual([]);
    // Handled on the spot: it does not stay as a failed command on the sync screen.
    expect(await engine.listOpen()).toEqual([]);
    expect(engine.state.get().failed).toBe(0);
  });

  it('drops a refund of another device’s order the server rejects', async () => {
    useServer(rejecting);
    const outcome = await giveBranchRefund(
      {
        orderId: order.id,
        invoiceNumber: 'Q1-P02-000041',
        lines: [],
        paidAmount: 29_000,
        refundedAmount: 0,
      },
      request,
      context(true),
    );
    expect(outcome).toEqual({ status: 'refused', errorCode: 'REFUND_QUANTITY_INVALID' });
    expect(await listBranchRefunds(database)).toEqual([]);
  });

  it('turns the command offline and keeps the refund when the push gets no answer', async () => {
    useServer(() => null);
    await saveLocalOrder(order, database);
    const saved = await giveRefund(order, request, context(true));
    const refundId = saved.refunds[0]?.id ?? '';
    const settled = await settleRefund(saved, refundId, context(true));
    expect(settled.outcome.status).toBe('pending');
    expect(settled.order.refunds).toHaveLength(1);
    const [entry] = await engine.listOpen();
    // Sent later, the server records it (flagged if above what is left): the cash was given.
    expect(entry?.payload).toMatchObject({ isOnline: false, amount: 29_000 });
  });

  it('keeps an offline refund the server rejects: the cash was already given', async () => {
    useServer(rejecting);
    await saveLocalOrder(order, database);
    const saved = await giveRefund(order, request, context(false));
    const settled = await settleRefund(saved, saved.refunds[0]?.id ?? '', context(false));
    expect(settled.outcome.status).toBe('pending');
    expect(settled.order.refunds).toHaveLength(1);
  });
});

describe('refunds whose cash was given after a lost answer (D-65)', () => {
  it('marks the command as cash given and gets it recorded after the server rejected it', async () => {
    let isLost = true;
    useServer((sent) => (isLost ? null : recordingHandedOut(sent)));
    await saveLocalOrder(order, database);
    const saved = await giveRefund(order, request, context(true));
    const refundId = saved.refunds[0]?.id ?? '';
    // The server rejected the online copy, but its answer never came back.
    const settled = await settleRefund(saved, refundId, context(true));
    expect(settled.outcome.status).toBe('pending');
    const [entry] = await engine.listOpen();
    expect(entry?.payload).toMatchObject({ isOnline: false, cashHandedOut: true });

    isLost = false;
    await engine.pushNow();
    // Recorded and flagged: never left among the rejected commands.
    expect(await engine.listOpen()).toEqual([]);
    expect(engine.state.get().failed).toBe(0);
    const stored = await getLocalOrder(order.id, database);
    expect(stored?.refunds.map((refund) => refund.code)).toEqual(['HT-Q1-0002']);
  });

  it('sends a refund again at once when a push still carrying its online copy is rejected', async () => {
    const fake = useServer(recordingHandedOut);
    await saveLocalOrder(order, database);
    const saved = await giveRefund(order, request, context(true));
    const sent: SyncCommand[][] = [];
    const push = vi.spyOn(fake.api.sync, 'push').mockImplementation(async (commands) => {
      sent.push([...commands]);
      if (sent.length === 1) {
        // The network dropped for the refund: the device turned it offline and gave the cash
        // while this push, carrying the online copy, was still running.
        await engine.markOffline(commands[0]?.id ?? '');
      }
      return {
        results: commands.map(answerOf),
        contiguousSeq: commands.at(-1)?.seq ?? 0,
      };
    });
    await engine.push();
    expect(push).toHaveBeenCalledTimes(2);
    expect(sent[0]?.[0]?.payload).toMatchObject({ isOnline: true });
    expect(sent[1]?.[0]?.payload).toMatchObject({ isOnline: false, cashHandedOut: true });
    expect(await engine.listOpen()).toEqual([]);
    expect(engine.state.get().failed).toBe(0);
    expect((await getLocalOrder(order.id, database))?.refunds[0]?.id).toBe(saved.refunds[0]?.id);
  });

  it('leaves a rejection of a copy that already said the cash was given', async () => {
    useServer(rejecting);
    await saveLocalOrder(order, database);
    const saved = await giveRefund(order, request, context(true));
    const [entry] = await engine.listOpen();
    await engine.markOffline(entry?.id ?? '');
    await engine.push();
    // No loop: a manager looks at it on the sync screen.
    const open = await engine.listOpen();
    expect(open.map((row) => row.status)).toEqual(['failed']);
    expect(saved.refunds).toHaveLength(1);
  });
});
