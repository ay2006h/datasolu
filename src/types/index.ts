export type Language = 'ar' | 'en';
export type Theme = 'light' | 'dark';
export type AppMode = 'home' | 'sales' | 'inventory' | 'stocks' | 'guide';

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
// STOCK MARKET & PORTFOLIO INTELLIGENCE TYPES
// ============================================================================

export type MarketRegion = 'saudi' | 'egypt' | 'us' | 'uae' | 'custom';

export type AnalyticalSignal =
  | 'strong_accumulation' // منطقة تجميع فني ومالي قوية (للاسترشاد)
  | 'positive_momentum'   // زخم إيجابي / قرب دعم
  | 'neutral_watch'       // منطقة محايدة / مراقبة
  | 'take_profit_zone'    // منطقة تشبع شرائي / جني أرباح محتمل
  | 'caution_risk';       // منطقة حذر / تقييم مرتفع

export type SitePickCategory =
  | 'growth'      // أسهم النمو القوي
  | 'value'       // أسهم القيمة العادلة المغرية
  | 'dividend'    // أسهم العوائد والتوزيعات
  | 'momentum'    // أسهم الزخم الفني الإيجابي
  | 'none';

export type PersonalStance =
  | 'very_bullish' // إيجابي جداً (متفائل بقوة)
  | 'bullish'      // متفائل بحذر
  | 'neutral'      // محايد / تحت المراقبة
  | 'bearish';     // سلبي / انتظار تصحيح

export interface StockHistoricalDay {
  date: string;        // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  change: number;
  changePercent: number;
}

export interface StockItem {
  id: string;
  symbol: string;
  nameAr: string;
  nameEn: string;
  market: MarketRegion;
  currency: string;
  sectorAr: string;
  sectorEn: string;
  currentPrice: number;
  previousClose: number;
  changePercent: number;
  high52W: number;
  low52W: number;
  // Technical metrics
  rsi14: number;
  ma50: number;
  ma200: number;
  support1: number;
  support2: number;
  resistance1: number;
  resistance2: number;
  volumeTrend: 'high' | 'normal' | 'low';
  // Fundamental metrics
  peRatio: number;
  pbRatio: number;
  roePercent: number;
  dividendYieldPercent: number;
  estimatedFairValue: number;
  // Site Featured Pick & Analytical Evaluation (Guidance only)
  isSiteFavorite: boolean;
  sitePickCategory: SitePickCategory;
  siteAnalyticalScore: number; // 0 to 100
  analyticalSignal: AnalyticalSignal;
  siteRationaleAr: string;
  siteRationaleEn: string;
  // Historical recent prices & dates for chart + full previous days OHLCV table
  priceHistory: number[];
  priceDates?: string[];
  historicalDays?: StockHistoricalDay[];
  lastUpdatedAt?: string;
  // User customization
  isWatchlisted?: boolean;
}

export interface StockTransaction {
  id: string;
  stockId: string;
  symbol: string;
  stockNameAr: string;
  stockNameEn: string;
  market: MarketRegion;
  currency: string;
  type: 'buy' | 'sell';
  quantity: number;
  price: number;
  commission: number;
  totalAmount: number; // For buy: qty*price + commission; For sell: qty*price - commission
  realizedPnL?: number; // Populated on sell transactions
  date: string;
  strategyTag: string;
  notes: string;
}

export interface PortfolioHolding {
  stockId: string;
  symbol: string;
  nameAr: string;
  nameEn: string;
  market: MarketRegion;
  currency: string;
  sectorAr: string;
  sectorEn: string;
  quantity: number;
  avgCostPrice: number;
  totalCost: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnL: number;
  unrealizedPnLPercent: number;
  weightPercent: number;
  stopLossPrice?: number;
  targetPrice?: number;
  // Converted to portfolio's unified currency
  marketValueUnified?: number;
  totalCostUnified?: number;
  unrealizedPnLUnified?: number;
  buyPricesList?: { price: number; quantity: number; date: string }[];
}

export type PurchasedDecisionType =
  | 'accumulate_support'   // تعزيز / تعديل متوسط التكلفة قرب الدعم
  | 'hold_trail_stop'      // احتفاظ مع رفع وقف الخسارة المتحرك لحجز الأرباح
  | 'partial_profit'       // جني أرباح جزئي مقترح (30% - 50%) عند المقاومة / التشبع
  | 'hold_watch_bounce'    // احتفاظ ومراقبة ارتداد السعر أعلى الدعم
  | 'capital_protection';  // حذر / تفعيل وقف حماية رأس المال

export interface PurchasedStockRecommendation {
  stockId: string;
  symbol: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  quantity: number;
  savedBuyPrices: { price: number; quantity: number; date: string }[];
  avgBuyPrice: number;
  currentPrice: number;
  pnlAmount: number;
  pnlPercent: number;
  decisionType: PurchasedDecisionType;
  decisionTitleAr: string;
  decisionTitleEn: string;
  rationaleAr: string;
  rationaleEn: string;
  indicatorSignals: {
    rsiStatusAr: string;
    rsiStatusEn: string;
    trendStatusAr: string;
    trendStatusEn: string;
    fairValueStatusAr: string;
    fairValueStatusEn: string;
  };
  suggestedLevels: {
    breakEvenPrice: number;
    suggestedStopLoss: number;
    nextTargetPrice: number;
    accumulateZonePrice: number;
  };
}

export interface StockTradePlan {
  id: string;
  stockId: string;
  symbol: string;
  stockNameAr: string;
  stockNameEn: string;
  currency: string;
  title: string;
  timeframe: 'intraday' | 'short_term' | 'swing' | 'long_term';
  entryPrice: number;
  stopLossPrice: number;
  target1Price: number;
  target2Price: number;
  target3Price?: number;
  plannedCapital: number;
  riskPercentOfCapital: number;
  recommendedShares: number;
  riskRewardRatio: number;
  bullScenario: string; // السيناريو الإيجابي
  baseScenario: string; // السيناريو الأساسي
  bearScenario: string; // السيناريو السلبي وخطة الطوارئ
  status: 'watching' | 'active' | 'target_hit' | 'stopped_out' | 'cancelled';
  createdAt: string;
}

export interface PersonalStockOpinion {
  id: string;
  stockId: string;
  symbol: string;
  stockNameAr: string;
  stockNameEn: string;
  stance: PersonalStance;
  personalTargetPrice: number;
  personalSupportNote: string;
  convictionLevel: number; // 1 to 5 stars
  thesisNotes: string;
  tags: string[];
  updatedAt: string;
}

export interface StockDividend {
  id: string;
  stockId: string;
  symbol: string;
  stockNameAr: string;
  stockNameEn: string;
  currency: string;
  amountPerShare: number;
  sharesCount: number;
  totalAmount: number;
  date: string;
  addedToCash: boolean;
  notes: string;
}

export interface StockAlertItem {
  id: string;
  stockId: string;
  symbol: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  currentPrice: number;
  triggerLevel: number;
  alertType: 'target_hit' | 'stop_warning' | 'rsi_oversold' | 'rsi_overbought';
  severity: 'emerald' | 'rose' | 'amber' | 'indigo';
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
}



