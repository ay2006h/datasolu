export type Language = 'ar' | 'en';
export type Theme = 'light' | 'dark';
export type AppMode = 'home' | 'stocktake' | 'inventory' | 'sales' | 'guide';

export interface SalesColumnMapping {
  revenueCol: string;
  revenueType?: 'total' | 'unit_price'; // 'total' = Total sales value, 'unit_price' = Unit selling price * Quantity
  profitCol: string;
  costCol: string;
  costType?: 'total' | 'unit_cost'; // 'total' = Total cost, 'unit_cost' = Unit cost price * Quantity
  qtyCol: string;
  categoryCol: string;
  regionCol: string;
  clientCol: string;
  salespersonCol: string;
  dateCol: string;
  statusCol: string;
}

export interface SalesSwotAnalysis {
  strengths: {
    id: string;
    title: string;
    detail: string;
    metric?: string;
  }[];
  weaknesses: {
    id: string;
    title: string;
    detail: string;
    metric?: string;
  }[];
  recommendations: {
    id: string;
    title: string;
    actionPlan: string;
    expectedImpact: string;
    priority: 'high' | 'medium';
  }[];
  summaryMetrics: {
    totalRevenue: number;
    totalProfit: number;
    totalCost: number;
    overallMarginPercent: number;
    avgOrderValue: number;
    topCategory: { name: string; revenue: number; sharePercent: number } | null;
    weakestCategory: { name: string; revenue: number; sharePercent: number } | null;
    topRegion: { name: string; revenue: number; sharePercent: number } | null;
    weakestRegion: { name: string; revenue: number; sharePercent: number } | null;
    topClient: { name: string; revenue: number; sharePercent: number } | null;
  };
}


export type ColumnDataType = 'number' | 'string' | 'date' | 'boolean' | 'status';
export type TimeGranularity = 'day' | 'month' | 'quarter' | 'year';

export interface ColumnInfo {
  name: string;
  type: ColumnDataType;
  sampleValues: any[];
  uniqueCount: number;
  hasNulls: boolean;
  min?: number;
  max?: number;
  avg?: number;
  sum?: number;
}

export interface SheetData {
  name: string;
  headers: string[];
  rows: Record<string, any>[];
  columns: ColumnInfo[];
  rowCount: number;
}

export interface WorkbookData {
  fileName: string;
  sheetNames: string[];
  activeSheet: string;
  sheets: Record<string, SheetData>;
  fileSize: number;
  uploadedAt: Date;
}

export interface KpiMetric {
  id: string;
  title: string;
  titleEn: string;
  value: number | string;
  formattedValue: string;
  changePercent?: number;
  trend?: 'up' | 'down' | 'neutral';
  color: 'emerald' | 'blue' | 'purple' | 'amber' | 'rose' | 'indigo';
  icon: string;
  subtitle?: string;
  sparkline?: number[];
}

export interface BusinessStatusSummary {
  overallHealthScore: number; // 0 - 100
  statusCounts: { status: string; count: number; percentage: number; color: string }[];
  targetAchievedPercent: number;
  totalVolume: number;
  completionRate: number;
}

export type ChartType = 'bar' | 'line' | 'pie' | 'doughnut' | 'area' | 'radar';
export type AggregationType = 'sum' | 'avg' | 'count' | 'min' | 'max';

export interface CustomChartConfig {
  id: string;
  title: string;
  chartType: ChartType;
  xAxisColumn: string;
  yAxisColumn: string;
  aggregation: AggregationType;
  groupByColumn?: string;
  sortBy?: 'value-desc' | 'value-asc' | 'label-asc';
  limit?: number;
}

export interface BusinessInsight {
  id: string;
  type: 'positive' | 'warning' | 'info' | 'opportunity';
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  metric?: string;
  impact?: 'high' | 'medium' | 'low';
}

export interface ActiveFilters {
  searchQuery: string;
  categoryFilter: { column: string; value: string } | null;
  dateRange: { start: string; end: string } | null;
  statusFilter: string | null;
}

export interface TimeComparisonPeriod {
  periodLabel: string;
  totalValue: number;
  avgValue: number;
  count: number;
  growthPercent?: number;
}

export type ItemMovementSpeed = 'fast' | 'medium' | 'slow';
export type RestockUrgency = 'critical' | 'needed' | 'sufficient' | 'overstock';
export type MovementPattern = 'regular' | 'bulk_spike' | 'sporadic' | 'no_sales';

export interface DailyItemSalePoint {
  date: string;
  qty: number;
  revenue: number;
  cost?: number;
  txCount: number;
}

export interface ProductColumnMapping {
  itemNameCol: string;
  categoryCol: string;
  soldQtyCol: string;
  currentStockCol: string;
  revenueCol: string;
  revenueType?: 'total' | 'unit_price'; // 'total' = Total sales value, 'unit_price' = Unit selling price * Sold Quantity
  costCol: string;
  costType?: 'total' | 'unit_cost'; // 'total' = Total cost, 'unit_cost' = Unit cost price * Sold Quantity
  profitCol: string;
  dateCol: string;
  firstReceiptDateCol?: string;
  lastReceiptDateCol?: string;
  lastSaleDateCol?: string;
  receiptCountCol?: string;
  productCreatedDateCol?: string;
  barcodeCol?: string;
}

export interface ProductAnalyticsItem {
  id: string;
  productId?: number;
  barcode?: string;
  defaultCode?: string;
  itemName: string;
  category: string;
  soldQty: number;
  currentStock: number | null;
  revenue: number;
  cost: number;
  profit: number;
  profitMarginPercent: number;
  unitPrice: number;
  unitCost: number;
  unitProfit: number;
  dailyRunRate: number;
  daysOfInventoryLeft: number | null;
  movementSpeed: ItemMovementSpeed;
  qtySharePercent: number;
  revenueSharePercent: number;
  profitSharePercent: number;
  isKingItem: boolean;
  kingRank?: number;
  restockUrgency: RestockUrgency;
  suggestedOrderQty: number;
  transactionsCount: number;
  dailySales: DailyItemSalePoint[];
  activeSaleDays: number;
  maxSingleDayQty: number;
  maxSingleDayDate: string | null;
  maxDaySharePercent: number;
  effectiveActiveDays: number;
  regularityScore: number;
  movementPattern: MovementPattern;
  firstReceiptDate: string | null;
  lastReceiptDate: string | null;
  lastSaleDate: string | null;
  productCreatedDate: string | null;
  receiptCount: number | null;
  totalReceivedQty: number | null;
  daysInBranch: number | null;
  daysSinceLastReceipt: number | null;
  daysSinceLastSale: number | null;
  neverSoldInHistory: boolean;
  isNewItem: boolean;
  isRecentArrival: boolean;
  isLongNotEntered: boolean;
  isOneTimePurchase: boolean;
}

export interface ProductAnalyticsSummary {
  totalUniqueItems: number;
  totalSoldQty: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  overallMarginPercent: number;
  analyzedDaysCount: number;
  fastMovingCount: number;
  mediumMovingCount: number;
  slowMovingCount: number;
  kingItemsCount: number;
  restockNeededCount: number;
  totalSuggestedOrderUnits: number;
  estimatedRestockCost: number;
  topKingItem: ProductAnalyticsItem | null;
  topSellingItem: ProductAnalyticsItem | null;
  regularPatternCount: number;
  bulkSpikeCount: number;
  newOrRecentCount: number;
  staleOrOneTimeCount: number;
  longNotEnteredCount: number;
  oneTimePurchaseCount: number;
  excludedCount: number;
}

export interface JulebProductSnapshot {
  id: number;
  name: string;
  code?: string;
  barcode?: string;
  gtin?: string;
  extraBarcodes?: string[];
  category?: string;
  salePrice: number;
  costPrice: number;
  onHand: number;
  available?: number;
  createdDate?: string | null;
  firstReceiptDate?: string | null;
  lastReceiptDate?: string | null;
  lastSaleDate?: string | null;
  receiptCount?: number;
  totalReceivedQty?: number;
}

export interface JulebDailySaleSnapshotRow {
  p: number;
  d: string;
  q: number;
  r: number;
  c?: number;
  n?: number;
}

export interface JulebDailyBranchTotalRow {
  date: string;
  orders: number;
  revenue: number;
  avgOrderValue?: number;
  minOrder?: number | null;
  maxOrder?: number | null;
}

export interface JulebCashierSaleSummary {
  cashier: string;
  orders: number;
  revenue: number;
  sharePercent: number;
  avgOrderValue: number;
  activeDays: number;
  dailyAvg: number;
  highestDayDate?: string | null;
  highestDayRevenue?: number;
  lowestDayDate?: string | null;
  lowestDayRevenue?: number;
}

export interface JulebDailyCashierSale {
  date: string;
  cashier: string;
  orders: number;
  revenue: number;
  avgOrderValue?: number;
}

export interface JulebPaymentMethodSummary {
  method: string;
  isCash: boolean;
  count: number;
  total: number;
  sharePercent: number;
}

export interface JulebBranchSalesSummary {
  totalOrders: number;
  totalRevenue: number;
  cashTotal: number;
  nonCashTotal: number;
  cashSharePercent: number;
  avgOrderValue: number;
  activeSalesDays: number;
  dailyAvgRevenue: number;
  highestDay?: { date: string; revenue: number; orders: number } | null;
  lowestDay?: { date: string; revenue: number; orders: number } | null;
  minOrderValue?: number | null;
  maxOrderValue?: number | null;
  cashierCount?: number;
}

export interface PriceChangeEntry {
  productId: number | string;
  productName: string;
  code?: string;
  barcode?: string;
  category?: string;
  changeDate: string; // YYYY-MM-DD
  changeType: 'sale_price' | 'cost_price' | 'both';
  oldSalePrice?: number | null;
  newSalePrice?: number | null;
  saleChangePct?: number | null;
  oldCostPrice?: number | null;
  newCostPrice?: number | null;
  costChangePct?: number | null;
  currentSalePrice?: number | null;
  currentCostPrice?: number | null;
  currentStock?: number | null;
  source?: string;
}

export interface BranchAnalyticsSnapshot {
  version?: number;
  updatedAt?: number;
  syncedAt?: number;
  syncedAtIso?: string;
  sourceSystem?: 'juleb' | 'estock' | 'excel';
  branchName?: string;
  periodDays: number;
  lookbackReceiptDays?: number;
  startDate?: string;
  endDate?: string;
  branch?: {
    name?: string;
    configName?: string;
    warehouseId?: number | null;
    locationId?: number | null;
    branchConfigIds?: number[];
  };
  currencySymbol?: string;
  productsCount?: number;
  dailySalesCount?: number;
  products: JulebProductSnapshot[];
  dailyItemSales: JulebDailySaleSnapshotRow[];
  dailyBranchTotals?: JulebDailyBranchTotalRow[];
  cashierSales?: JulebCashierSaleSummary[];
  dailyCashierSales?: JulebDailyCashierSale[];
  paymentMethodTotals?: JulebPaymentMethodSummary[];
  salesSummary?: JulebBranchSalesSummary;
  priceChanges?: PriceChangeEntry[];
}

export interface ItemMovementLedgerEntry {
  id: number | string;
  date: string;
  dateTime?: string;
  kind: 'purchase_in' | 'transfer_in' | 'customer_return' | 'sale_out' | 'transfer_out' | 'supplier_return' | 'inventory_adj' | 'adjustment';
  kindLabel: string;
  reference?: string;
  counterparty?: string;
  qtyIn: number;
  qtyOut: number;
  balanceAfter: number;
}

export interface ItemMovementCardData {
  productId?: number;
  productName: string;
  code?: string;
  barcode?: string;
  category?: string;
  branchName?: string;
  currentStock: number;
  salePrice?: number;
  costPrice?: number;
  createdDate?: string | null;
  daysBack: number;
  totalIn: number;
  totalOut: number;
  totalPurchaseIn?: number;
  totalTransferIn?: number;
  totalCustomerReturn?: number;
  totalSalesOut?: number;
  totalTransferOut?: number;
  totalSupplierReturn?: number;
  totalAdjIn?: number;
  totalAdjOut?: number;
  firstReceiptDate: string | null;
  lastReceiptDate: string | null;
  receiptCount: number;
  activeOutDays: number;
  maxSingleDayOut: number;
  maxSingleDayDate: string | null;
  maxSingleDaySales?: number;
  maxSingleDaySalesDate?: string | null;
  entries: ItemMovementLedgerEntry[];
  dailySeries: {
    date: string;
    qtyIn: number;
    qtyOut: number;
    purchaseIn?: number;
    transferIn?: number;
    salesOut?: number;
    transferOut?: number;
    otherOut?: number;
  }[];
  source?: 'juleb_live' | 'estock_live' | 'local_snapshot';
}

export interface EStockTableMapping {
  table: string;
  columns: Record<string, string>;
}

export interface EStockSchemaMap {
  items?: EStockTableMapping | null;
  stock?: EStockTableMapping | null;
  salesHeader?: EStockTableMapping | null;
  salesDetails?: EStockTableMapping | null;
  purchasesHeader?: EStockTableMapping | null;
  purchasesDetails?: EStockTableMapping | null;
  users?: EStockTableMapping | null;
  transfers?: EStockTableMapping | null;
}

export interface EStockConfigPayload {
  server: string;
  authMode: 'windows' | 'sql';
  username?: string;
  password?: string;
  database: string;
  branchName: string;
  periodDays: number;
  autoSyncMinutes: number;
  currencySymbol: string;
  schemaMap?: EStockSchemaMap;
}

export interface EStockBridgeStatus {
  ok: boolean;
  version?: string;
  port?: number;
  pushToUnifiedServer?: boolean;
  detectedInstances: string[];
  configured: boolean;
  config?: (Omit<EStockConfigPayload, 'password'> & { hasPassword?: boolean }) | null;
  mappedSummary?: Record<string, string | null>;
  lastSyncAt?: number;
  lastSyncError?: string | null;
  lastProductsCount?: number;
  lastDailySalesCount?: number;
  lastPriceChangesCount?: number;
  autoSyncMinutes?: number;
}

export interface EStockDiscoverResult {
  ok: boolean;
  error?: string;
  server: string;
  databases: string[];
  selectedDatabase: string;
  isModernSoftEStock?: boolean;
  detectedBranchName?: string;
  detectedCurrency?: string;
  tables: { name: string; schema: string; columns: string[] }[];
  suggestedMap: EStockSchemaMap;
  tableCounts?: Record<string, number>;
}

export interface UnifiedServerStatus {
  syncOnline: boolean;
  printOnline: boolean;
  extensionReady: boolean;
  extensionVersion: string | null;
  runningVersion: string | null;
  serverId?: string | null;
  isUnified: boolean;
  analyticsBridge: boolean;
  estockBridge?: boolean;
  estockBaseUrl?: string | null;
  estockConfigured?: boolean;
  estockDatabase?: string | null;
  estockServer?: string | null;
  printerName: string;
  baseUrl: string;
}

export interface UnifiedServerUpdateInfo {
  updateAvailable: boolean;
  extensionUpdateAvailable: boolean;
  runningVersion: string | null;
  latestVersion: string;
  runningExtensionVersion: string | null;
  latestExtensionVersion: string;
  downloadUrl: string;
  extensionDownloadUrl: string;
  changelog: string;
  missingAnalyticsBridge: boolean;
}

// ============================================================================
// PHARMACY STOCKTAKING (الجرد الصيدلي الذكي) TYPES
// ============================================================================

export interface StocktakeSection {
  id: string;
  name: string;
  createdAt: number;
  order: number;
}

export interface StocktakeCatalogProduct {
  /** Stable key: "p_<id>" for Juleb/Excel products, "u_<code_or_id>" for unknown scanned items */
  key: string;
  productId?: number;
  name: string;
  code: string;
  barcode: string;
  gtin?: string;
  extraBarcodes?: string[];
  category: string;
  salePrice: number;
  costPrice: number;
  systemStock: number;
  isUnknown?: boolean;
}

export interface StocktakeItemRecord {
  /** Map of sectionId -> counted quantity in that shelf/section */
  sectionCounts: Record<string, number>;
  /** Per-shelf lock map so locking Shelf 1 never blocks counting the same medicine on Shelf 2 */
  lockedSections?: Record<string, boolean>;
  /** True when user explicitly counted/edited/confirmed the item (even if counted qty is 0) */
  explicitlyCounted: boolean;
  /** True when locked/confirmed (any locked shelf or full item lock) */
  locked: boolean;
  lockedAt?: number;
  /** System stock frozen at lock time so post-lock sales in Juleb don't create false variances */
  frozenSystemStock?: number;
  lastCountedAt?: number;
  lastDevice?: string;
  note?: string;
}

export interface StocktakeScanEvent {
  id: string;
  timestamp: number;
  sectionId: string;
  sectionName: string;
  productKey: string;
  productName: string;
  rawCode: string;
  parsedCode: string;
  qtyDelta: number;
  deviceName: string;
  source: 'pc_scanner' | 'pc_manual' | 'phone_camera' | 'phone_manual';
  status: 'counted' | 'locked_blocked' | 'unknown_added';
}

export interface StocktakeSession {
  id: string;
  title: string;
  branchName: string;
  sourceSystem: 'juleb' | 'estock' | 'excel';
  currencyCode: string;
  status?: 'active' | 'ended' | 'archived';
  lifecycleVersion?: number;
  statusUpdatedAt?: number;
  startedAt?: number;
  endedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number | null;
  blindCountForPhones: boolean;
  sections: StocktakeSection[];
  activeSectionId: string;
  products: StocktakeCatalogProduct[];
  records: Record<string, StocktakeItemRecord>;
  scanLogs: StocktakeScanEvent[];
}

export interface StocktakeSyncStore {
  sessions: StocktakeSession[];
  activeSessionId: string | null;
  deletedIds: Record<string, number>;
  updatedAt: number;
}

export type StocktakeStatus =
  | 'exact'
  | 'surplus'
  | 'shortage'
  | 'uncounted'
  | 'zero_ignored';

export interface StocktakeComputedItem {
  key: string;
  productId?: number;
  name: string;
  code: string;
  barcode: string;
  gtin?: string;
  extraBarcodes?: string[];
  category: string;
  salePrice: number;
  costPrice: number;
  systemStock: number;
  countedQty: number;
  diffQty: number;
  systemCostValue: number;
  systemSaleValue: number;
  countedCostValue: number;
  countedSaleValue: number;
  diffCostValue: number;
  diffSaleValue: number;
  status: StocktakeStatus;
  hasBeenCounted: boolean;
  locked: boolean;
  lockedSections?: Record<string, boolean>;
  isUnknown: boolean;
  sectionCounts: Record<string, number>;
  sectionSummaryText: string;
  lastCountedAt?: number;
  lastDevice?: string;
}

export interface StocktakeSectionStats {
  sectionId: string;
  sectionName: string;
  itemsCount: number;
  lockedItemsCount: number;
  totalUnits: number;
  countedCostValue: number;
  countedSaleValue: number;
}

export interface StocktakeSummary {
  totalCatalogCount: number;
  /** Items with systemStock !== 0 OR already counted (excludes zero_ignored) */
  totalRequiredCount: number;
  zeroIgnoredCount: number;
  negativeStockCount: number;
  countedCount: number;
  uncountedCount: number;
  lockedCount: number;
  exactCount: number;
  surplusCount: number;
  shortageCount: number;
  unknownCount: number;
  completionPercent: number;

  /** Financial values across required + counted items */
  totalSystemCost: number;
  totalSystemSale: number;
  totalCountedCost: number;
  totalCountedSale: number;

  /** Variance totals across counted items (positive magnitudes for surplus & shortage) */
  surplusUnits: number;
  surplusCostValue: number;
  surplusSaleValue: number;
  shortageUnits: number;
  shortageCostValue: number;
  shortageSaleValue: number;
  netDiffCostValue: number;
  netDiffSaleValue: number;

  sectionStats: StocktakeSectionStats[];
  topShortages: StocktakeComputedItem[];
  topSurpluses: StocktakeComputedItem[];
}

export interface StocktakeConnectedPhone {
  peerId: string;
  deviceName: string;
  sectionId: string;
  sectionName: string;
  scanCount: number;
  connectedAt: number;
  lastSeenAt: number;
  online: boolean;
  transport?: 'lan_app' | 'peerjs';
}

export type StocktakePeerHostMessage =
  | {
      type: 'HOST_WELCOME';
      sessionTitle: string;
      branchName: string;
      blindCount: boolean;
      sections: StocktakeSection[];
      currencyCode: string;
    }
  | {
      type: 'SECTIONS_SYNC';
      sections: StocktakeSection[];
      blindCount: boolean;
    }
  | {
      type: 'LOOKUP_RESULT';
      requestId: string;
      found: boolean;
      isUnknown: boolean;
      productKey?: string;
      productName: string;
      parsedCode: string;
      category: string;
      salePrice: number;
      costPrice: number;
      sectionId: string;
      sectionName: string;
      currentSectionQty: number;
      otherShelvesQty: number;
      otherShelvesSummary: string;
      totalCountedQty: number;
      sectionLocked: boolean;
      systemStock?: number;
      currencyCode: string;
    }
  | {
      type: 'SCAN_ACK';
      requestId: string;
      ok: boolean;
      blockedByLock?: boolean;
      isUnknown?: boolean;
      notFound?: boolean;
      productName: string;
      parsedCode: string;
      sectionId: string;
      sectionName: string;
      sectionQty: number;
      totalCountedQty: number;
      systemStock?: number;
      diffQty?: number;
      locked?: boolean;
      message: string;
    };

export type StocktakePeerClientMessage =
  | {
      type: 'CLIENT_HELLO';
      deviceName: string;
      sectionId: string;
    }
  | {
      type: 'CLIENT_SCAN';
      requestId: string;
      rawCode: string;
      qty: number;
      sectionId: string;
      deviceName: string;
    }
  | {
      type: 'CLIENT_CREATE_SECTION';
      requestId: string;
      name: string;
      deviceName: string;
    }
  | {
      type: 'CLIENT_LOOKUP';
      requestId: string;
      rawCode: string;
      sectionId: string;
      deviceName: string;
    }
  | {
      type: 'CLIENT_COMMIT_COUNT';
      requestId: string;
      productKey?: string;
      rawCode: string;
      parsedCode: string;
      sectionId: string;
      mode: 'set' | 'add';
      qty: number;
      lock: boolean;
      unlockFirst?: boolean;
      customName?: string;
      deviceName: string;
    }
  | {
      type: 'CLIENT_UNDO_SCAN';
      requestId: string;
      parsedCode: string;
      qty: number;
      sectionId: string;
      deviceName: string;
    };



