import type { SalesReportParams } from './reports/sales-report-api';
import type {
  AuditLogQuery,
  BranchListQuery,
  CashBookQuery,
  CashSessionListQuery,
  DeviceListQuery,
  IngredientListQuery,
  InventoryReportQuery,
  OrderListQuery,
  ProductListQuery,
  RecipeHistoryQuery,
  ReportPeriodInput,
  ReportScope,
  StockCardQuery,
  StockCountListQuery,
  StockDocumentListQuery,
  StockQuery,
  UserListQuery,
} from '@fnb/contract';

/** Query keys of every API resource, so invalidation always matches the hook that reads it. */
export const queryKeys = {
  auth: {
    me: ['auth', 'me'] as const,
  },
  branches: {
    all: ['branches'] as const,
    list: (query: Partial<BranchListQuery>) => ['branches', 'list', query] as const,
    detail: (id: string) => ['branches', 'detail', id] as const,
    settings: (id: string) => ['branches', 'settings', id] as const,
  },
  users: {
    all: ['users'] as const,
    list: (query: Partial<UserListQuery>) => ['users', 'list', query] as const,
    detail: (id: string) => ['users', 'detail', id] as const,
    access: (id: string) => ['users', 'access', id] as const,
  },
  roles: {
    all: ['roles'] as const,
    permissions: ['roles', 'permissions'] as const,
    list: ['roles', 'list'] as const,
    detail: (id: string) => ['roles', 'detail', id] as const,
  },
  devices: {
    all: ['devices'] as const,
    list: (query: Partial<DeviceListQuery>) => ['devices', 'list', query] as const,
    staff: ['devices', 'staff'] as const,
  },
  catalog: {
    all: ['catalog'] as const,
    categories: ['catalog', 'categories'] as const,
    products: (query: Partial<ProductListQuery>) => ['catalog', 'products', query] as const,
    product: (id: string) => ['catalog', 'product', id] as const,
    modifierGroups: ['catalog', 'modifier-groups'] as const,
    modifierGroup: (id: string) => ['catalog', 'modifier-group', id] as const,
    notePresets: ['catalog', 'note-presets'] as const,
    branchMenu: (branchId: string) => ['catalog', 'branch-menu', branchId] as const,
    snapshot: (branchId: string) => ['catalog', 'snapshot', branchId] as const,
    version: (branchId: string) => ['catalog', 'version', branchId] as const,
  },
  orders: {
    all: ['orders'] as const,
    list: (query: Partial<OrderListQuery>) => ['orders', 'list', query] as const,
    detail: (id: string) => ['orders', 'detail', id] as const,
    payments: (id: string) => ['orders', 'payments', id] as const,
    events: (id: string) => ['orders', 'events', id] as const,
    daySummary: (businessDate: string) => ['orders', 'day-summary', businessDate] as const,
    refunds: (id: string) => ['orders', 'refunds', id] as const,
    reasons: (kind: string) => ['orders', 'reasons', kind] as const,
  },
  cashSessions: {
    all: ['cash-sessions'] as const,
    current: ['cash-sessions', 'current'] as const,
    report: (id: string) => ['cash-sessions', 'report', id] as const,
    list: (query: Partial<CashSessionListQuery>) => ['cash-sessions', 'list', query] as const,
  },
  cashbook: {
    all: ['cashbook'] as const,
    accounts: ['cashbook', 'accounts'] as const,
    categories: ['cashbook', 'categories'] as const,
    book: (query: CashBookQuery | null) => ['cashbook', 'book', query] as const,
  },
  paymentMethods: {
    all: ['payment-methods'] as const,
  },
  printers: {
    all: ['printers'] as const,
  },
  printTemplates: {
    receipt: ['print-templates', 'receipt'] as const,
  },
  kitchen: {
    all: ['kitchen'] as const,
    routing: ['kitchen', 'routing'] as const,
    tickets: (query: object) => ['kitchen', 'tickets', query] as const,
    pickup: ['kitchen', 'pickup'] as const,
  },
  inventory: {
    all: ['inventory'] as const,
    groups: ['inventory', 'groups'] as const,
    ingredients: (query: Partial<IngredientListQuery>) =>
      ['inventory', 'ingredients', query] as const,
    ingredient: (id: string) => ['inventory', 'ingredient', id] as const,
    suppliers: (query: object) => ['inventory', 'suppliers', query] as const,
    supplierPrices: (id: string) => ['inventory', 'supplier-prices', id] as const,
    warehouses: ['inventory', 'warehouses'] as const,
    paymentAccounts: ['inventory', 'payment-accounts'] as const,
    recipes: ['inventory', 'recipes'] as const,
    productRecipes: (productId: string) => ['inventory', 'product-recipes', productId] as const,
    recipeHistory: (query: RecipeHistoryQuery | null) =>
      ['inventory', 'recipe-history', query] as const,
    productCost: (productId: string) => ['inventory', 'product-cost', productId] as const,
    stock: (query: Partial<StockQuery>) => ['inventory', 'stock', query] as const,
    stockValue: ['inventory', 'stock-value'] as const,
    stockCard: (query: StockCardQuery | null) => ['inventory', 'stock-card', query] as const,
    documents: (query: Partial<StockDocumentListQuery>) =>
      ['inventory', 'documents', query] as const,
    receipt: (id: string) => ['inventory', 'receipt', id] as const,
    issue: (id: string) => ['inventory', 'issue', id] as const,
    adjustment: (id: string) => ['inventory', 'adjustment', id] as const,
    counts: (query: Partial<StockCountListQuery>) => ['inventory', 'counts', query] as const,
    count: (id: string) => ['inventory', 'count', id] as const,
    refundReturns: (orderId: string) => ['inventory', 'refund-returns', orderId] as const,
    saleCost: (orderId: string) => ['inventory', 'sale-cost', orderId] as const,
    movementReport: (query: InventoryReportQuery | null) =>
      ['inventory', 'movement-report', query] as const,
    varianceReport: (query: InventoryReportQuery | null) =>
      ['inventory', 'variance-report', query] as const,
  },
  reports: {
    all: ['reports'] as const,
    dashboard: (scope: ReportScope | null) => ['reports', 'dashboard', scope] as const,
    branches: (date: string | null) => ['reports', 'branches', date] as const,
    sales: (query: SalesReportParams | null) => ['reports', 'sales', query] as const,
    products: (query: ReportPeriodInput | null) => ['reports', 'products', query] as const,
    margins: (query: ReportPeriodInput | null) => ['reports', 'margins', query] as const,
    control: (query: ReportPeriodInput | null) => ['reports', 'control', query] as const,
  },
  audit: {
    all: ['audit'] as const,
    list: (query: Partial<AuditLogQuery>) => ['audit', 'list', query] as const,
  },
} as const;
