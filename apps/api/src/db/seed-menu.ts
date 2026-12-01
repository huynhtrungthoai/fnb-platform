import {
  categories,
  modifierGroups,
  modifiers,
  productModifierGroups,
  products,
  productVariants,
} from '../modules/catalog/schema.js';

import type { Env } from '../config/env.js';
import type { Database } from './database.js';
import type { CategoryColor, LocalizedText, ProductKind } from '@fnb/contract';

interface SampleGroup {
  key: string;
  name: LocalizedText;
  minSelect: number;
  maxSelect: number;
  maxRepeat?: number;
  options: { name: LocalizedText; priceDelta?: number; isDefault?: boolean }[];
}

interface SampleProduct {
  sku: string;
  name: LocalizedText;
  description?: LocalizedText;
  kind?: ProductKind;
  price?: number;
  variants?: { name: LocalizedText; price: number; sku: string }[];
  groups?: string[];
}

interface SampleCategory {
  name: LocalizedText;
  color: CategoryColor;
  products: SampleProduct[];
  children?: SampleCategory[];
}

const SAMPLE_GROUPS: SampleGroup[] = [
  {
    key: 'sauce',
    name: { vi: 'Chọn sốt', en: 'Sauce' },
    minSelect: 1,
    maxSelect: 1,
    options: [
      { name: { vi: 'Sốt cay', en: 'Hot sauce' }, isDefault: true },
      { name: { vi: 'Mù tạt mật ong', en: 'Honey mustard' } },
      { name: { vi: 'Sốt cà chua', en: 'Ketchup' } },
    ],
  },
  {
    key: 'toppings',
    name: { vi: 'Thêm topping', en: 'Extra toppings' },
    minSelect: 0,
    maxSelect: 3,
    maxRepeat: 2,
    options: [
      { name: { vi: 'Thêm phô mai', en: 'Extra cheese' }, priceDelta: 10_000 },
      { name: { vi: 'Hành phi', en: 'Fried shallots' }, priceDelta: 5_000 },
      { name: { vi: 'Jalapeño', en: 'Jalapeño' }, priceDelta: 7_000 },
    ],
  },
  {
    key: 'ice',
    name: { vi: 'Mức đá', en: 'Ice' },
    minSelect: 0,
    maxSelect: 1,
    options: [
      { name: { vi: 'Bình thường', en: 'Regular' }, isDefault: true },
      { name: { vi: 'Ít đá', en: 'Less ice' } },
      { name: { vi: 'Không đá', en: 'No ice' } },
    ],
  },
  {
    key: 'sugar',
    name: { vi: 'Mức đường', en: 'Sugar' },
    minSelect: 0,
    maxSelect: 1,
    options: [
      { name: { vi: '100% đường', en: '100% sugar' }, isDefault: true },
      { name: { vi: '50% đường', en: '50% sugar' } },
      { name: { vi: 'Không đường', en: 'No sugar' } },
    ],
  },
];

const SAMPLE_MENU: SampleCategory[] = [
  {
    name: { vi: 'Hotdog', en: 'Hotdogs' },
    color: 'red',
    products: [
      {
        sku: 'HD-001',
        name: { vi: 'Hotdog cổ điển', en: 'Classic hotdog' },
        description: { vi: 'Xúc xích nướng, bánh mì mềm', en: 'Grilled sausage, soft bun' },
        price: 35_000,
        groups: ['sauce', 'toppings'],
      },
      {
        sku: 'HD-002',
        name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
        description: {
          vi: 'Phô mai cheddar tan chảy, hành phi',
          en: 'Melted cheddar, fried shallots',
        },
        variants: [
          { name: { vi: 'Size M', en: 'Size M' }, price: 45_000, sku: 'HD-002-M' },
          { name: { vi: 'Size L', en: 'Size L' }, price: 55_000, sku: 'HD-002-L' },
        ],
        groups: ['sauce', 'toppings'],
      },
      {
        sku: 'HD-003',
        name: { vi: 'Hotdog cay Hàn Quốc', en: 'Korean spicy hotdog' },
        price: 49_000,
        groups: ['toppings'],
      },
    ],
  },
  {
    name: { vi: 'Burger', en: 'Burgers' },
    color: 'orange',
    products: [
      {
        sku: 'BG-001',
        name: { vi: 'Burger bò', en: 'Beef burger' },
        price: 59_000,
        groups: ['sauce', 'toppings'],
      },
      {
        sku: 'BG-002',
        name: { vi: 'Burger gà giòn', en: 'Crispy chicken burger' },
        price: 55_000,
        groups: ['sauce'],
      },
    ],
  },
  {
    name: { vi: 'Đồ uống', en: 'Drinks' },
    color: 'blue',
    products: [],
    children: [
      {
        name: { vi: 'Trà', en: 'Tea' },
        color: 'green',
        products: [
          {
            sku: 'TR-001',
            name: { vi: 'Trà đào', en: 'Peach tea' },
            variants: [
              { name: { vi: 'Size M', en: 'Size M' }, price: 29_000, sku: 'TR-001-M' },
              { name: { vi: 'Size L', en: 'Size L' }, price: 35_000, sku: 'TR-001-L' },
            ],
            groups: ['ice', 'sugar'],
          },
        ],
      },
      {
        name: { vi: 'Cà phê', en: 'Coffee' },
        color: 'brown',
        products: [
          {
            sku: 'CF-001',
            name: { vi: 'Cà phê sữa đá', en: 'Iced milk coffee' },
            price: 29_000,
            groups: ['ice', 'sugar'],
          },
        ],
      },
    ],
  },
  {
    name: { vi: 'Món thêm', en: 'Sides' },
    color: 'amber',
    products: [
      { sku: 'MT-001', name: { vi: 'Khoai tây chiên', en: 'French fries' }, price: 25_000 },
      {
        sku: 'MT-002',
        name: { vi: 'Xúc xích thêm', en: 'Extra sausage' },
        kind: 'addon',
        price: 15_000,
      },
    ],
  },
];

/**
 * Sample menu for development and demos (M2-16): four categories with sub-categories, products
 * with and without variants, an add-on, and option groups. Runs only while the catalog has never
 * had a category, and never in production, where the real menu is imported (00 section 2.1).
 */
export async function seedSampleMenu(
  db: Database,
  env: Env,
  log: (message: string) => void,
): Promise<void> {
  if (env.NODE_ENV === 'production') {
    log('seed: production, no sample menu');
    return;
  }
  // Deleted categories count too: a menu that was cleared on purpose stays empty.
  const [any] = await db.select({ id: categories.id }).from(categories).limit(1);
  if (any) {
    log('seed: menu exists, no sample menu added');
    return;
  }
  await db.transaction(async (tx) => {
    const groupIds = new Map<string, string>();
    for (const group of SAMPLE_GROUPS) {
      const [row] = await tx
        .insert(modifierGroups)
        .values({
          name: group.name,
          minSelect: group.minSelect,
          maxSelect: group.maxSelect,
          maxRepeat: group.maxRepeat ?? 1,
        })
        .returning({ id: modifierGroups.id });
      if (!row) {
        throw new Error('Modifier group insert returned no row');
      }
      groupIds.set(group.key, row.id);
      await tx.insert(modifiers).values(
        group.options.map((option, index) => ({
          groupId: row.id,
          name: option.name,
          priceDelta: option.priceDelta ?? 0,
          isDefault: option.isDefault ?? false,
          sortOrder: index,
        })),
      );
    }

    const insertCategory = async (
      category: SampleCategory,
      parentId: string | null,
      sortOrder: number,
    ): Promise<void> => {
      const [row] = await tx
        .insert(categories)
        .values({ name: category.name, color: category.color, parentId, sortOrder })
        .returning({ id: categories.id });
      if (!row) {
        throw new Error('Category insert returned no row');
      }
      for (const [index, product] of category.products.entries()) {
        const [inserted] = await tx
          .insert(products)
          .values({
            categoryId: row.id,
            sku: product.sku,
            name: product.name,
            description: product.description ?? null,
            kind: product.kind ?? 'standard',
            // A product with variants is priced by its variants (11).
            price: product.variants ? null : (product.price ?? null),
            sortOrder: index,
          })
          .returning({ id: products.id });
        if (!inserted) {
          throw new Error('Product insert returned no row');
        }
        if (product.variants) {
          await tx.insert(productVariants).values(
            product.variants.map((variant, position) => ({
              productId: inserted.id,
              name: variant.name,
              sku: variant.sku,
              price: variant.price,
              isDefault: position === 0,
              sortOrder: position,
            })),
          );
        }
        const offered = (product.groups ?? []).flatMap((key) => {
          const groupId = groupIds.get(key);
          return groupId ? [groupId] : [];
        });
        if (offered.length > 0) {
          await tx.insert(productModifierGroups).values(
            offered.map((groupId, position) => ({
              productId: inserted.id,
              groupId,
              sortOrder: position,
            })),
          );
        }
      }
      for (const [index, child] of (category.children ?? []).entries()) {
        await insertCategory(child, row.id, index);
      }
    };
    for (const [index, category] of SAMPLE_MENU.entries()) {
      await insertCategory(category, null, index);
    }
  });
  log(`seed: sample menu created (${String(await db.$count(products))} products)`);
}
