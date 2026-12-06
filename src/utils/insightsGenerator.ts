import {
  BranchAnalyticsSnapshot,
  BusinessInsight,
  SalesColumnMapping,
  SheetData,
} from '../types';
import {
  aggregateData,
  computeSalesExecutiveSummary,
  formatCurrency,
} from './analyticsEngine';

export const generateBusinessInsights = (
  sheet: SheetData,
  lang: 'ar' | 'en',
  mapping?: SalesColumnMapping,
  liveSnapshot?: BranchAnalyticsSnapshot | null
): BusinessInsight[] => {
  const isAr = lang === 'ar';
  const { rows, columns } = sheet;
  if (!rows || rows.length === 0) return [];

  const insights: BusinessInsight[] = [];
  const exec = computeSalesExecutiveSummary(sheet, mapping, liveSnapshot);

  const numericCols = columns.filter((c) => c.type === 'number');
  const multiStringCols = columns.filter(
    (c) => c.type === 'string' && c.uniqueCount > 1 && c.uniqueCount <= 30
  );
  const statusCol = columns.find(
    (c) =>
      c.uniqueCount > 1 &&
      (c.type === 'status' ||
        c.name.toLowerCase().includes('status') ||
        c.name.toLowerCase().includes('حالة'))
  );

  // 1. Top & Lowest Revenue Category / Segment
  const catColName =
    (mapping?.categoryCol && columns.some((c) => c.name === mapping.categoryCol)
      ? mapping.categoryCol
      : '') ||
    multiStringCols[0]?.name ||
    '';
  const valColName =
    (mapping?.revenueCol && columns.some((c) => c.name === mapping.revenueCol)
      ? mapping.revenueCol
      : '') ||
    numericCols.find((c) => /revenue|sales|مبيعات|إيراد|مبلغ/i.test(c.name))?.name ||
    numericCols[0]?.name ||
    '';

  if (catColName && valColName) {
    const agg = aggregateData(rows, catColName, valColName, 'sum');

    if (agg.labels.length > 0) {
      let maxIdx = 0;
      let minIdx = 0;
      agg.values.forEach((v, i) => {
        if (v > agg.values[maxIdx]) maxIdx = i;
        if (v < agg.values[minIdx]) minIdx = i;
      });

      const topCategory = agg.labels[maxIdx];
      const topVal = agg.values[maxIdx];
      const totalVal = agg.values.reduce((a, b) => a + b, 0);
      const topShare = totalVal > 0 ? Math.round((topVal / totalVal) * 1000) / 10 : 0;

      insights.push({
        id: 'top-performer',
        type: 'positive',
        titleAr: `أعلى فئة مساهمة في المبيعات: ${topCategory}`,
        titleEn: `Top Revenue Category: ${topCategory}`,
        descriptionAr: `تستحوذ فئة "${topCategory}" على ما نسبته ${topShare}% من إجمالي ${valColName} بقيمة قدرها ${formatCurrency(topVal, isAr)}.`,
        descriptionEn: `Category "${topCategory}" generates ${topShare}% of total ${valColName} (${formatCurrency(topVal, isAr)}).`,
        metric: `${topShare}%`,
        impact: 'high',
      });

      if (agg.labels.length > 2 && minIdx !== maxIdx) {
        const lowCategory = agg.labels[minIdx];
        const lowVal = agg.values[minIdx];
        const lowShare = totalVal > 0 ? ((lowVal / totalVal) * 100).toFixed(1) : '0';
        insights.push({
          id: 'opportunity',
          type: 'opportunity',
          titleAr: `فئة بحاجة لتنشيط المبيعات: ${lowCategory}`,
          titleEn: `Growth Opportunity: ${lowCategory}`,
          descriptionAr: `سجلت فئة "${lowCategory}" أقل مساهمة بنسبة ${lowShare}% (${formatCurrency(lowVal, isAr)}). يُوصى بربطها بعروض مع الفئات الأعلى طلباً.`,
          descriptionEn: `Category "${lowCategory}" recorded the lowest share at ${lowShare}% (${formatCurrency(lowVal, isAr)}).`,
          metric: formatCurrency(lowVal, isAr),
          impact: 'medium',
        });
      }
    }
  }

  // 2. Top Cashier Insight (if cashier data available)
  if (exec.cashierList.length > 0) {
    const topCashier = exec.cashierList[0];
    insights.push({
      id: 'top-cashier',
      type: 'positive',
      titleAr: `أعلى كاشير مبيعاً: ${topCashier.cashier}`,
      titleEn: `Top Cashier: ${topCashier.cashier}`,
      descriptionAr: `حقق ${topCashier.cashier} مبيعات بقيمة ${formatCurrency(topCashier.revenue, isAr)} بنسبة ${topCashier.sharePercent}% من مبيعات الفرع (${topCashier.orders.toLocaleString()} فاتورة بمتوسط ${formatCurrency(topCashier.avgOrderValue, isAr)}).`,
      descriptionEn: `${topCashier.cashier} achieved ${formatCurrency(topCashier.revenue, isAr)} (${topCashier.sharePercent}% share across ${topCashier.orders.toLocaleString()} orders).`,
      metric: `${topCashier.sharePercent}%`,
      impact: 'high',
    });
  }

  // 3. Peak vs Lowest Daily Sales Insight
  if (exec.highestDay && exec.lowestDay && exec.dailySeries.length >= 3) {
    const ratio =
      exec.lowestDay.revenue > 0
        ? (exec.highestDay.revenue / exec.lowestDay.revenue).toFixed(1)
        : '—';
    insights.push({
      id: 'daily-range',
      type: 'info',
      titleAr: `نطاق المبيعات اليومية: أعلى يوم (${exec.highestDay.date}) vs أدنى يوم (${exec.lowestDay.date})`,
      titleEn: `Daily Sales Range: Peak (${exec.highestDay.date}) vs Low (${exec.lowestDay.date})`,
      descriptionAr: `بلغت أعلى مبيعات يومية ${formatCurrency(exec.highestDay.revenue, isAr)} وأدنى يوم بيع نشط ${formatCurrency(exec.lowestDay.revenue, isAr)} (فارق ${ratio}x)، بمتوسط يومي ${formatCurrency(exec.dailyAvgRevenue, isAr)}.`,
      descriptionEn: `Peak day reached ${formatCurrency(exec.highestDay.revenue, isAr)} vs lowest active day ${formatCurrency(exec.lowestDay.revenue, isAr)} (${ratio}x), with a daily average of ${formatCurrency(exec.dailyAvgRevenue, isAr)}.`,
      metric: formatCurrency(exec.dailyAvgRevenue, isAr),
      impact: 'medium',
    });
  }

  // 4. Cash vs Non-Cash Payment Mix Insight
  if (exec.paymentMethods.length > 0) {
    insights.push({
      id: 'payment-mix',
      type: 'info',
      titleAr: `توزيع طرق الدفع: الكاش ${exec.cashSharePercent.toFixed(1)}% مقابل الشبكة/الأخرى ${(100 - exec.cashSharePercent).toFixed(1)}%`,
      titleEn: `Payment Mix: Cash ${exec.cashSharePercent.toFixed(1)}% vs Non-Cash ${(100 - exec.cashSharePercent).toFixed(1)}%`,
      descriptionAr: `إجمالي الكاش المحصّل ${formatCurrency(exec.cashTotal, isAr)} وإجمالي الشبكة والتحويلات والتأمين ${formatCurrency(exec.nonCashTotal, isAr)}.`,
      descriptionEn: `Cash collections totaled ${formatCurrency(exec.cashTotal, isAr)} vs non-cash methods ${formatCurrency(exec.nonCashTotal, isAr)}.`,
      metric: `${exec.cashSharePercent.toFixed(1)}%`,
      impact: 'medium',
    });
  }

  // 5. Status Alerts only when multi-value status column exists
  if (statusCol) {
    const delayedRows = rows.filter((r) => {
      const val = String(r[statusCol.name] || '').toLowerCase();
      return (
        val.includes('متأخر') ||
        val.includes('delay') ||
        val.includes('late') ||
        val.includes('معلق') ||
        val.includes('pending')
      );
    });
    const delayedRate = Math.round((delayedRows.length / rows.length) * 100);
    if (delayedRows.length > 0) {
      insights.push({
        id: 'status-warning',
        type: delayedRate > 20 ? 'warning' : 'info',
        titleAr: `تنبيه تشغيلي: ${delayedRows.length} سجلات تحتاج متابعة`,
        titleEn: `Operational Alert: ${delayedRows.length} Items Require Follow-up`,
        descriptionAr: `تم رصد نسبة ${delayedRate}% من العمليات في حالة (معلق / متأخر). يوصى بمراجعتها.`,
        descriptionEn: `${delayedRate}% of operations are in pending or delayed status.`,
        metric: `${delayedRate}%`,
        impact: delayedRate > 20 ? 'high' : 'medium',
      });
    }
  }

  return insights;
};
