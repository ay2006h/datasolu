import {
  BranchAnalyticsSnapshot,
  BusinessStatusSummary,
  ColumnInfo,
  JulebCashierSaleSummary,
  JulebPaymentMethodSummary,
  KpiMetric,
  SalesColumnMapping,
  SalesSwotAnalysis,
  SheetData,
  TimeComparisonPeriod,
  TimeGranularity,
} from '../types';
import { parseDateValue } from './excelParser';

export const parseCleanNumber = (val: any): number => {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val).replace(/[^0-9.-]+/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
};

export const isUnitPriceColumn = (colName?: string): boolean => {
  if (!colName) return false;
  const name = colName.toLowerCase();
  return (
    name.includes('سعر البيع') ||
    name.includes('سعر_البيع') ||
    name.includes('سعر الحبة') ||
    name.includes('سعر الوحدة') ||
    name.includes('سعر_الوحدة') ||
    name.includes('سعر القطعة') ||
    name.includes('سعر المفرد') ||
    name.includes('سعر التجزئة') ||
    name.includes('unit price') ||
    name.includes('unit_price') ||
    name.includes('unitprice') ||
    name.includes('item price') ||
    name.includes('piece price') ||
    name.includes('retail price') ||
    (name.includes('سعر') && !name.includes('إجمالي') && !name.includes('اجمالي') && !name.includes('مجموع')) ||
    (name.includes('price') && !name.includes('total') && !name.includes('gross') && !name.includes('sum'))
  );
};

export const isUnitCostColumn = (colName?: string): boolean => {
  if (!colName) return false;
  const name = colName.toLowerCase();
  return (
    name.includes('سعر التكلفة') ||
    name.includes('تكلفة الحبة') ||
    name.includes('تكلفة الوحدة') ||
    name.includes('تكلفة_الوحدة') ||
    name.includes('سعر الشراء') ||
    name.includes('تكلفة القطعة') ||
    name.includes('unit cost') ||
    name.includes('unit_cost') ||
    name.includes('unitcost') ||
    name.includes('item cost') ||
    name.includes('purchase price') ||
    name.includes('buy price')
  );
};

export interface SalesExecutiveSummary {
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  profitMarginPercent: number;
  totalOrders: number;
  avgOrderValue: number;
  totalSoldQty: number;
  activeSalesDays: number;
  dailyAvgRevenue: number;
  highestDay: { date: string; revenue: number; orders: number } | null;
  lowestDay: { date: string; revenue: number; orders: number } | null;
  minOrderValue: number | null;
  maxOrderValue: number | null;
  growthPercent: number | null;
  profitGrowthPercent: number | null;
  cashierList: JulebCashierSaleSummary[];
  paymentMethods: JulebPaymentMethodSummary[];
  cashTotal: number;
  nonCashTotal: number;
  cashSharePercent: number;
  dailySeries: { date: string; revenue: number; profit: number; orders: number }[];
  source: 'juleb_orders' | 'sheet_rows';
}

export const formatNumber = (val: number, maxFrac = 2): string => {
  const n = Number(val) || 0;
  return n.toLocaleString(undefined, { maximumFractionDigits: maxFrac });
};

export const isMonetaryMetricName = (metricName?: string): boolean => {
  if (!metricName) return true;
  const n = metricName.toLowerCase();
  return !/(qty|quantity|count|units|orders|transactions|الكمية|كمية|عدد\s*الفواتير|عدد\s*العمليات|العدد|مرات)/i.test(n);
};

export const computeSalesExecutiveSummary = (
  sheet: SheetData,
  salesMapping?: SalesColumnMapping,
  liveSnapshot?: BranchAnalyticsSnapshot | null
): SalesExecutiveSummary => {
  const { rows, columns } = sheet;
  const numericCols = columns.filter((c) => c.type === 'number');
  const mapping = salesMapping || autoDetectSalesMapping(columns);

  const revColName =
    (mapping.revenueCol && columns.some((c) => c.name === mapping.revenueCol) ? mapping.revenueCol : '') ||
    numericCols.find((c) => /revenue|sales|مبيعات|إيراد|ايراد|مبلغ/i.test(c.name))?.name ||
    numericCols[0]?.name ||
    '';
  const profitColName =
    (mapping.profitCol && columns.some((c) => c.name === mapping.profitCol) ? mapping.profitCol : '') ||
    numericCols.find((c) => c.name !== revColName && /profit|ربح|أرباح|ارباح|صافي/i.test(c.name))?.name ||
    '';
  const costColName =
    (mapping.costCol && columns.some((c) => c.name === mapping.costCol) ? mapping.costCol : '') ||
    numericCols.find((c) => c.name !== revColName && c.name !== profitColName && /cost|expense|تكلفة|مصروف|مصاريف/i.test(c.name))?.name ||
    '';
  const qtyColName =
    (mapping.qtyCol && columns.some((c) => c.name === mapping.qtyCol) ? mapping.qtyCol : '') ||
    numericCols.find((c) => /الكمية|كمية|qty|quantity|units/i.test(c.name))?.name ||
    '';
  const txColName =
    columns.find((c) => /عدد\s*الفواتير|عدد\s*العمليات|orders|transactions/i.test(c.name))?.name || '';
  const dateColName =
    (mapping.dateCol && columns.some((c) => c.name === mapping.dateCol) ? mapping.dateCol : '') ||
    columns.find((c) => c.type === 'date')?.name ||
    '';
  const cashierColName =
    (mapping.salespersonCol && columns.some((c) => c.name === mapping.salespersonCol) ? mapping.salespersonCol : '') ||
    columns.find((c) => /كاشير|الصيدلي|cashier|pharmacist|salesperson|employee/i.test(c.name))?.name ||
    '';

  const isRevUnitPrice =
    mapping.revenueType === 'unit_price' ||
    (mapping.revenueType === undefined && revColName ? isUnitPriceColumn(revColName) : false);
  const isCostUnitCost =
    mapping.costType === 'unit_cost' ||
    (mapping.costType === undefined && costColName ? isUnitCostColumn(costColName) : false);

  let rowTotalRev = 0;
  let rowTotalCost = 0;
  let rowTotalProfit = 0;
  let rowTotalQty = 0;
  let rowTotalTx = 0;

  const dailySheetMap = new Map<string, { revenue: number; profit: number; orders: number }>();
  const cashierSheetMap = new Map<
    string,
    { revenue: number; orders: number; byDay: Map<string, number> }
  >();

  for (const r of rows) {
    const qty = qtyColName ? parseCleanNumber(r[qtyColName]) : 1;
    const rawRev = revColName ? parseCleanNumber(r[revColName]) : 0;
    const rev = isRevUnitPrice && qtyColName ? rawRev * qty : rawRev;

    const hasCost = Boolean(costColName && r[costColName] !== null && r[costColName] !== undefined && r[costColName] !== '');
    const rawCost = hasCost ? parseCleanNumber(r[costColName]) : 0;
    const cost = hasCost ? (isCostUnitCost && qtyColName ? rawCost * qty : rawCost) : 0;

    const hasProfit = Boolean(profitColName && r[profitColName] !== null && r[profitColName] !== undefined && r[profitColName] !== '');
    const profit = hasProfit
      ? parseCleanNumber(r[profitColName])
      : hasCost
      ? rev - cost
      : rev * 0.25;

    const tx = txColName ? Math.max(1, parseCleanNumber(r[txColName])) : 1;

    rowTotalRev += rev;
    rowTotalCost += hasCost ? cost : Math.max(0, rev - profit);
    rowTotalProfit += profit;
    if (qtyColName) rowTotalQty += qty;
    rowTotalTx += tx;

    let isoDate = '';
    if (dateColName && r[dateColName] !== null && r[dateColName] !== undefined && r[dateColName] !== '') {
      const parsed = parseDateValue(r[dateColName]);
      if (parsed) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const d = String(parsed.getDate()).padStart(2, '0');
        isoDate = `${y}-${m}-${d}`;
      }
    }

    if (isoDate) {
      const prevD = dailySheetMap.get(isoDate) || { revenue: 0, profit: 0, orders: 0 };
      prevD.revenue += rev;
      prevD.profit += profit;
      prevD.orders += tx;
      dailySheetMap.set(isoDate, prevD);
    }

    if (cashierColName && r[cashierColName]) {
      const cname = String(r[cashierColName]).trim();
      if (cname) {
        let ce = cashierSheetMap.get(cname);
        if (!ce) {
          ce = { revenue: 0, orders: 0, byDay: new Map() };
          cashierSheetMap.set(cname, ce);
        }
        ce.revenue += rev;
        ce.orders += tx;
        if (isoDate) {
          ce.byDay.set(isoDate, (ce.byDay.get(isoDate) || 0) + rev);
        }
      }
    }
  }

  const branchTotals = liveSnapshot?.dailyBranchTotals?.filter((d) => d.date) || [];
  const useLiveOrderTotals = Boolean(
    liveSnapshot &&
      branchTotals.length > 0 &&
      (!revColName || /قيمة المبيعات|revenue/i.test(revColName))
  );

  let totalRevenue = Math.round(rowTotalRev * 100) / 100;
  let totalOrders = txColName ? Math.round(rowTotalTx) : rows.length;
  let dailySeries: { date: string; revenue: number; profit: number; orders: number }[] = [];

  if (useLiveOrderTotals) {
    const branchSumRev = branchTotals.reduce((s, d) => s + (Number(d.revenue) || 0), 0);
    const branchSumOrders = branchTotals.reduce((s, d) => s + (Number(d.orders) || 0), 0);
    if (branchSumRev > 0 || totalRevenue === 0) {
      totalRevenue = Math.round((liveSnapshot?.salesSummary?.totalRevenue || branchSumRev) * 100) / 100;
    }
    if (branchSumOrders > 0) {
      totalOrders = liveSnapshot?.salesSummary?.totalOrders || branchSumOrders;
    }
    dailySeries = [...branchTotals]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        revenue: Math.round((Number(d.revenue) || 0) * 100) / 100,
        profit: Math.round((dailySheetMap.get(d.date)?.profit ?? d.revenue * 0.25) * 100) / 100,
        orders: Number(d.orders) || 0,
      }));
  } else {
    dailySeries = Array.from(dailySheetMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({
        date,
        revenue: Math.round(v.revenue * 100) / 100,
        profit: Math.round(v.profit * 100) / 100,
        orders: Math.round(v.orders),
      }));
  }

  const totalCost = Math.round(rowTotalCost * 100) / 100;
  const totalProfit = Math.round(rowTotalProfit * 100) / 100;
  const profitMarginPercent =
    totalRevenue > 0 ? Math.round((totalProfit / totalRevenue) * 1000) / 10 : 0;
  const avgOrderValue = totalOrders > 0 ? Math.round((totalRevenue / totalOrders) * 100) / 100 : 0;

  const positiveDays = dailySeries.filter((d) => d.revenue > 0);
  const activeSalesDays = positiveDays.length || dailySeries.length;
  const dailyAvgRevenue =
    activeSalesDays > 0 ? Math.round((totalRevenue / activeSalesDays) * 100) / 100 : 0;

  const highestDay =
    positiveDays.length > 0
      ? positiveDays.reduce((best, d) => (d.revenue > best.revenue ? d : best), positiveDays[0])
      : null;
  const lowestDay =
    positiveDays.length > 0
      ? positiveDays.reduce((low, d) => (d.revenue < low.revenue ? d : low), positiveDays[0])
      : null;

  let growthPercent: number | null = null;
  let profitGrowthPercent: number | null = null;
  if (dailySeries.length >= 2) {
    const mid = Math.floor(dailySeries.length / 2);
    const firstHalf = dailySeries.slice(0, mid);
    const secondHalf = dailySeries.slice(mid);
    const revA = firstHalf.reduce((s, d) => s + d.revenue, 0);
    const revB = secondHalf.reduce((s, d) => s + d.revenue, 0);
    if (revA > 0) {
      growthPercent = Math.round(((revB - revA) / revA) * 1000) / 10;
    }
    const profA = firstHalf.reduce((s, d) => s + d.profit, 0);
    const profB = secondHalf.reduce((s, d) => s + d.profit, 0);
    if (Math.abs(profA) > 0) {
      profitGrowthPercent = Math.round(((profB - profA) / Math.abs(profA)) * 1000) / 10;
    }
  }

  let cashierList: JulebCashierSaleSummary[] = [];
  if (liveSnapshot?.cashierSales && liveSnapshot.cashierSales.length > 0) {
    cashierList = [...liveSnapshot.cashierSales].sort((a, b) => b.revenue - a.revenue);
  } else if (cashierSheetMap.size > 0) {
    const sumCashierRev = Array.from(cashierSheetMap.values()).reduce(
      (s, c) => s + Math.max(0, c.revenue),
      0
    );
    cashierList = Array.from(cashierSheetMap.entries())
      .map(([cashier, val]) => {
        const dayEntries = Array.from(val.byDay.entries()).filter(([, rv]) => rv > 0);
        const hi =
          dayEntries.length > 0
            ? dayEntries.reduce((b, cur) => (cur[1] > b[1] ? cur : b), dayEntries[0])
            : null;
        const lo =
          dayEntries.length > 0
            ? dayEntries.reduce((l, cur) => (cur[1] < l[1] ? cur : l), dayEntries[0])
            : null;
        const rev = Math.round(val.revenue * 100) / 100;
        const orders = Math.round(val.orders);
        const activeDays = dayEntries.length;
        return {
          cashier,
          orders,
          revenue: rev,
          sharePercent: sumCashierRev > 0 ? Math.round((Math.max(0, rev) / sumCashierRev) * 1000) / 10 : 0,
          avgOrderValue: orders > 0 ? Math.round((rev / orders) * 100) / 100 : 0,
          activeDays,
          dailyAvg: activeDays > 0 ? Math.round((rev / activeDays) * 100) / 100 : 0,
          highestDayDate: hi ? hi[0] : null,
          highestDayRevenue: hi ? Math.round(hi[1] * 100) / 100 : 0,
          lowestDayDate: lo ? lo[0] : null,
          lowestDayRevenue: lo ? Math.round(lo[1] * 100) / 100 : 0,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }

  const paymentMethods = liveSnapshot?.paymentMethodTotals ? [...liveSnapshot.paymentMethodTotals] : [];
  const totalPay = paymentMethods.reduce((s, m) => s + Math.max(0, m.total), 0);
  const cashTotal =
    liveSnapshot?.salesSummary?.cashTotal ??
    Math.round(paymentMethods.filter((m) => m.isCash).reduce((s, m) => s + m.total, 0) * 100) / 100;
  const nonCashTotal =
    liveSnapshot?.salesSummary?.nonCashTotal ??
    Math.round(Math.max(0, totalPay - cashTotal) * 100) / 100;
  const cashSharePercent =
    liveSnapshot?.salesSummary?.cashSharePercent ??
    (totalPay > 0 ? Math.round((cashTotal / totalPay) * 1000) / 10 : 0);

  return {
    totalRevenue,
    totalCost,
    totalProfit,
    profitMarginPercent,
    totalOrders,
    avgOrderValue,
    totalSoldQty: Math.round(rowTotalQty * 100) / 100,
    activeSalesDays,
    dailyAvgRevenue,
    highestDay: highestDay ? { date: highestDay.date, revenue: highestDay.revenue, orders: highestDay.orders } : null,
    lowestDay: lowestDay ? { date: lowestDay.date, revenue: lowestDay.revenue, orders: lowestDay.orders } : null,
    minOrderValue: liveSnapshot?.salesSummary?.minOrderValue ?? null,
    maxOrderValue: liveSnapshot?.salesSummary?.maxOrderValue ?? null,
    growthPercent,
    profitGrowthPercent,
    cashierList,
    paymentMethods,
    cashTotal,
    nonCashTotal,
    cashSharePercent,
    dailySeries,
    source: useLiveOrderTotals ? 'juleb_orders' : 'sheet_rows',
  };
};

export const computeKpiMetrics = (
  sheet: SheetData,
  lang: 'ar' | 'en',
  salesMapping?: SalesColumnMapping,
  liveSnapshot?: BranchAnalyticsSnapshot | null
): KpiMetric[] => {
  const isAr = lang === 'ar';
  const { rows, columns } = sheet;

  if (!rows || rows.length === 0) return [];

  const summary = computeSalesExecutiveSummary(sheet, salesMapping, liveSnapshot);
  const numericCols = columns.filter((c) => c.type === 'number');
  const revColName = salesMapping?.revenueCol || numericCols[0]?.name || (isAr ? 'المبيعات' : 'Sales');
  const sparkRev =
    summary.dailySeries.length > 1
      ? summary.dailySeries.slice(-10).map((d) => d.revenue)
      : rows.slice(0, 10).map((r) => parseCleanNumber(r[revColName]));
  const sparkProfit =
    summary.dailySeries.length > 1
      ? summary.dailySeries.slice(-10).map((d) => d.profit)
      : undefined;

  const kpis: KpiMetric[] = [];

  // 1. Total Revenue + real chronological growth
  kpis.push({
    id: 'revenue',
    title: isAr ? 'إجمالي المبيعات' : 'Total Revenue',
    titleEn: 'Total Revenue',
    value: summary.totalRevenue,
    formattedValue: formatCurrency(summary.totalRevenue, isAr),
    changePercent: summary.growthPercent !== null ? summary.growthPercent : undefined,
    trend:
      summary.growthPercent !== null
        ? summary.growthPercent > 0
          ? 'up'
          : summary.growthPercent < 0
          ? 'down'
          : 'neutral'
        : undefined,
    color: 'emerald',
    icon: 'TrendingUp',
    subtitle:
      summary.activeSalesDays > 0
        ? isAr
          ? `المتوسط اليومي: ${formatCurrency(summary.dailyAvgRevenue, isAr)} (${summary.activeSalesDays} يوم)`
          : `Daily avg: ${formatCurrency(summary.dailyAvgRevenue, isAr)} (${summary.activeSalesDays}d)`
        : isAr
        ? `متوسط العملية: ${formatCurrency(summary.avgOrderValue, isAr)}`
        : `Avg order: ${formatCurrency(summary.avgOrderValue, isAr)}`,
    sparkline: sparkRev,
  });

  // 2. Net Profit + Margin
  kpis.push({
    id: 'profit',
    title: isAr ? 'صافي الربح المحقق' : 'Net Profit',
    titleEn: 'Net Profit',
    value: summary.totalProfit,
    formattedValue: formatCurrency(summary.totalProfit, isAr),
    changePercent: summary.profitGrowthPercent !== null ? summary.profitGrowthPercent : undefined,
    trend:
      summary.profitGrowthPercent !== null
        ? summary.profitGrowthPercent > 0
          ? 'up'
          : summary.profitGrowthPercent < 0
          ? 'down'
          : 'neutral'
        : undefined,
    color: 'blue',
    icon: 'DollarSign',
    subtitle: isAr
      ? `هامش الربح: ${summary.profitMarginPercent.toFixed(1)}% | التكلفة: ${formatCurrency(summary.totalCost, isAr)}`
      : `Margin: ${summary.profitMarginPercent.toFixed(1)}% | Cost: ${formatCurrency(summary.totalCost, isAr)}`,
    sparkline: sparkProfit,
  });

  // 3. Orders Count & Average Basket
  kpis.push({
    id: 'orders',
    title:
      summary.source === 'juleb_orders'
        ? isAr
          ? 'عدد الفواتير ومتوسط السلة'
          : 'POS Orders & Avg Basket'
        : isAr
        ? 'عدد العمليات ومتوسط الفاتورة'
        : 'Transactions & Avg Basket',
    titleEn: 'Orders & Avg Basket',
    value: summary.totalOrders,
    formattedValue: formatNumber(summary.totalOrders, 0),
    color: 'indigo',
    icon: 'Layers',
    subtitle: isAr
      ? `متوسط الفاتورة: ${formatCurrency(summary.avgOrderValue, isAr)}${
          summary.totalSoldQty > 0 ? ` | الوحدات: ${formatNumber(summary.totalSoldQty, 0)}` : ''
        }`
      : `Avg basket: ${formatCurrency(summary.avgOrderValue, isAr)}${
          summary.totalSoldQty > 0 ? ` | Units: ${formatNumber(summary.totalSoldQty, 0)}` : ''
        }`,
  });

  // 4. Peak & Lowest Sales Day (or Cash / Max-Min Fallback)
  if (summary.highestDay) {
    const peak = summary.highestDay;
    const low = summary.lowestDay;
    kpis.push({
      id: 'peak_trough_day',
      title: isAr ? 'أعلى وأدنى يوم بيع' : 'Peak & Lowest Sales Day',
      titleEn: 'Peak & Lowest Sales Day',
      value: peak.revenue,
      formattedValue: formatCurrency(peak.revenue, isAr),
      color: 'purple',
      icon: 'BarChart2',
      subtitle: low
        ? isAr
          ? `أعلى: ${peak.date} | أدنى: ${formatCurrency(low.revenue, isAr)} (${low.date})`
          : `High: ${peak.date} | Low: ${formatCurrency(low.revenue, isAr)} (${low.date})`
        : peak.date,
    });
  } else {
    const revValues = rows.map((r) => parseCleanNumber(r[revColName])).filter((v) => v > 0);
    const maxRow = revValues.length ? Math.max(...revValues) : 0;
    const minRow = revValues.length ? Math.min(...revValues) : 0;
    kpis.push({
      id: 'peak_trough_tx',
      title: isAr ? 'أعلى وأدنى قيمة عملية' : 'Max & Min Transaction',
      titleEn: 'Max & Min Transaction',
      value: maxRow,
      formattedValue: formatCurrency(maxRow, isAr),
      color: 'purple',
      icon: 'BarChart2',
      subtitle: isAr
        ? `الأدنى: ${formatCurrency(minRow, isAr)} | إجمالي السجلات: ${rows.length}`
        : `Min: ${formatCurrency(minRow, isAr)} | Rows: ${rows.length}`,
    });
  }

  return kpis;
};

export const computeBusinessStatus = (sheet: SheetData, lang: 'ar' | 'en'): BusinessStatusSummary => {
  const { rows, columns } = sheet;
  if (!rows || rows.length === 0) {
    return {
      overallHealthScore: 80,
      statusCounts: [],
      targetAchievedPercent: 85,
      totalVolume: 0,
      completionRate: 0,
    };
  }

  const statusCol = columns.find((c) => c.type === 'status') || columns.find((c) => {
    const n = c.name.toLowerCase();
    return n.includes('status') || n.includes('حالة') || n.includes('موقف');
  });

  const statusMap: Record<string, number> = {};
  const statusColorPalette = [
    '#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#64748b',
  ];

  let completedCount = 0;
  let inProgressCount = 0;
  let delayedCount = 0;

  if (statusCol) {
    rows.forEach((r) => {
      const val = String(r[statusCol.name] || (lang === 'ar' ? 'أخرى' : 'Other')).trim();
      statusMap[val] = (statusMap[val] || 0) + 1;

      const lowerVal = val.toLowerCase();
      if (lowerVal.includes('مكتمل') || lowerVal.includes('complete') || lowerVal.includes('done') || lowerVal.includes('نجاح')) {
        completedCount++;
      } else if (lowerVal.includes('قيد') || lowerVal.includes('progress') || lowerVal.includes('جاري') || lowerVal.includes('active')) {
        inProgressCount++;
      } else if (lowerVal.includes('متأخر') || lowerVal.includes('delay') || lowerVal.includes('late') || lowerVal.includes('overdue')) {
        delayedCount++;
      }
    });
  }

  const statusCounts = Object.entries(statusMap).map(([status, count], index) => {
    const percentage = Math.round((count / rows.length) * 100);
    let color = statusColorPalette[index % statusColorPalette.length];

    const lower = status.toLowerCase();
    if (lower.includes('مكتمل') || lower.includes('complete') || lower.includes('نجاح')) color = '#10b981';
    else if (lower.includes('قيد') || lower.includes('progress') || lower.includes('جاري')) color = '#3b82f6';
    else if (lower.includes('معلق') || lower.includes('pending') || lower.includes('انتظار')) color = '#f59e0b';
    else if (lower.includes('متأخر') || lower.includes('delay') || lower.includes('ملغي') || lower.includes('cancel')) color = '#ef4444';

    return {
      status,
      count,
      percentage,
      color,
    };
  });

  const completionRate = rows.length > 0 && completedCount > 0
    ? Math.round((completedCount / rows.length) * 100)
    : 78;

  let healthScore = Math.round(
    (completedCount * 100 + inProgressCount * 70 - delayedCount * 50) / (rows.length || 1)
  );
  if (isNaN(healthScore) || healthScore <= 0) healthScore = 84;
  healthScore = Math.min(98, Math.max(35, healthScore));

  return {
    overallHealthScore: healthScore,
    statusCounts,
    targetAchievedPercent: Math.min(100, Math.round(completionRate * 1.1)),
    totalVolume: rows.length,
    completionRate,
  };
};

const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
];

const ENGLISH_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

/**
 * Intelligent Time-series Aggregation (Daily, Monthly, Quarterly, Yearly)
 * covering 100% of rows sorted chronologically.
 */
export const aggregateTimeSeries = (
  rows: Record<string, any>[],
  dateCol: string,
  valCol: string,
  granularity: TimeGranularity,
  aggregation: 'sum' | 'avg' | 'count' | 'min' | 'max' = 'sum',
  lang: 'ar' | 'en' = 'ar'
): {
  labels: string[];
  values: number[];
  periods: TimeComparisonPeriod[];
  summary: {
    total: number;
    avg: number;
    highestPeriod: { label: string; value: number } | null;
    lowestPeriod: { label: string; value: number } | null;
    growthTotal: number;
  };
} => {
  const isAr = lang === 'ar';
  const groupMap: Map<string, { sortKey: number; label: string; numbers: number[] }> = new Map();

  rows.forEach((row) => {
    const rawDate = row[dateCol];
    const parsedDate = parseDateValue(rawDate);
    if (!parsedDate) return;

    const rawVal = row[valCol];
    const val = typeof rawVal === 'number' ? rawVal : parseFloat(String(rawVal).replace(/[^0-9.-]+/g, '')) || 0;

    const year = parsedDate.getFullYear();
    const month = parsedDate.getMonth(); // 0 - 11
    const day = parsedDate.getDate();

    let groupKey = '';
    let sortKey = 0;
    let label = '';

    switch (granularity) {
      case 'year': {
        groupKey = `${year}`;
        sortKey = year * 10000;
        label = `${year}`;
        break;
      }
      case 'quarter': {
        const q = Math.floor(month / 3) + 1;
        groupKey = `${year}-Q${q}`;
        sortKey = year * 10000 + q * 100;
        label = isAr ? `الربع ${q} (${year})` : `Q${q} ${year}`;
        break;
      }
      case 'month': {
        const monthNum = String(month + 1).padStart(2, '0');
        groupKey = `${year}-${monthNum}`;
        sortKey = year * 10000 + (month + 1) * 100;
        const monthName = isAr ? ARABIC_MONTHS[month] : ENGLISH_MONTHS[month];
        label = `${monthName} ${year}`;
        break;
      }
      case 'day':
      default: {
        const monthNum = String(month + 1).padStart(2, '0');
        const dayNum = String(day).padStart(2, '0');
        groupKey = `${year}-${monthNum}-${dayNum}`;
        sortKey = year * 10000 + (month + 1) * 100 + day;
        const monthName = isAr ? ARABIC_MONTHS[month] : ENGLISH_MONTHS[month];
        label = `${day} ${monthName} ${year}`;
        break;
      }
    }

    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, { sortKey, label, numbers: [] });
    }

    groupMap.get(groupKey)!.numbers.push(val);
  });

  // Sort groups chronologically
  const sortedEntries = Array.from(groupMap.values()).sort((a, b) => a.sortKey - b.sortKey);

  const labels: string[] = [];
  const values: number[] = [];
  const periods: TimeComparisonPeriod[] = [];

  let highestPeriod: { label: string; value: number } | null = null;
  let lowestPeriod: { label: string; value: number } | null = null;

  sortedEntries.forEach((item, index) => {
    const nums = item.numbers;
    let computedVal = 0;
    if (nums.length > 0) {
      if (aggregation === 'sum') {
        computedVal = nums.reduce((a, b) => a + b, 0);
      } else if (aggregation === 'avg') {
        computedVal = nums.reduce((a, b) => a + b, 0) / nums.length;
      } else if (aggregation === 'count') {
        computedVal = nums.length;
      } else if (aggregation === 'min') {
        computedVal = Math.min(...nums);
      } else if (aggregation === 'max') {
        computedVal = Math.max(...nums);
      }
    }

    const roundedVal = Math.round(computedVal * 100) / 100;
    labels.push(item.label);
    values.push(roundedVal);

    // Calculate growth vs previous period
    let growthPercent: number | undefined;
    if (index > 0 && values[index - 1] > 0) {
      growthPercent = Math.round(((roundedVal - values[index - 1]) / values[index - 1]) * 1000) / 10;
    }

    if (!highestPeriod || roundedVal > highestPeriod.value) {
      highestPeriod = { label: item.label, value: roundedVal };
    }
    if (!lowestPeriod || roundedVal < lowestPeriod.value) {
      lowestPeriod = { label: item.label, value: roundedVal };
    }

    periods.push({
      periodLabel: item.label,
      totalValue: roundedVal,
      avgValue: nums.length > 0 ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : 0,
      count: nums.length,
      growthPercent,
    });
  });

  const total = values.reduce((a, b) => a + b, 0);
  const avg = values.length > 0 ? total / values.length : 0;
  const growthTotal = values.length > 1 && values[0] > 0
    ? Math.round(((values[values.length - 1] - values[0]) / values[0]) * 1000) / 10
    : 0;

  return {
    labels,
    values,
    periods,
    summary: {
      total: Math.round(total * 100) / 100,
      avg: Math.round(avg * 100) / 100,
      highestPeriod,
      lowestPeriod,
      growthTotal,
    },
  };
};

export const aggregateData = (
  rows: Record<string, any>[],
  xCol: string,
  yCol: string,
  aggregation: 'sum' | 'avg' | 'count' | 'min' | 'max'
): { labels: string[]; values: number[] } => {
  const groups: Record<string, number[]> = {};

  rows.forEach((row) => {
    const key = String(row[xCol] ?? 'N/A').trim();
    const rawVal = row[yCol];
    const val = typeof rawVal === 'number' ? rawVal : parseFloat(String(rawVal).replace(/[^0-9.-]+/g, '')) || 0;

    if (!groups[key]) {
      groups[key] = [];
    }
    groups[key].push(val);
  });

  const labels = Object.keys(groups);
  const values = labels.map((label) => {
    const nums = groups[label];
    if (nums.length === 0) return 0;

    switch (aggregation) {
      case 'sum':
        return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
      case 'avg':
        return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
      case 'count':
        return nums.length;
      case 'min':
        return Math.min(...nums);
      case 'max':
        return Math.max(...nums);
      default:
        return nums.reduce((a, b) => a + b, 0);
    }
  });

  return { labels, values };
};

import { getCurrencySymbol, getSectionCurrency } from './currencyManager';

export const formatCurrency = (
  val: number,
  isAr: boolean,
  explicitCurrencyCode?: string
): string => {
  let code = explicitCurrencyCode;
  if (!code && typeof window !== 'undefined') {
    const mode = new URLSearchParams(window.location.search).get('mode');
    if (mode === 'inventory') {
      code = getSectionCurrency('inventory', 'SAR');
    } else {
      code = getSectionCurrency('sales', 'SAR');
    }
  }
  const sym = getCurrencySymbol(code || 'SAR', isAr);

  if (val >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(1)} ${isAr ? `مليون ${sym}` : `M ${sym}`}`;
  }
  if (val >= 1_000) {
    return `${(val / 1_000).toFixed(1)} ${isAr ? `ألف ${sym}` : `K ${sym}`}`;
  }
  return `${val.toLocaleString()} ${sym}`;
};

import {
  ProductColumnMapping,
  ProductAnalyticsItem,
  ProductAnalyticsSummary,
  ItemMovementSpeed,
  RestockUrgency,
  MovementPattern,
  DailyItemSalePoint,
  JulebProductSnapshot,
} from '../types';

/**
 * Automatically guesses the best matching columns for Product & Inventory Analysis
 */
export const autoDetectProductMapping = (columns: ColumnInfo[]): ProductColumnMapping => {
  const findCol = (keywords: string[], preferredType?: 'number' | 'string' | 'date', excludeCols: string[] = []): string => {
    const candidates = columns.filter((c) => !excludeCols.includes(c.name));

    // 1. Try exact or strong match with preferred type
    if (preferredType) {
      const typedMatch = candidates.find(
        (c) =>
          c.type === preferredType &&
          keywords.some((kw) => c.name.toLowerCase().includes(kw.toLowerCase()))
      );
      if (typedMatch) return typedMatch.name;
    }

    // 2. Try any column name match
    const anyMatch = candidates.find((c) =>
      keywords.some((kw) => c.name.toLowerCase().includes(kw.toLowerCase()))
    );
    if (anyMatch) return anyMatch.name;

    return '';
  };

  const itemNameCol =
    findCol(
      [
        'اسم الصنف', 'الصنف', 'صنف', 'المنتج', 'منتج', 'اسم المنتج', 'البند', 'السلعة', 'بيان الصنف',
        'item', 'product', 'sku', 'product name', 'item name', 'description', 'البيان', 'اسم المشروع', 'project'
      ],
      'string'
    ) ||
    columns.find((c) => c.type === 'string')?.name ||
    columns[0]?.name ||
    '';

  const categoryCol = findCol(
    [
      'القسم', 'قسم', 'الفئة', 'فئة', 'التصنيف', 'تصنيف', 'المجموعة', 'مجموعة', 'القطاع', 'الفرع',
      'category', 'department', 'group', 'section', 'brand', 'type', 'class', 'region'
    ],
    'string',
    [itemNameCol]
  );

  const soldQtyCol = findCol(
    [
      'الكمية المباعة', 'كمية المبيعات', 'الكمية', 'كمية', 'مبيعات كمية', 'عدد الوحدات', 'المباع', 'عدد المباع',
      'sold qty', 'quantity', 'qty', 'units sold', 'sales qty', 'volume', 'count', 'units'
    ],
    'number',
    [itemNameCol, categoryCol]
  );

  const currentStockCol = findCol(
    [
      'المخزون الحالي', 'الرصيد الحالي', 'المخزون', 'رصيد المخزن', 'المتبقي', 'الرصيد', 'كمية المخزون', 'المتوفر',
      'current stock', 'stock', 'inventory', 'on hand', 'available', 'balance', 'remaining'
    ],
    'number',
    [itemNameCol, categoryCol, soldQtyCol]
  );

  const revenueCol =
    findCol(
      [
        'قيمة المبيعات', 'إجمالي المبيعات', 'اجمالي المبيعات', 'المبيعات', 'الإيرادات', 'الايرادات', 'إيراد', 'سعر البيع', 'القيمة', 'المبلغ',
        'revenue', 'sales', 'total sales', 'amount', 'turnover', 'gross sales', 'price', 'budget', 'الميزانية'
      ],
      'number',
      [itemNameCol, categoryCol, soldQtyCol, currentStockCol]
    ) ||
    columns.find((c) => c.type === 'number' && c.name !== soldQtyCol && c.name !== currentStockCol)?.name ||
    '';

  const costCol = findCol(
    [
      'التكلفة', 'تكلفة المبيعات', 'تكلفة', 'سعر الشراء', 'سعر التكلفة', 'المصروف', 'التكلفة المباشرة',
      'cost', 'cogs', 'unit cost', 'total cost', 'expense', 'spent', 'purchase'
    ],
    'number',
    [itemNameCol, categoryCol, soldQtyCol, currentStockCol, revenueCol]
  );

  const profitCol = findCol(
    [
      'صافي الربح', 'الربح', 'الأرباح', 'ارباح', 'هامش الربح', 'مجمل الربح', 'ربحية',
      'profit', 'net profit', 'margin', 'gross profit', 'earnings', 'gain'
    ],
    'number',
    [itemNameCol, categoryCol, soldQtyCol, currentStockCol, revenueCol, costCol]
  );

  const dateCol =
    findCol(
      [
        'التاريخ', 'تاريخ', 'تاريخ العملية', 'تاريخ البيع', 'تاريخ الفاتورة', 'الفترة', 'الشهر',
        'date', 'order date', 'invoice date', 'sale date', 'period', 'time', 'month'
      ],
      'date',
      []
    ) ||
    columns.find((c) => c.type === 'date' && !/دخول|إنشاء|آخر بيع|receipt|entry|created|last sale/i.test(c.name))?.name ||
    columns.find((c) => c.type === 'date')?.name ||
    '';

  const firstReceiptDateCol = findCol(
    ['تاريخ أول دخول', 'أول دخول', 'first receipt', 'first entry'],
    undefined,
    [dateCol]
  );

  const lastReceiptDateCol = findCol(
    ['تاريخ آخر دخول', 'آخر دخول', 'last receipt', 'last entry'],
    undefined,
    [dateCol, firstReceiptDateCol]
  );

  const lastSaleDateCol = findCol(
    ['تاريخ آخر بيع', 'آخر بيع', 'last sale', 'last sold'],
    undefined,
    [dateCol, firstReceiptDateCol, lastReceiptDateCol]
  );

  const receiptCountCol = findCol(
    ['عدد مرات الشراء', 'عدد التوريدات', 'مرات الشراء', 'receipt count', 'purchase count'],
    'number',
    [soldQtyCol, currentStockCol, revenueCol, costCol, profitCol]
  );

  const productCreatedDateCol = findCol(
    ['تاريخ الإنشاء', 'تاريخ الإضافة', 'created date', 'create_date'],
    undefined,
    [dateCol, firstReceiptDateCol, lastReceiptDateCol, lastSaleDateCol]
  );

  const barcodeCol = findCol(
    ['الباركود', 'باركود', 'gtin', 'barcode'],
    undefined,
    [itemNameCol, categoryCol]
  );

  const isRevUnit = isUnitPriceColumn(revenueCol);
  const isCostUnit = isUnitCostColumn(costCol);

  return {
    itemNameCol,
    categoryCol,
    soldQtyCol,
    currentStockCol,
    revenueCol,
    revenueType: isRevUnit ? 'unit_price' : 'total',
    costCol,
    costType: isCostUnit ? 'unit_cost' : 'total',
    profitCol,
    dateCol,
    firstReceiptDateCol,
    lastReceiptDateCol,
    lastSaleDateCol,
    receiptCountCol,
    productCreatedDateCol,
    barcodeCol,
  };
};

const toIsoDateStr = (val: any): string | null => {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'string') {
    const m = val.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const d = parseDateValue(val);
  if (!d || isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
};

const daysBetweenIsoDates = (earlierIso: string | null, laterIso: string): number | null => {
  if (!earlierIso || !laterIso) return null;
  const t1 = new Date(`${earlierIso}T12:00:00`).getTime();
  const t2 = new Date(`${laterIso}T12:00:00`).getTime();
  if (isNaN(t1) || isNaN(t2)) return null;
  return Math.max(0, Math.round((t2 - t1) / (1000 * 60 * 60 * 24)));
};

/**
 * Analyzes products for:
 * - Best sellers & movement velocity (Fast / Medium / Slow)
 * - King Items (صنف كينج): Fast-moving + Highest Profit contributors
 * - Restock detection & Suggested Order Quantities based on sales velocity, target coverage days, and safety stock
 * - Daily movement regularity vs bulk-spike detection + new/stale/one-time-purchase lifecycle rules
 */
export const analyzeProductsAndInventory = (
  rows: Record<string, any>[],
  mapping: ProductColumnMapping,
  options: {
    startDate?: string;
    endDate?: string;
    categoryFilter?: string;
    targetCoverageDays: number;
    safetyStockPercent: number;
    defaultPeriodDays: number;
    useManualPeriodDays?: boolean;
    recentArrivalDays?: number;
    staleNotEnteredDays?: number;
    excludeLongNotEntered?: boolean;
    excludeOneTimePurchase?: boolean;
    snapshotProductsByName?: Map<string, JulebProductSnapshot>;
  },
  lang: 'ar' | 'en' = 'ar'
): {
  items: ProductAnalyticsItem[];
  allItems: ProductAnalyticsItem[];
  summary: ProductAnalyticsSummary;
  categories: string[];
  dateBounds: { minDate: string; maxDate: string } | null;
} => {
  const isAr = lang === 'ar';

  // 1. Discover Date Bounds & Categories across all rows
  let minDateTs = Infinity;
  let maxDateTs = -Infinity;
  const categorySet = new Set<string>();

  rows.forEach((row) => {
    if (mapping.categoryCol && row[mapping.categoryCol]) {
      categorySet.add(String(row[mapping.categoryCol]).trim());
    }
    if (mapping.dateCol && row[mapping.dateCol]) {
      const d = parseDateValue(row[mapping.dateCol]);
      if (d) {
        const ts = d.getTime();
        if (ts < minDateTs) minDateTs = ts;
        if (ts > maxDateTs) maxDateTs = ts;
      }
    }
  });

  const dateBounds =
    minDateTs !== Infinity && maxDateTs !== -Infinity
      ? {
          minDate: new Date(minDateTs).toISOString().split('T')[0],
          maxDate: new Date(maxDateTs).toISOString().split('T')[0],
        }
      : null;

  // 2. Filter rows by selected Date Period and Category
  const startTs = !options.useManualPeriodDays && options.startDate ? new Date(options.startDate + 'T00:00:00').getTime() : null;
  const endTs = !options.useManualPeriodDays && options.endDate ? new Date(options.endDate + 'T23:59:59').getTime() : null;

  let filteredMinTs = Infinity;
  let filteredMaxTs = -Infinity;

  const filteredRows = rows.filter((row) => {
    if (options.categoryFilter && options.categoryFilter !== 'all' && mapping.categoryCol) {
      const catVal = String(row[mapping.categoryCol] ?? '').trim();
      if (catVal !== options.categoryFilter) return false;
    }

    if (mapping.dateCol && !options.useManualPeriodDays && (startTs || endTs)) {
      const d = parseDateValue(row[mapping.dateCol]);
      if (!d) return false;
      const ts = d.getTime();
      if (startTs && ts < startTs) return false;
      if (endTs && ts > endTs) return false;
    }

    if (mapping.dateCol && row[mapping.dateCol]) {
      const d = parseDateValue(row[mapping.dateCol]);
      if (d) {
        const ts = d.getTime();
        if (ts < filteredMinTs) filteredMinTs = ts;
        if (ts > filteredMaxTs) filteredMaxTs = ts;
      }
    }

    return true;
  });

  // Determine number of analyzed days in the period
  let analyzedDaysCount = Math.max(1, options.defaultPeriodDays || 30);
  if (options.useManualPeriodDays || !mapping.dateCol) {
    analyzedDaysCount = Math.max(1, options.defaultPeriodDays || 30);
  } else if (startTs && endTs && endTs >= startTs) {
    analyzedDaysCount = Math.max(1, Math.round((endTs - startTs) / (1000 * 60 * 60 * 24)) + 1);
  } else if (filteredMinTs !== Infinity && filteredMaxTs !== -Infinity) {
    const diffDays = Math.round((filteredMaxTs - filteredMinTs) / (1000 * 60 * 60 * 24)) + 1;
    analyzedDaysCount = Math.max(1, diffDays);
  }

  // 3. Group and aggregate by Item Name
  const itemMap = new Map<
    string,
    {
      itemName: string;
      category: string;
      soldQty: number;
      currentStock: number | null;
      revenue: number;
      cost: number;
      profit: number;
      hasExplicitProfit: boolean;
      hasExplicitCost: boolean;
      transactionsCount: number;
      dailyMap: Map<string, DailyItemSalePoint>;
      firstReceiptDate: string | null;
      lastReceiptDate: string | null;
      lastSaleDateFromCol: string | null;
      productCreatedDate: string | null;
      receiptCount: number | null;
      barcode: string;
    }
  >();

  // Check whether revenue and cost columns represent Unit Prices or Totals
  const isRevUnitPrice =
    mapping.revenueType === 'unit_price' ||
    (mapping.revenueType === undefined && mapping.revenueCol ? isUnitPriceColumn(mapping.revenueCol) : false);

  const isCostUnitCost =
    mapping.costType === 'unit_cost' ||
    (mapping.costType === undefined && mapping.costCol ? isUnitCostColumn(mapping.costCol) : false);

  filteredRows.forEach((row) => {
    const rawName = mapping.itemNameCol ? row[mapping.itemNameCol] : null;
    const itemName = rawName !== null && rawName !== undefined && String(rawName).trim() !== ''
      ? String(rawName).trim()
      : isAr ? 'صنف غير مسمى' : 'Unnamed Item';

    const category =
      mapping.categoryCol && row[mapping.categoryCol]
        ? String(row[mapping.categoryCol]).trim()
        : isAr ? 'عام' : 'General';

    // If Sold Quantity column is mapped, sum it; otherwise each transaction row counts as 1 unit
    const qty = mapping.soldQtyCol ? parseCleanNumber(row[mapping.soldQtyCol]) : 1;

    // Revenue: if mapped column is unit selling price, multiply by sold quantity; otherwise take total revenue directly
    const rawRev = mapping.revenueCol ? parseCleanNumber(row[mapping.revenueCol]) : 0;
    const rev = isRevUnitPrice ? rawRev * qty : rawRev;

    // Cost: if mapped column is unit cost, multiply by sold quantity; otherwise take total cost directly
    const hasCost = Boolean(mapping.costCol && row[mapping.costCol] !== null && row[mapping.costCol] !== undefined && row[mapping.costCol] !== '');
    const rawCost = hasCost ? parseCleanNumber(row[mapping.costCol]) : 0;
    const cost = hasCost ? (isCostUnitCost ? rawCost * qty : rawCost) : 0;

    // Profit
    const hasProfit = Boolean(mapping.profitCol && row[mapping.profitCol] !== null && row[mapping.profitCol] !== undefined && row[mapping.profitCol] !== '');
    let profit = 0;
    if (hasProfit) {
      profit = parseCleanNumber(row[mapping.profitCol]);
    } else if (hasCost && rev > 0) {
      profit = rev - cost;
    } else {
      // Fallback estimated 30% margin if neither profit nor cost is mapped
      profit = rev * 0.3;
    }

    const computedCost = hasCost ? cost : Math.max(0, rev - profit);

    // Current Stock (take latest known stock value for the item, or sum if distinct warehouse rows)
    const hasStock = Boolean(
      mapping.currentStockCol &&
        row[mapping.currentStockCol] !== null &&
        row[mapping.currentStockCol] !== undefined &&
        String(row[mapping.currentStockCol]).trim() !== ''
    );
    const stockVal = hasStock ? parseCleanNumber(row[mapping.currentStockCol]) : null;

    const rowDateIso = mapping.dateCol ? toIsoDateStr(row[mapping.dateCol]) : null;
    const firstRecIso = mapping.firstReceiptDateCol ? toIsoDateStr(row[mapping.firstReceiptDateCol]) : null;
    const lastRecIso = mapping.lastReceiptDateCol ? toIsoDateStr(row[mapping.lastReceiptDateCol]) : null;
    const lastSaleColIso = mapping.lastSaleDateCol ? toIsoDateStr(row[mapping.lastSaleDateCol]) : null;
    const createdIso = mapping.productCreatedDateCol ? toIsoDateStr(row[mapping.productCreatedDateCol]) : null;
    const recCntRaw = mapping.receiptCountCol && row[mapping.receiptCountCol] !== null && row[mapping.receiptCountCol] !== undefined && row[mapping.receiptCountCol] !== ''
      ? parseCleanNumber(row[mapping.receiptCountCol])
      : null;
    const rowBarcode = mapping.barcodeCol && row[mapping.barcodeCol] ? String(row[mapping.barcodeCol]).trim() : '';

    if (!itemMap.has(itemName)) {
      itemMap.set(itemName, {
        itemName,
        category,
        soldQty: 0,
        currentStock: stockVal,
        revenue: 0,
        cost: 0,
        profit: 0,
        hasExplicitProfit: hasProfit,
        hasExplicitCost: hasCost,
        transactionsCount: 0,
        dailyMap: new Map(),
        firstReceiptDate: firstRecIso,
        lastReceiptDate: lastRecIso,
        lastSaleDateFromCol: lastSaleColIso,
        productCreatedDate: createdIso,
        receiptCount: recCntRaw,
        barcode: rowBarcode,
      });
    }

    const entry = itemMap.get(itemName)!;
    entry.soldQty += qty;
    entry.revenue += rev;
    entry.cost += computedCost;
    entry.profit += profit;
    entry.transactionsCount += qty !== 0 || rev !== 0 ? 1 : 0;
    if (stockVal !== null) {
      // Keep latest row's current stock snapshot
      entry.currentStock = stockVal;
    }
    if (firstRecIso && (!entry.firstReceiptDate || firstRecIso < entry.firstReceiptDate)) {
      entry.firstReceiptDate = firstRecIso;
    }
    if (lastRecIso && (!entry.lastReceiptDate || lastRecIso > entry.lastReceiptDate)) {
      entry.lastReceiptDate = lastRecIso;
    }
    if (lastSaleColIso && (!entry.lastSaleDateFromCol || lastSaleColIso > entry.lastSaleDateFromCol)) {
      entry.lastSaleDateFromCol = lastSaleColIso;
    }
    if (createdIso && !entry.productCreatedDate) {
      entry.productCreatedDate = createdIso;
    }
    if (recCntRaw !== null && (entry.receiptCount === null || recCntRaw > entry.receiptCount)) {
      entry.receiptCount = recCntRaw;
    }
    if (rowBarcode && !entry.barcode) {
      entry.barcode = rowBarcode;
    }
    if (rowDateIso && (qty !== 0 || rev !== 0)) {
      const prevD = entry.dailyMap.get(rowDateIso) || { date: rowDateIso, qty: 0, revenue: 0, cost: 0, txCount: 0 };
      prevD.qty += qty;
      prevD.revenue += rev;
      prevD.cost = (prevD.cost || 0) + computedCost;
      prevD.txCount += 1;
      entry.dailyMap.set(rowDateIso, prevD);
    }
  });

  const rawItems = Array.from(itemMap.values());
  const totalSoldQty = rawItems.reduce((sum, i) => sum + i.soldQty, 0);
  const totalRevenue = rawItems.reduce((sum, i) => sum + i.revenue, 0);
  const totalCost = rawItems.reduce((sum, i) => sum + i.cost, 0);
  const totalProfit = rawItems.reduce((sum, i) => sum + i.profit, 0);

  // 4. Sort by Sold Quantity descending to classify ABC movement speed (Fast / Medium / Slow)
  const sortedByQty = [...rawItems].sort((a, b) => {
    if (b.soldQty !== a.soldQty) return b.soldQty - a.soldQty;
    return b.revenue - a.revenue;
  });

  const movementMap = new Map<string, ItemMovementSpeed>();
  let cumulativeQty = 0;

  sortedByQty.forEach((item, idx) => {
    const prevCumShare = totalSoldQty > 0 ? (cumulativeQty / totalSoldQty) * 100 : 100;
    cumulativeQty += item.soldQty;
    const rankPercentile = sortedByQty.length > 0 ? idx / sortedByQty.length : 0;

    // Fast moving (Class A): top items driving up to ~65% of total quantity OR top 30% of items with positive sales
    let speed: ItemMovementSpeed = 'slow';
    if (item.soldQty <= 0) {
      speed = 'slow';
    } else if (prevCumShare < 65 || rankPercentile < 0.3) {
      speed = 'fast';
    } else if (prevCumShare < 90 || rankPercentile < 0.7) {
      speed = 'medium';
    } else {
      speed = 'slow';
    }
    movementMap.set(item.itemName, speed);
  });

  // 5. Identify "King Items" (صنف كينج):
  // Fast-moving items that generate the highest net profit (above median profit of fast-moving items, or top 50% of fast movers by profit)
  const fastMovers = rawItems
    .filter((i) => movementMap.get(i.itemName) === 'fast' && i.profit > 0)
    .sort((a, b) => b.profit - a.profit);

  const kingSet = new Map<string, number>();
  const kingCutoff = Math.max(1, Math.ceil(fastMovers.length * 0.5));
  fastMovers.slice(0, kingCutoff).forEach((item, index) => {
    kingSet.set(item.itemName, index + 1);
  });

  // 6. Build full ProductAnalyticsItem list with Restock, Daily Regularity & Lifecycle Flags
  const targetDays = Math.max(1, options.targetCoverageDays || 30);
  const safetyMultiplier = 1 + Math.max(0, options.safetyStockPercent || 20) / 100;
  const recentArrivalDays = Math.max(1, options.recentArrivalDays ?? 30);
  const staleNotEnteredDays = Math.max(7, options.staleNotEnteredDays ?? 120);
  const refDateIso = dateBounds?.maxDate || new Date().toISOString().split('T')[0];

  const allItems: ProductAnalyticsItem[] = sortedByQty.map((raw, index) => {
    const speed = movementMap.get(raw.itemName) || 'slow';
    const isKingItem = kingSet.has(raw.itemName);
    const kingRank = kingSet.get(raw.itemName);

    const snapProd = options.snapshotProductsByName?.get(raw.itemName.trim().toLowerCase());
    const dailyRunRate = analyzedDaysCount > 0 ? raw.soldQty / analyzedDaysCount : 0;
    const unitPrice = raw.soldQty > 0 ? raw.revenue / raw.soldQty : (snapProd?.salePrice ?? 0);
    const unitCost =
      raw.soldQty > 0 && raw.cost > 0
        ? raw.cost / raw.soldQty
        : snapProd && snapProd.costPrice > 0
        ? snapProd.costPrice
        : unitPrice > 0
        ? unitPrice * 0.72
        : 0;
    const unitProfit = raw.soldQty > 0 ? raw.profit / raw.soldQty : Math.max(0, unitPrice - unitCost);
    const profitMarginPercent = raw.revenue > 0 ? Math.round((raw.profit / raw.revenue) * 1000) / 10 : (unitPrice > 0 ? Math.round(((unitPrice - unitCost) / unitPrice) * 1000) / 10 : 0);

    // Daily Movement Pattern (Regular vs Bulk Spike vs Sporadic)
    const dailySales = Array.from(raw.dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    let activeSaleDays = 0;
    let maxSingleDayQty = 0;
    let maxSingleDayDate: string | null = null;
    let sumSqShares = 0;

    dailySales.forEach((d) => {
      if (d.qty > 0) {
        activeSaleDays += 1;
        if (d.qty > maxSingleDayQty) {
          maxSingleDayQty = d.qty;
          maxSingleDayDate = d.date;
        }
        if (raw.soldQty > 0) {
          const share = d.qty / raw.soldQty;
          sumSqShares += share * share;
        }
      }
    });

    const maxDaySharePercent = raw.soldQty > 0 ? Math.round((maxSingleDayQty / raw.soldQty) * 1000) / 10 : 0;
    const effectiveActiveDays = sumSqShares > 0 ? Math.round((1 / sumSqShares) * 10) / 10 : 0;
    const regularityScore =
      raw.soldQty <= 0
        ? 0
        : Math.max(
            0,
            Math.min(100, Math.round((100 - maxDaySharePercent) * 0.65 + Math.min(effectiveActiveDays, 10) * 3.5))
          );

    const minRegularDays = Math.min(3, Math.max(2, Math.floor(analyzedDaysCount / 5)));
    let movementPattern: MovementPattern = 'no_sales';
    if (raw.soldQty <= 0) {
      movementPattern = 'no_sales';
    } else if (
      raw.soldQty >= 2 &&
      (maxDaySharePercent >= 60 || (activeSaleDays <= 2 && maxSingleDayQty >= 4 && maxDaySharePercent >= 50))
    ) {
      movementPattern = 'bulk_spike';
    } else if (activeSaleDays >= minRegularDays && maxDaySharePercent < 55 && effectiveActiveDays >= 2.2) {
      movementPattern = 'regular';
    } else {
      movementPattern = 'sporadic';
    }

    // Lifecycle & Receipt Metadata (from mapped columns or Juleb snapshot enrichment)
    const firstReceiptDate = raw.firstReceiptDate || snapProd?.firstReceiptDate || null;
    const lastReceiptDate = raw.lastReceiptDate || snapProd?.lastReceiptDate || null;
    const productCreatedDate = raw.productCreatedDate || snapProd?.createdDate || null;
    const receiptCount = raw.receiptCount !== null ? raw.receiptCount : (snapProd?.receiptCount ?? null);
    const totalReceivedQty = snapProd?.totalReceivedQty ?? null;

    let lastSaleFromDaily: string | null = null;
    dailySales.forEach((d) => {
      if (d.qty > 0 && (!lastSaleFromDaily || d.date > lastSaleFromDaily)) {
        lastSaleFromDaily = d.date;
      }
    });
    const lastSaleCandidates = [lastSaleFromDaily, raw.lastSaleDateFromCol, snapProd?.lastSaleDate || null].filter(Boolean) as string[];
    const lastSaleDate = lastSaleCandidates.length > 0 ? lastSaleCandidates.sort().reverse()[0] : null;
    const neverSoldInHistory = !lastSaleDate && raw.soldQty <= 0;

    const earliestAnchor = firstReceiptDate || productCreatedDate;
    const daysInBranch = daysBetweenIsoDates(earliestAnchor, refDateIso);
    const daysSinceLastReceipt = daysBetweenIsoDates(lastReceiptDate, refDateIso);
    const daysSinceLastSale = lastSaleDate
      ? daysBetweenIsoDates(lastSaleDate, refDateIso)
      : earliestAnchor
      ? daysBetweenIsoDates(earliestAnchor, refDateIso)
      : analyzedDaysCount;

    const isNewItem = Boolean(
      (firstReceiptDate && (daysBetweenIsoDates(firstReceiptDate, refDateIso) ?? 9999) <= recentArrivalDays) ||
        (productCreatedDate && (daysBetweenIsoDates(productCreatedDate, refDateIso) ?? 9999) <= recentArrivalDays)
    );
    const isRecentArrival = Boolean(
      lastReceiptDate && daysSinceLastReceipt !== null && daysSinceLastReceipt <= recentArrivalDays
    );
    const isLongNotEntered = Boolean(
      lastReceiptDate && daysSinceLastReceipt !== null && daysSinceLastReceipt >= staleNotEnteredDays
    );
    const isOneTimePurchase = Boolean(receiptCount === 1 && !isNewItem && !isRecentArrival);

    // Velocity weight: King & Fast items get full safety buffer; Medium gets 85% buffer; Slow gets 50% buffer
    const velocityBufferFactor = isKingItem
      ? safetyMultiplier * 1.1
      : speed === 'fast'
      ? safetyMultiplier
      : speed === 'medium'
      ? 1 + (safetyMultiplier - 1) * 0.6
      : 1.0;

    const requiredForPeriod = dailyRunRate * targetDays * velocityBufferFactor;

    let daysOfInventoryLeft: number | null = null;
    let suggestedOrderQty = 0;
    let restockUrgency: RestockUrgency = 'sufficient';

    if (raw.currentStock !== null) {
      daysOfInventoryLeft = dailyRunRate > 0 ? Math.round((raw.currentStock / dailyRunRate) * 10) / 10 : 999;
      const deficit = requiredForPeriod - raw.currentStock;
      suggestedOrderQty = deficit > 0 ? Math.ceil(deficit) : 0;

      if (raw.soldQty <= 0) {
        restockUrgency =
          !isNewItem && !isRecentArrival && raw.currentStock > 0 ? 'overstock' : 'sufficient';
      } else if (raw.currentStock <= 0 || daysOfInventoryLeft <= 7 || (isKingItem && daysOfInventoryLeft <= 12)) {
        restockUrgency = 'critical';
      } else if (daysOfInventoryLeft < targetDays || suggestedOrderQty > 0) {
        restockUrgency = 'needed';
      } else if (daysOfInventoryLeft > targetDays * 2.5 && speed === 'slow' && !isNewItem && !isRecentArrival) {
        restockUrgency = 'overstock';
      } else {
        restockUrgency = 'sufficient';
      }
    } else {
      suggestedOrderQty = Math.ceil(requiredForPeriod);
      if (isKingItem || speed === 'fast') {
        restockUrgency = 'critical';
      } else if (speed === 'medium') {
        restockUrgency = 'needed';
      } else {
        restockUrgency = 'sufficient';
      }
    }

    return {
      id: `prod-${index + 1}`,
      productId: snapProd?.id,
      barcode: raw.barcode || snapProd?.barcode || '',
      defaultCode: snapProd?.code || '',
      itemName: raw.itemName,
      category: raw.category,
      soldQty: Math.round(raw.soldQty * 100) / 100,
      currentStock: raw.currentStock !== null ? Math.round(raw.currentStock * 100) / 100 : null,
      revenue: Math.round(raw.revenue * 100) / 100,
      cost: Math.round(raw.cost * 100) / 100,
      profit: Math.round(raw.profit * 100) / 100,
      profitMarginPercent,
      unitPrice: Math.round(unitPrice * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
      unitProfit: Math.round(unitProfit * 100) / 100,
      dailyRunRate: Math.round(dailyRunRate * 100) / 100,
      daysOfInventoryLeft,
      movementSpeed: speed,
      qtySharePercent: totalSoldQty > 0 ? Math.round((raw.soldQty / totalSoldQty) * 1000) / 10 : 0,
      revenueSharePercent: totalRevenue > 0 ? Math.round((raw.revenue / totalRevenue) * 1000) / 10 : 0,
      profitSharePercent: totalProfit > 0 ? Math.round((raw.profit / totalProfit) * 1000) / 10 : 0,
      isKingItem,
      kingRank,
      restockUrgency,
      suggestedOrderQty,
      transactionsCount: raw.transactionsCount,
      dailySales,
      activeSaleDays,
      maxSingleDayQty: Math.round(maxSingleDayQty * 100) / 100,
      maxSingleDayDate,
      maxDaySharePercent,
      effectiveActiveDays,
      regularityScore,
      movementPattern,
      firstReceiptDate,
      lastReceiptDate,
      lastSaleDate,
      productCreatedDate,
      receiptCount,
      totalReceivedQty,
      daysInBranch,
      daysSinceLastReceipt,
      daysSinceLastSale,
      neverSoldInHistory,
      isNewItem,
      isRecentArrival,
      isLongNotEntered,
      isOneTimePurchase,
    };
  });

  const items = allItems.filter((it) => {
    if (options.excludeLongNotEntered && it.isLongNotEntered) return false;
    if (options.excludeOneTimePurchase && it.isOneTimePurchase) return false;
    return true;
  });

  const fastMovingCount = items.filter((i) => i.movementSpeed === 'fast').length;
  const mediumMovingCount = items.filter((i) => i.movementSpeed === 'medium').length;
  const slowMovingCount = items.filter((i) => i.movementSpeed === 'slow').length;
  const kingItems = items.filter((i) => i.isKingItem).sort((a, b) => (a.kingRank || 99) - (b.kingRank || 99));
  const restockNeededCount = items.filter((i) => i.restockUrgency === 'critical' || i.restockUrgency === 'needed').length;
  const totalSuggestedOrderUnits = items.reduce((sum, i) => sum + i.suggestedOrderQty, 0);
  const estimatedRestockCost = items.reduce((sum, i) => {
    const unitCost = i.soldQty > 0 ? i.cost / i.soldQty : i.unitPrice * 0.7;
    return sum + i.suggestedOrderQty * unitCost;
  }, 0);

  const regularPatternCount = items.filter((i) => i.movementPattern === 'regular').length;
  const bulkSpikeCount = items.filter((i) => i.movementPattern === 'bulk_spike').length;
  const newOrRecentCount = allItems.filter((i) => i.isNewItem || i.isRecentArrival).length;
  const longNotEnteredCount = allItems.filter((i) => i.isLongNotEntered).length;
  const oneTimePurchaseCount = allItems.filter((i) => i.isOneTimePurchase).length;
  const staleOrOneTimeCount = allItems.filter((i) => i.isLongNotEntered || i.isOneTimePurchase).length;

  return {
    items,
    allItems,
    summary: {
      totalUniqueItems: items.length,
      totalSoldQty: Math.round(totalSoldQty * 100) / 100,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalCost: Math.round(totalCost * 100) / 100,
      totalProfit: Math.round(totalProfit * 100) / 100,
      overallMarginPercent: totalRevenue > 0 ? Math.round((totalProfit / totalRevenue) * 1000) / 10 : 0,
      analyzedDaysCount,
      fastMovingCount,
      mediumMovingCount,
      slowMovingCount,
      kingItemsCount: kingItems.length,
      restockNeededCount,
      totalSuggestedOrderUnits,
      estimatedRestockCost: Math.round(estimatedRestockCost),
      topKingItem: kingItems[0] || null,
      topSellingItem: items[0] || null,
      regularPatternCount,
      bulkSpikeCount,
      newOrRecentCount,
      staleOrOneTimeCount,
      longNotEnteredCount,
      oneTimePurchaseCount,
      excludedCount: allItems.length - items.length,
    },
    categories: Array.from(categorySet),
    dateBounds,
  };
};

/**
 * Automatically detects the columns needed for Sales Analysis (Financials, Category, Region, Client, Salesperson, Date, Status)
 */
export const autoDetectSalesMapping = (columns: ColumnInfo[]): SalesColumnMapping => {
  const findCol = (
    keywords: string[],
    preferredType?: 'number' | 'string' | 'date' | 'status',
    excludeCols: string[] = []
  ): string => {
    const candidates = columns.filter((c) => !excludeCols.includes(c.name));
    if (preferredType) {
      const typedMatch = candidates.find(
        (c) =>
          c.type === preferredType &&
          keywords.some((kw) => c.name.toLowerCase().includes(kw.toLowerCase()))
      );
      if (typedMatch) return typedMatch.name;
    }
    const anyMatch = candidates.find((c) =>
      keywords.some((kw) => c.name.toLowerCase().includes(kw.toLowerCase()))
    );
    return anyMatch ? anyMatch.name : '';
  };

  const revenueCol =
    findCol(
      [
        'قيمة المبيعات', 'إجمالي المبيعات', 'اجمالي المبيعات', 'المبيعات', 'الإيرادات', 'الايرادات', 'إيراد', 'المبلغ', 'القيمة', 'الميزانية',
        'revenue', 'sales', 'total sales', 'amount', 'turnover', 'budget'
      ],
      'number'
    ) ||
    columns.find((c) => c.type === 'number')?.name ||
    '';

  const costCol = findCol(
    [
      'التكلفة', 'التكلفة المباشرة', 'تكلفة المبيعات', 'تكلفة', 'المصروف', 'المصروف الفعلي', 'مصاريف',
      'cost', 'cogs', 'expense', 'spent', 'actual spent'
    ],
    'number',
    [revenueCol]
  );

  const profitCol = findCol(
    [
      'صافي الربح', 'الربح', 'الأرباح', 'ارباح', 'هامش الربح', 'مجمل الربح',
      'profit', 'net profit', 'margin', 'earnings'
    ],
    'number',
    [revenueCol, costCol]
  );

  const qtyCol = findCol(
    [
      'الكمية المباعة', 'الكمية', 'كمية', 'عدد الوحدات', 'العدد',
      'sold qty', 'quantity', 'qty', 'units', 'volume'
    ],
    'number',
    [revenueCol, costCol, profitCol]
  );

  const categoryCol =
    findCol(
      [
        'القسم / الفئة', 'فئة المنتجات', 'القسم', 'الفئة', 'القطاع', 'التصنيف', 'اسم الصنف', 'المنتج',
        'category', 'department', 'sector', 'segment', 'product', 'item name'
      ],
      'string'
    ) ||
    columns.find((c) => c.type === 'string')?.name ||
    '';

  const regionCol = findCol(
    [
      'الفرع / المنطقة', 'الفرع', 'المنطقة', 'المدينة', 'الموقع', 'المحافظة',
      'region', 'branch', 'city', 'location', 'area', 'zone'
    ],
    'string',
    [categoryCol]
  );

  const clientCol = findCol(
    [
      'اسم العميل', 'العميل', 'العملاء', 'الزبون', 'الشركة', 'الجهة',
      'client', 'customer', 'account', 'company', 'buyer'
    ],
    'string',
    [categoryCol, regionCol]
  );

  const salespersonCol = findCol(
    [
      'الكاشير / الصيدلي', 'الكاشير', 'كاشير', 'الصيدلي', 'مدير الحساب', 'المندوب', 'مندوب المبيعات', 'البائع', 'مدير المشروع', 'المسؤول', 'الموظف',
      'cashier', 'pharmacist', 'employee', 'salesperson', 'account manager', 'rep', 'sales rep', 'agent', 'manager'
    ],
    'string',
    [categoryCol, regionCol, clientCol]
  );

  const dateCol =
    findCol(
      [
        'التاريخ', 'تاريخ العملية', 'تاريخ', 'تاريخ البيع', 'تاريخ البدء', 'الفترة', 'الشهر',
        'date', 'order date', 'invoice date', 'start date', 'period', 'month'
      ],
      'date'
    ) ||
    columns.find((c) => c.type === 'date')?.name ||
    '';

  const statusCol =
    findCol(
      [
        'حالة الطلب', 'حالة العملية', 'الحالة', 'حالة', 'موقف المشروع', 'الموقف',
        'status', 'state', 'stage', 'condition'
      ],
      'status'
    ) ||
    columns.find((c) => c.type === 'status')?.name ||
    '';

  const isRevUnit = isUnitPriceColumn(revenueCol);
  const isCostUnit = isUnitCostColumn(costCol);

  return {
    revenueCol,
    revenueType: isRevUnit ? 'unit_price' : 'total',
    costCol,
    costType: isCostUnit ? 'unit_cost' : 'total',
    profitCol,
    qtyCol,
    categoryCol,
    regionCol,
    clientCol,
    salespersonCol,
    dateCol,
    statusCol,
  };
};

/**
 * Deep Sales SWOT Analysis Engine:
 * Extracts Strengths (نقاط القوة), Weaknesses (نقاط الضعف), and Actionable Improvement Proposals (مقترحات تحسين المبيعات)
 */
export const analyzeSalesStrengthsWeaknessesAndTips = (
  sheet: SheetData,
  mapping: SalesColumnMapping,
  lang: 'ar' | 'en' = 'ar'
): SalesSwotAnalysis => {
  const isAr = lang === 'ar';
  const { rows } = sheet;

  const strengths: SalesSwotAnalysis['strengths'] = [];
  const weaknesses: SalesSwotAnalysis['weaknesses'] = [];
  const recommendations: SalesSwotAnalysis['recommendations'] = [];

  let totalRevenue = 0;
  let totalProfit = 0;
  let totalCost = 0;

  const catMap = new Map<string, { rev: number; profit: number; count: number }>();
  const regionMap = new Map<string, { rev: number; profit: number; count: number }>();
  const clientMap = new Map<string, { rev: number; profit: number; count: number }>();
  const repMap = new Map<string, { rev: number; profit: number; count: number }>();

  let delayedOrCancelledCount = 0;
  let lowMarginTransactions = 0;

  const isRevUnitPrice =
    mapping.revenueType === 'unit_price' ||
    (mapping.revenueType === undefined && mapping.revenueCol ? isUnitPriceColumn(mapping.revenueCol) : false);

  const isCostUnitCost =
    mapping.costType === 'unit_cost' ||
    (mapping.costType === undefined && mapping.costCol ? isUnitCostColumn(mapping.costCol) : false);

  rows.forEach((row) => {
    const qty = mapping.qtyCol ? parseCleanNumber(row[mapping.qtyCol]) : 1;
    const rawRev = mapping.revenueCol ? parseCleanNumber(row[mapping.revenueCol]) : 0;
    const rev = isRevUnitPrice ? rawRev * qty : rawRev;

    const hasCost = Boolean(mapping.costCol && row[mapping.costCol] !== null && row[mapping.costCol] !== undefined && row[mapping.costCol] !== '');
    const rawCost = hasCost ? parseCleanNumber(row[mapping.costCol]) : 0;
    const cost = hasCost ? (isCostUnitCost ? rawCost * qty : rawCost) : 0;

    const hasProfit = Boolean(mapping.profitCol && row[mapping.profitCol] !== null && row[mapping.profitCol] !== undefined && row[mapping.profitCol] !== '');
    const profit = hasProfit
      ? parseCleanNumber(row[mapping.profitCol])
      : hasCost && rev > 0
      ? rev - cost
      : rev * 0.25;

    const computedCost = hasCost ? cost : Math.max(0, rev - profit);

    totalRevenue += rev;
    totalProfit += profit;
    totalCost += computedCost;

    if (rev > 0 && profit / rev < 0.15) {
      lowMarginTransactions++;
    }

    if (mapping.categoryCol && row[mapping.categoryCol]) {
      const key = String(row[mapping.categoryCol]).trim();
      const curr = catMap.get(key) || { rev: 0, profit: 0, count: 0 };
      curr.rev += rev;
      curr.profit += profit;
      curr.count += 1;
      catMap.set(key, curr);
    }

    if (mapping.regionCol && row[mapping.regionCol]) {
      const key = String(row[mapping.regionCol]).trim();
      const curr = regionMap.get(key) || { rev: 0, profit: 0, count: 0 };
      curr.rev += rev;
      curr.profit += profit;
      curr.count += 1;
      regionMap.set(key, curr);
    }

    if (mapping.clientCol && row[mapping.clientCol]) {
      const key = String(row[mapping.clientCol]).trim();
      const curr = clientMap.get(key) || { rev: 0, profit: 0, count: 0 };
      curr.rev += rev;
      curr.profit += profit;
      curr.count += 1;
      clientMap.set(key, curr);
    }

    if (mapping.salespersonCol && row[mapping.salespersonCol]) {
      const key = String(row[mapping.salespersonCol]).trim();
      const curr = repMap.get(key) || { rev: 0, profit: 0, count: 0 };
      curr.rev += rev;
      curr.profit += profit;
      curr.count += 1;
      repMap.set(key, curr);
    }

    if (mapping.statusCol && row[mapping.statusCol]) {
      const st = String(row[mapping.statusCol]).toLowerCase();
      if (
        st.includes('متأخر') ||
        st.includes('معلق') ||
        st.includes('ملغي') ||
        st.includes('delay') ||
        st.includes('pending') ||
        st.includes('cancel')
      ) {
        delayedOrCancelledCount++;
      }
    }
  });

  const overallMarginPercent =
    totalRevenue > 0 ? Math.round((totalProfit / totalRevenue) * 1000) / 10 : 0;
  const avgOrderValue = rows.length > 0 ? Math.round(totalRevenue / rows.length) : 0;

  // Sort helper
  const getSortedList = (map: Map<string, { rev: number; profit: number; count: number }>) =>
    Array.from(map.entries())
      .map(([name, data]) => ({
        name,
        revenue: data.rev,
        profit: data.profit,
        count: data.count,
        margin: data.rev > 0 ? Math.round((data.profit / data.rev) * 1000) / 10 : 0,
        sharePercent: totalRevenue > 0 ? Math.round((data.rev / totalRevenue) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

  const sortedCats = getSortedList(catMap);
  const sortedRegions = getSortedList(regionMap);
  const sortedClients = getSortedList(clientMap);
  const sortedReps = getSortedList(repMap);

  const topCategory = sortedCats[0] || null;
  const weakestCategory = sortedCats.length > 1 ? sortedCats[sortedCats.length - 1] : null;
  const topRegion = sortedRegions[0] || null;
  const weakestRegion = sortedRegions.length > 1 ? sortedRegions[sortedRegions.length - 1] : null;
  const topClient = sortedClients[0] || null;

  // --- 1. BUILD STRENGTHS (نقاط القوة) ---
  if (topCategory) {
    strengths.push({
      id: 'str-cat',
      title: isAr
        ? `قيادة قوية لقطاع/فئة "${topCategory.name}"`
        : `Dominant Category Performance: "${topCategory.name}"`,
      detail: isAr
        ? `يحقق هذا القسم أعلى إيرادات بقيمة ${formatCurrency(topCategory.revenue, isAr)} (${topCategory.sharePercent}% من إجمالي المبيعات) وبهامش ربح ${topCategory.margin}%.`
        : `Generates ${formatCurrency(topCategory.revenue, isAr)} (${topCategory.sharePercent}% of total sales) with a ${topCategory.margin}% profit margin.`,
      metric: `${topCategory.sharePercent}%`,
    });
  }

  if (overallMarginPercent >= 25) {
    strengths.push({
      id: 'str-margin',
      title: isAr
        ? `كفاءة ربحية ممتازة وهامش صافي مرتفع (${overallMarginPercent}%)`
        : `Strong Overall Profit Margin (${overallMarginPercent}%)`,
      detail: isAr
        ? `صافي الأرباح المحقق بلغ ${formatCurrency(totalProfit, isAr)} من إجمالي مبيعات ${formatCurrency(totalRevenue, isAr)}، مما يمنح المنشأة مرونة مالية عالية للتوسع والعروض الترويجية.`
        : `Net profit reached ${formatCurrency(totalProfit, isAr)} from ${formatCurrency(totalRevenue, isAr)} in sales, providing strong financial cushion for growth.`,
      metric: `${overallMarginPercent}%`,
    });
  }

  if (topRegion) {
    strengths.push({
      id: 'str-region',
      title: isAr
        ? `تفوق سوقي وجغرافي في "${topRegion.name}"`
        : `Regional Market Stronghold in "${topRegion.name}"`,
      detail: isAr
        ? `يتصدر فرع/منطقة "${topRegion.name}" المبيعات بحصة ${topRegion.sharePercent}% (${formatCurrency(topRegion.revenue, isAr)}) عبر ${topRegion.count} صفقة ناجحة.`
        : `Leads regional revenue with ${topRegion.sharePercent}% share (${formatCurrency(topRegion.revenue, isAr)}) across ${topRegion.count} transactions.`,
      metric: formatCurrency(topRegion.revenue, isAr),
    });
  }

  if (topClient) {
    strengths.push({
      id: 'str-client',
      title: isAr
        ? `ولاء وقوة الحسابات الكبرى (في مقدمتهم: ${topClient.name})`
        : `High-Value Key Account Retention (${topClient.name})`,
      detail: isAr
        ? `ساهم العميل "${topClient.name}" بمبيعات قدرها ${formatCurrency(topClient.revenue, isAr)} (${topClient.sharePercent}% من الإجمالي)، مما يعكس ثقة العملاء الاستراتيجيين.`
        : `Top client "${topClient.name}" contributed ${formatCurrency(topClient.revenue, isAr)} (${topClient.sharePercent}% of total revenue).`,
      metric: `${topClient.sharePercent}%`,
    });
  }

  if (sortedReps.length > 0) {
    const bestRep = sortedReps[0];
    strengths.push({
      id: 'str-rep',
      title: isAr
        ? `أداء بيعي متميز لـ "${bestRep.name}"`
        : `Top Sales Execution by "${bestRep.name}"`,
      detail: isAr
        ? `حقق أعلى حصيلة مبيعات بقيمة ${formatCurrency(bestRep.revenue, isAr)} (${bestRep.sharePercent}% من الإجمالي) عبر ${bestRep.count} عملية.`
        : `Closed ${formatCurrency(bestRep.revenue, isAr)} (${bestRep.sharePercent}% of total volume) across ${bestRep.count} deals.`,
      metric: formatCurrency(bestRep.revenue, isAr),
    });
  }

  // --- 2. BUILD WEAKNESSES (نقاط الضعف والتحديات) ---
  if (weakestCategory) {
    weaknesses.push({
      id: 'weak-cat',
      title: isAr
        ? `ضعف مساهمة فئة "${weakestCategory.name}" في المبيعات`
        : `Underperforming Category: "${weakestCategory.name}"`,
      detail: isAr
        ? `لم تتجاوز مبيعات هذه الفئة ${formatCurrency(weakestCategory.revenue, isAr)} (${weakestCategory.sharePercent}% فقط من الإجمالي)، مما يشير إلى ضعف التسويق أو تسعير غير تنافسي.`
        : `Contributes only ${weakestCategory.sharePercent}% (${formatCurrency(weakestCategory.revenue, isAr)}) of total sales.`,
      metric: `${weakestCategory.sharePercent}%`,
    });
  }

  if (weakestRegion) {
    weaknesses.push({
      id: 'weak-region',
      title: isAr
        ? `انخفاض الحصة السوقية في فرع/منطقة "${weakestRegion.name}"`
        : `Low Market Penetration in "${weakestRegion.name}"`,
      detail: isAr
        ? `سجلت المنطقة أدنى مبيعات بقيمة ${formatCurrency(weakestRegion.revenue, isAr)} (${weakestRegion.sharePercent}% من الإجمالي) بفارق كبير عن المنطقة الأولى.`
        : `Recorded lowest regional sales at ${formatCurrency(weakestRegion.revenue, isAr)} (${weakestRegion.sharePercent}% share).`,
      metric: `${weakestRegion.sharePercent}%`,
    });
  }

  if (delayedOrCancelledCount > 0) {
    const delayRate = Math.round((delayedOrCancelledCount / rows.length) * 1000) / 10;
    weaknesses.push({
      id: 'weak-status',
      title: isAr
        ? `تأخر أو تعليق ${delayedOrCancelledCount} عملية بيعية (${delayRate}%)`
        : `${delayedOrCancelledCount} Delayed or Pending Deals (${delayRate}%)`,
      detail: isAr
        ? `وجود عمليات غير مكتملة يعطل التدفق النقدي ويؤخر تحصيل الإيرادات في الوقت المحدد.`
        : `Unfinished or delayed transactions slow down cash collection and revenue realization.`,
      metric: `${delayRate}%`,
    });
  }

  if (overallMarginPercent < 25 || lowMarginTransactions > 0) {
    weaknesses.push({
      id: 'weak-margin',
      title: isAr
        ? `تآكل هامش الربح في بعض الصفقات (${lowMarginTransactions} عملية منخفضة الربحية)`
        : `Margin Compression in ${lowMarginTransactions} Transactions`,
      detail: isAr
        ? `ارتفاع التكاليف المباشرة أو منح خصومات مفرطة أدى لانخفاض هامش الربح في بعض المعاملات عن المستوى المستهدف.`
        : `High direct costs or excessive discounting reduced profitability across ${lowMarginTransactions} records.`,
      metric: `${lowMarginTransactions} ${isAr ? 'صفقة' : 'deals'}`,
    });
  }

  if (topCategory && topCategory.sharePercent > 50) {
    weaknesses.push({
      id: 'weak-concentration',
      title: isAr
        ? `مخاطر تركز الإيرادات في فئة واحدة (${topCategory.sharePercent}%)`
        : `High Revenue Concentration Risk (${topCategory.sharePercent}%)`,
      detail: isAr
        ? `الاعتماد المفرط على "${topCategory.name}" يجعل المبيعات عرضة لأي تقلبات موسمية في هذا القطاع.`
        : `Over-reliance on "${topCategory.name}" exposes total revenue to seasonal or sector fluctuations.`,
      metric: `${topCategory.sharePercent}%`,
    });
  }

  // --- 3. BUILD ACTIONABLE RECOMMENDATIONS (مقترحات تحسين وزيادة المبيعات) ---
  if (topCategory && weakestCategory) {
    recommendations.push({
      id: 'rec-bundling',
      title: isAr
        ? `تطبيق استراتيجية البيع المتقاطع (Cross-Selling & Bundling)`
        : `Implement Cross-Selling & Product Bundling`,
      actionPlan: isAr
        ? `اربط عروض الفئة الأقل مبيعاً "${weakestCategory.name}" مع الفئة الرائدة "${topCategory.name}" في باقات موحدة بخصم تحفيزي لرفع قيمة الفاتورة المتوسطة.`
        : `Bundle underperforming "${weakestCategory.name}" with top-selling "${topCategory.name}" to lift average order value.`,
      expectedImpact: isAr ? '+15% إلى +22% في متوسط قيمة الصفقة' : '+15% to +22% in Average Order Value',
      priority: 'high',
    });
  }

  if (topRegion && weakestRegion) {
    recommendations.push({
      id: 'rec-regional',
      title: isAr
        ? `تنشيط المبيعات الجغرافية في "${weakestRegion.name}" ونقل تجربة "${topRegion.name}"`
        : `Regional Growth Campaign in "${weakestRegion.name}"`,
      actionPlan: isAr
        ? `إطلاق حملة ترويجية موجهة وتكثيف الزيارات البيعية في "${weakestRegion.name}" مع تطبيق نفس المزيج البيعي الناجح في "${topRegion.name}".`
        : `Launch targeted sales campaigns in "${weakestRegion.name}" replicating the winning playbook from "${topRegion.name}".`,
      expectedImpact: isAr ? '+18% نمو متوقع في مبيعات الفروع الأقل' : '+18% Regional Revenue Lift',
      priority: 'high',
    });
  }

  if (delayedOrCancelledCount > 0) {
    recommendations.push({
      id: 'rec-pipeline',
      title: isAr
        ? `تسريع إغلاق وتحصيل الـ ${delayedOrCancelledCount} صفقة المعلقة والمتأخرة`
        : `Fast-Track ${delayedOrCancelledCount} Pending & Delayed Deals`,
      actionPlan: isAr
        ? `تخصيص فريق متابعة فوري لحل المعوقات التشغيلية أو المالية للصفقات المتأخرة وتحويلها إلى مبيعات مكتملة ومحصّلة.`
        : `Assign immediate follow-up owners to resolve bottlenecks on pending transactions and convert them to recognized revenue.`,
      expectedImpact: isAr ? 'تحرير سيولة نقدية فورية ورفع نسبة الإنجاز' : 'Immediate Cash Flow Recovery',
      priority: 'high',
    });
  }

  recommendations.push({
    id: 'rec-margin-opt',
    title: isAr
      ? `تحسين هيكل التسعير وتقليل التكاليف المباشرة لرفع هامش الربح`
      : `Pricing Optimization & Cost Control`,
    actionPlan: isAr
      ? `مراجعة سياسة الخصومات على الصفقات ذات الهامش المنخفض، والتفاوض مع الموردين لخفض التكلفة بنسبة 5-8% مع التركيز على بيع الحلول الأعلى ربحية.`
      : `Tighten discount thresholds on low-margin deals and renegotiate supplier costs by 5-8%.`,
    expectedImpact: isAr ? '+4% إلى +7% زيادة في صافي الربح' : '+4% to +7% Net Margin Expansion',
    priority: 'medium',
  });

  if (topClient) {
    recommendations.push({
      id: 'rec-vip',
      title: isAr
        ? `برنامج ولاء وتوسيع عقود كبار العملاء (VIP Key Accounts)`
        : `VIP Account Expansion & Retention Program`,
      actionPlan: isAr
        ? `تقديم عقود سنوية طويلة الأجل ومزايا حصرية لأفضل العملاء (مثل "${topClient.name}") لضمان تكرار الشراء ورفع الحصة من ميزانيتهم.`
        : `Offer annual volume agreements and priority support to top accounts like "${topClient.name}" to lock in recurring revenue.`,
      expectedImpact: isAr ? '+25% زيادة في معدل الاحتفاظ وتكرار الشراء' : '+25% Customer Lifetime Value',
      priority: 'medium',
    });
  }

  return {
    strengths,
    weaknesses,
    recommendations,
    summaryMetrics: {
      totalRevenue: Math.round(totalRevenue),
      totalProfit: Math.round(totalProfit),
      totalCost: Math.round(totalCost),
      overallMarginPercent,
      avgOrderValue,
      topCategory: topCategory
        ? { name: topCategory.name, revenue: topCategory.revenue, sharePercent: topCategory.sharePercent }
        : null,
      weakestCategory: weakestCategory
        ? { name: weakestCategory.name, revenue: weakestCategory.revenue, sharePercent: weakestCategory.sharePercent }
        : null,
      topRegion: topRegion
        ? { name: topRegion.name, revenue: topRegion.revenue, sharePercent: topRegion.sharePercent }
        : null,
      weakestRegion: weakestRegion
        ? { name: weakestRegion.name, revenue: weakestRegion.revenue, sharePercent: weakestRegion.sharePercent }
        : null,
      topClient: topClient
        ? { name: topClient.name, revenue: topClient.revenue, sharePercent: topClient.sharePercent }
        : null,
    },
  };
};


