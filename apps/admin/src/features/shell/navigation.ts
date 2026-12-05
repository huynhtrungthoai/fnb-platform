import type { NavGroup } from '@fnb/ui-web';
import type { TFunction } from 'i18next';

/**
 * Main menu of the Admin. Each link names the permission of its screen, so the menu shows only
 * what the caller may open (06 section 7.2). Screens of later milestones add their entries here.
 */
export function buildNavigation(t: TFunction<['admin', 'common']>): NavGroup[] {
  return [
    {
      key: 'main',
      items: [{ key: 'home', label: t('admin:nav.home'), icon: 'home', href: '/' }],
    },
    {
      key: 'sales',
      label: t('admin:nav.groups.sales'),
      items: [
        {
          key: 'orders',
          label: t('admin:nav.orders'),
          icon: 'receipt',
          href: '/orders',
          permission: 'order.view',
        },
        {
          key: 'cash-sessions',
          label: t('admin:nav.cashSessions'),
          icon: 'wallet',
          href: '/cash-sessions',
          permission: 'cash.approve_session',
        },
        {
          key: 'cash-book',
          label: t('admin:nav.cashBook'),
          icon: 'book',
          href: '/cash-book',
          permission: 'cashbook.view',
        },
        {
          key: 'payments',
          label: t('admin:nav.payments'),
          icon: 'card',
          href: '/payments',
          permission: 'payment.manage_methods',
        },
        {
          key: 'order-reasons',
          label: t('admin:nav.orderReasons'),
          icon: 'list',
          href: '/order-reasons',
          permission: 'order.view',
        },
      ],
    },
    {
      key: 'menu',
      label: t('admin:nav.groups.menu'),
      items: [
        {
          key: 'products',
          label: t('admin:nav.products'),
          icon: 'utensils',
          href: '/products',
          permission: 'menu.view',
        },
        {
          key: 'categories',
          label: t('admin:nav.categories'),
          icon: 'folder',
          href: '/categories',
          permission: 'menu.view',
        },
        {
          key: 'modifier-groups',
          label: t('admin:nav.modifierGroups'),
          icon: 'sliders',
          href: '/modifier-groups',
          permission: 'menu.view',
        },
        {
          key: 'kitchen-stations',
          label: t('admin:nav.kitchenStations'),
          icon: 'flame',
          href: '/kitchen-stations',
          permission: 'kitchen.view',
        },
        {
          key: 'note-presets',
          label: t('admin:nav.notePresets'),
          icon: 'note',
          href: '/note-presets',
          permission: 'menu.view',
        },
        {
          key: 'branch-prices',
          label: t('admin:nav.branchPrices'),
          icon: 'tag',
          href: '/branch-prices',
          permission: 'menu.view',
        },
        {
          key: 'menu-preview',
          label: t('admin:nav.menuPreview'),
          icon: 'monitor',
          href: '/menu-preview',
          permission: 'menu.view',
        },
      ],
    },
    {
      key: 'inventory',
      label: t('admin:nav.groups.inventory'),
      items: [
        {
          key: 'ingredients',
          label: t('admin:nav.ingredients'),
          icon: 'box',
          href: '/ingredients',
          permission: 'inventory.view',
        },
        {
          key: 'recipes',
          label: t('admin:nav.recipes'),
          icon: 'list',
          href: '/recipes',
          permission: 'inventory.view',
        },
        {
          key: 'stock-documents',
          label: t('admin:nav.stockDocuments'),
          icon: 'clipboard',
          href: '/stock-documents',
          permission: 'inventory.view',
        },
        {
          key: 'stocktakes',
          label: t('admin:nav.stocktakes'),
          icon: 'list-check',
          href: '/stocktakes',
          permission: 'inventory.view',
        },
        {
          key: 'stock',
          label: t('admin:nav.stock'),
          icon: 'layers',
          href: '/stock',
          permission: 'inventory.view',
        },
        {
          key: 'stock-reports',
          label: t('admin:nav.stockReports'),
          icon: 'chart',
          href: '/stock-reports',
          permission: 'report.inventory',
        },
      ],
    },
    {
      key: 'people',
      label: t('admin:nav.groups.people'),
      items: [
        {
          key: 'staff',
          label: t('admin:nav.staff'),
          icon: 'users',
          href: '/staff',
          permission: 'user.view',
        },
      ],
    },
    {
      key: 'reports',
      items: [
        {
          key: 'reports',
          label: t('admin:nav.reports'),
          icon: 'chart',
          href: '/reports/branches',
          permission: 'report.sales',
        },
      ],
    },
    {
      key: 'system',
      label: t('admin:nav.groups.system'),
      items: [
        {
          key: 'branches',
          label: t('admin:nav.branches'),
          icon: 'store',
          href: '/branches',
          permission: 'branch.view',
        },
        {
          key: 'roles',
          label: t('admin:nav.roles'),
          icon: 'shield',
          href: '/roles',
          permission: 'role.view',
        },
        {
          key: 'devices',
          label: t('admin:nav.devices'),
          icon: 'device',
          href: '/devices',
          permission: 'device.manage',
        },
        {
          key: 'print-templates',
          label: t('admin:nav.printTemplates'),
          icon: 'file',
          href: '/print-templates',
          permission: 'printer.manage',
        },
        {
          key: 'audit-log',
          label: t('admin:nav.audit'),
          icon: 'scroll-text',
          href: '/audit-log',
          permission: 'audit.view',
        },
      ],
    },
  ];
}

/** Key of the menu entry for a path: its first segment, `home` for the root. */
export function activeNavKey(pathname: string): string {
  const [first = ''] = pathname.split('/').filter((segment) => segment.length > 0);
  return first.length > 0 ? first : 'home';
}
