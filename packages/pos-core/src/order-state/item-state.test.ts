import { describe, expect, it } from 'vitest';

import { getItemVoidRequirement, transitionItem } from './item-state.js';

describe('transitionItem', () => {
  it('moves forward through the kitchen, allowing skipped steps', () => {
    expect(transitionItem('pending', 'send')).toEqual({ ok: true, status: 'sent' });
    expect(transitionItem('sent', 'start')).toEqual({ ok: true, status: 'preparing' });
    expect(transitionItem('preparing', 'ready')).toEqual({ ok: true, status: 'ready' });
    expect(transitionItem('ready', 'serve')).toEqual({ ok: true, status: 'served' });
    expect(transitionItem('sent', 'serve')).toEqual({ ok: true, status: 'served' });
  });

  it('never moves back or skips the kitchen', () => {
    expect(transitionItem('pending', 'serve').ok).toBe(false);
    expect(transitionItem('ready', 'start').ok).toBe(false);
    expect(transitionItem('sent', 'send').ok).toBe(false);
    expect(transitionItem('served', 'serve').ok).toBe(false);
    expect(transitionItem('voided', 'send').ok).toBe(false);
  });

  it('voids anything not yet served', () => {
    expect(transitionItem('pending', 'void')).toEqual({ ok: true, status: 'voided' });
    expect(transitionItem('ready', 'void')).toEqual({ ok: true, status: 'voided' });
    expect(transitionItem('served', 'void').ok).toBe(false);
    expect(transitionItem('voided', 'void').ok).toBe(false);
  });
});

describe('getItemVoidRequirement', () => {
  it('needs a permission once the kitchen has the item (POS-20, POS-21)', () => {
    expect(getItemVoidRequirement('pending')).toBe('free');
    expect(getItemVoidRequirement('sent')).toBe('needs_permission');
    expect(getItemVoidRequirement('preparing')).toBe('needs_permission');
    expect(getItemVoidRequirement('ready')).toBe('needs_permission');
    expect(getItemVoidRequirement('served')).toBe('not_allowed');
  });
});
