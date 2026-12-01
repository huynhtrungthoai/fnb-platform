import { z } from 'zod';

import { checkModifierGroup, localizedTextSchema, priceSchema } from '@fnb/contract';

import type { CreateModifierGroup, ModifierGroup } from '@fnb/contract';

/** A whole number typed as text, within `min`–`max`. */
const count = (min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max, {
      error: 'count',
    })
    .transform(Number);

const optionFormSchema = z.object({
  /** Set for an option that already exists. */
  id: z.string().optional(),
  name: localizedTextSchema,
  priceDelta: priceSchema.nullable(),
  isDefault: z.boolean(),
});

/** Fields of the modifier group panel (MENU-20 → 22). */
export const modifierGroupFormSchema = z
  .object({
    name: localizedTextSchema,
    minSelect: count(0, 50),
    maxSelect: count(1, 50),
    /** Off: each option once; on: up to `maxRepeat` times (MENU-22). */
    allowRepeat: z.boolean(),
    maxRepeat: count(2, 10),
    modifiers: z.array(optionFormSchema).min(1, { error: 'noOptions' }).max(50),
  })
  .superRefine((value, context) => {
    // The shared rules (11) on what the form would send.
    for (const issue of checkModifierGroup(value)) {
      context.addIssue({ code: 'custom', path: [issue.path], message: issue.rule });
    }
  });

/** Values of the panel while editing. */
export type ModifierGroupFormInput = z.input<typeof modifierGroupFormSchema>;

/** Values of the panel once valid. */
export type ModifierGroupFormOutput = z.output<typeof modifierGroupFormSchema>;

/** Panel values of a group, or of a new one: optional, pick at most one. */
export function modifierGroupFormValues(group: ModifierGroup | null): ModifierGroupFormInput {
  return {
    name: group?.name ?? { vi: '' },
    minSelect: String(group?.minSelect ?? 0),
    maxSelect: String(group?.maxSelect ?? 1),
    allowRepeat: (group?.maxRepeat ?? 1) > 1,
    maxRepeat: String(Math.max(group?.maxRepeat ?? 2, 2)),
    modifiers: (group?.modifiers ?? []).map((option) => ({
      id: option.id,
      name: option.name,
      priceDelta: option.priceDelta,
      isDefault: option.isDefault,
    })),
  };
}

/** Body of `POST` or `PATCH /modifier-groups` from valid panel values. */
export function modifierGroupInput(values: ModifierGroupFormOutput): CreateModifierGroup {
  return {
    name: values.name,
    minSelect: values.minSelect,
    maxSelect: values.maxSelect,
    maxRepeat: values.allowRepeat ? values.maxRepeat : 1,
    modifiers: values.modifiers.map((option) => ({
      ...(option.id ? { id: option.id } : {}),
      name: option.name,
      // An empty extra price is a free option.
      priceDelta: option.priceDelta ?? 0,
      isDefault: option.isDefault,
    })),
  };
}
