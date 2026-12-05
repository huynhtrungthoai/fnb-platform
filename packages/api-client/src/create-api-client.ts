import { createAuditApi } from './audit/audit-api';
import { createAuthApi } from './auth/auth-api';
import { createBranchesApi } from './branches/branches-api';
import { createCashSessionsApi } from './cash/cash-sessions-api';
import { createCashbookApi } from './cash/cashbook-api';
import { createBranchMenuApi } from './catalog/branch-menu-api';
import { createCategoriesApi } from './catalog/categories-api';
import { createMenuExcelApi } from './catalog/menu-excel-api';
import { createModifierGroupsApi } from './catalog/modifier-groups-api';
import { createNotePresetsApi } from './catalog/note-presets-api';
import { createProductsApi } from './catalog/products-api';
import { createDevicesApi } from './devices/devices-api';
import { createPosDeviceApi } from './devices/pos-device-api';
import { createPrintTemplatesApi } from './devices/print-templates-api';
import { createPrintersApi } from './devices/printers-api';
import { createHttpClient } from './http-client';
import { createIngredientsApi } from './inventory/ingredients-api';
import { createInventoryReportsApi } from './inventory/inventory-reports-api';
import { createRecipesApi } from './inventory/recipes-api';
import { createStockApi } from './inventory/stock-api';
import { createStockDocumentsApi } from './inventory/stock-documents-api';
import { createKitchenApi } from './kitchen/kitchen-api';
import { createMediaApi } from './media/media-api';
import { createOrdersApi } from './orders/orders-api';
import { createPaymentMethodsApi } from './payments/payment-methods-api';
import { createRealtimeClient } from './realtime/realtime-client';
import { createControlReportApi } from './reports/control-report-api';
import { createDashboardApi } from './reports/dashboard-api';
import { createProductReportApi } from './reports/product-report-api';
import { createReportExportApi } from './reports/report-export-api';
import { createSalesReportApi } from './reports/sales-report-api';
import { createRolesApi } from './roles/roles-api';
import { createSyncApi } from './sync/sync-api';
import { createUsersApi } from './users/users-api';

import type { AuditApi } from './audit/audit-api';
import type { AuthApi } from './auth/auth-api';
import type { BranchesApi } from './branches/branches-api';
import type { CashSessionsApi } from './cash/cash-sessions-api';
import type { CashbookApi } from './cash/cashbook-api';
import type { BranchMenuApi } from './catalog/branch-menu-api';
import type { CategoriesApi } from './catalog/categories-api';
import type { MenuExcelApi } from './catalog/menu-excel-api';
import type { ModifierGroupsApi } from './catalog/modifier-groups-api';
import type { NotePresetsApi } from './catalog/note-presets-api';
import type { ProductsApi } from './catalog/products-api';
import type { DevicesApi } from './devices/devices-api';
import type { PosDeviceApi } from './devices/pos-device-api';
import type { PrintTemplatesApi } from './devices/print-templates-api';
import type { PrintersApi } from './devices/printers-api';
import type { HttpClient, HttpClientOptions } from './http-client';
import type { IngredientsApi } from './inventory/ingredients-api';
import type { InventoryReportsApi } from './inventory/inventory-reports-api';
import type { RecipesApi } from './inventory/recipes-api';
import type { StockApi } from './inventory/stock-api';
import type { StockDocumentsApi } from './inventory/stock-documents-api';
import type { KitchenApi } from './kitchen/kitchen-api';
import type { MediaApi } from './media/media-api';
import type { OrdersApi } from './orders/orders-api';
import type { PaymentMethodsApi } from './payments/payment-methods-api';
import type { RealtimeClient, SocketFactory } from './realtime/realtime-client';
import type { ControlReportApi } from './reports/control-report-api';
import type { DashboardApi } from './reports/dashboard-api';
import type { ProductReportApi } from './reports/product-report-api';
import type { ReportExportApi } from './reports/report-export-api';
import type { SalesReportApi } from './reports/sales-report-api';
import type { RolesApi } from './roles/roles-api';
import type { SyncApi } from './sync/sync-api';
import type { UsersApi } from './users/users-api';

/** The HTTP client plus the typed calls of each API module. */
export interface ApiClient {
  http: HttpClient;
  auth: AuthApi;
  branches: BranchesApi;
  users: UsersApi;
  roles: RolesApi;
  devices: DevicesApi;
  audit: AuditApi;
  categories: CategoriesApi;
  products: ProductsApi;
  modifierGroups: ModifierGroupsApi;
  notePresets: NotePresetsApi;
  /** Menu workbook import and export (MENU-17). */
  menuExcel: MenuExcelApi;
  branchMenu: BranchMenuApi;
  media: MediaApi;
  /** Calls the POS makes about itself: registration and the lock screen (CORE-30, 33). */
  posDevice: PosDeviceApi;
  sync: SyncApi;
  orders: OrdersApi;
  cashSessions: CashSessionsApi;
  cashbook: CashbookApi;
  paymentMethods: PaymentMethodsApi;
  printers: PrintersApi;
  printTemplates: PrintTemplatesApi;
  kitchen: KitchenApi;
  /** Ingredients, groups, suppliers and warehouses (M6). */
  ingredients: IngredientsApi;
  recipes: RecipesApi;
  stock: StockApi;
  stockDocuments: StockDocumentsApi;
  /** Stock movement and consumption variance reports (INV-45, 46). */
  inventoryReports: InventoryReportsApi;
  /** Dashboard, revenue, product and control reports (M7). */
  reports: DashboardApi & SalesReportApi & ProductReportApi & ControlReportApi & ReportExportApi;
  /** The socket to the API (M1-26); opened by `useRealtimeConnection`. */
  realtime: RealtimeClient;
}

/** Options of `createApiClient`. */
export interface ApiClientOptions extends HttpClientOptions {
  /** Opens the socket; tests pass a fake. */
  createSocket?: SocketFactory;
}

/** Creates the API client of one app; call once at start-up (`src/lib/api.ts`). */
export function createApiClient(options: ApiClientOptions): ApiClient {
  const http = createHttpClient(options);
  return {
    http,
    auth: createAuthApi(http),
    branches: createBranchesApi(http),
    users: createUsersApi(http),
    roles: createRolesApi(http),
    devices: createDevicesApi(http),
    audit: createAuditApi(http),
    categories: createCategoriesApi(http),
    products: createProductsApi(http),
    modifierGroups: createModifierGroupsApi(http),
    notePresets: createNotePresetsApi(http),
    menuExcel: createMenuExcelApi(http),
    branchMenu: createBranchMenuApi(http),
    media: createMediaApi(http, options.baseUrl),
    posDevice: createPosDeviceApi(http),
    sync: createSyncApi(http),
    orders: createOrdersApi(http),
    cashSessions: createCashSessionsApi(http),
    cashbook: createCashbookApi(http),
    paymentMethods: createPaymentMethodsApi(http),
    printers: createPrintersApi(http),
    printTemplates: createPrintTemplatesApi(http),
    kitchen: createKitchenApi(http),
    ingredients: createIngredientsApi(http),
    recipes: createRecipesApi(http),
    stock: createStockApi(http),
    stockDocuments: createStockDocumentsApi(http),
    inventoryReports: createInventoryReportsApi(http),
    reports: {
      ...createDashboardApi(http),
      ...createSalesReportApi(http),
      ...createProductReportApi(http),
      ...createControlReportApi(http),
      ...createReportExportApi(http),
    },
    realtime: createRealtimeClient({
      baseUrl: options.baseUrl,
      http,
      ...(options.createSocket ? { createSocket: options.createSocket } : {}),
    }),
  };
}
