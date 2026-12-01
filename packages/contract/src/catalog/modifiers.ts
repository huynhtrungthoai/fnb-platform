import { z } from 'zod';

import { localizedTextSchema } from '../localized-text.js';
import { priceSchema } from './products.js';

import type { ValidationIssue } from '../errors.js';

/** An option of a modifier group (MENU-21): "Extra cheese +10.000đ". */
export const modifierSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  /** Added to the item price; 0 for a free choice such as a sauce. */
  priceDelta: priceSchema,
  /** Picked in advance when the item is added on POS. */
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
});

/** An option of a modifier group. */
export type Modifier = z.infer<typeof modifierSchema>;

/**
 * A modifier group (MENU-20, 22), as listed. Required means `minSelect >= 1`. `maxRepeat > 1`
 * lets one option be picked several times ("extra cheese x2").
 */
export const modifierGroupSchema = z.object({
  id: z.uuid(),
  name: localizedTextSchema,
  minSelect: z.number().int().min(0),
  maxSelect: z.number().int().min(1),
  maxRepeat: z.number().int().min(1).max(10),
  isRequired: z.boolean(),
  modifiers: z.array(modifierSchema),
  /** Live products offering the group (MENU-25). */
  usedByCount: z.number().int(),
  updatedAt: z.iso.datetime(),
});

/** A modifier group. */
export type ModifierGroup = z.infer<typeof modifierGroupSchema>;

/** A modifier group with the products that offer it (MENU-25). */
export const modifierGroupDetailSchema = modifierGroupSchema.extend({
  usedBy: z.array(z.object({ id: z.uuid(), name: localizedTextSchema })),
});

/** A modifier group with the products that offer it. */
export type ModifierGroupDetail = z.infer<typeof modifierGroupDetailSchema>;

/** An option in a create or update body: with `id` it edits that option, without it adds one. */
export const modifierInputSchema = z.object({
  id: z.uuid().optional(),
  name: localizedTextSchema,
  priceDelta: priceSchema.default(0),
  isDefault: z.boolean().default(false),
});

/** An option in a create or update body. */
export type ModifierInput = z.infer<typeof modifierInputSchema>;

/** What the selection rules of a group depend on. */
export interface ModifierGroupRules {
  minSelect: number;
  maxSelect: number;
  modifiers: readonly Pick<ModifierInput, 'isDefault'>[];
}

/**
 * Selection rules of a modifier group (11, "Quy tắc nghiệp vụ"), shared by the Admin form and
 * the API: `0 <= min <= max`, the minimum is reachable with the options there are, and the
 * options picked in advance do not exceed the maximum.
 */
export function checkModifierGroup(group: ModifierGroupRules): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (group.minSelect > group.maxSelect) {
    issues.push({ path: 'minSelect', rule: 'above_max' });
  }
  if (group.minSelect > group.modifiers.length) {
    issues.push({ path: 'minSelect', rule: 'above_options' });
  }
  if (group.modifiers.filter((modifier) => modifier.isDefault).length > group.maxSelect) {
    issues.push({ path: 'modifiers', rule: 'too_many_defaults' });
  }
  return issues;
}

const groupFields = {
  name: localizedTextSchema,
  minSelect: z.number().int().min(0).max(50),
  maxSelect: z.number().int().min(1).max(50),
  maxRepeat: z.number().int().min(1).max(10),
  /** The full list, in display order; options left out are deleted. */
  modifiers: z.array(modifierInputSchema).min(1).max(50),
};

/** Body of `POST /modifier-groups`. */
export const createModifierGroupSchema = z
  .object({
    ...groupFields,
    minSelect: groupFields.minSelect.default(0),
    maxSelect: groupFields.maxSelect.default(1),
    maxRepeat: groupFields.maxRepeat.default(1),
  })
  .superRefine((group, context) => {
    for (const issue of checkModifierGroup(group)) {
      context.addIssue({
        code: 'custom',
        path: [issue.path],
        message: issue.rule,
        params: { rule: issue.rule },
      });
    }
  });

/** Body of `POST /modifier-groups`. */
export type CreateModifierGroup = z.infer<typeof createModifierGroupSchema>;

/**
 * Body of `PATCH /modifier-groups/:id`; fields left out stay as they are. The rules are checked
 * by the API on the group as it would be after the change.
 */
export const updateModifierGroupSchema = z.object(groupFields).partial();

/** Body of `PATCH /modifier-groups/:id`. */
export type UpdateModifierGroup = z.infer<typeof updateModifierGroupSchema>;

/** Body of `PUT /products/:id/modifier-groups` (MENU-23): the groups offered, in order. */
export const setProductModifierGroupsSchema = z.object({
  groupIds: z.array(z.uuid()).max(20),
});

/** Body of `PUT /products/:id/modifier-groups`. */
export type SetProductModifierGroups = z.infer<typeof setProductModifierGroupsSchema>;
