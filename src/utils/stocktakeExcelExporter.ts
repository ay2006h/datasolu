import * as XLSX from 'xlsx';
import {
  StocktakeComputedItem,
  StocktakeSession,
  StocktakeSummary,
} from '../types';

function setAutoColWidths(ws: XLSX.WorkSheet, rows: Record<string, any>[], fallbackWidths?: number[]): void {
  if (!rows.length) {
    if (fallbackWidths) {
      ws['!cols'] = fallbackWidths.map((wch) => ({ wch }));
    }
    return;
  }
  const keys = Object.keys(rows[0]);
  ws['!cols'] = keys.map((key, idx) => {
    let maxLen = Math.max(key.length, fallbackWidths?.[idx] || 10);
    for (let i = 0; i < Math.min(rows.length, 400); i++) {
      const val = String(rows[i][key] ?? '');
      if (val.length > maxLen) maxLen = val.length;
    }
    return { wch: Math.min(48, maxLen + 4) };
  });
}

function statusLabel(item: StocktakeComputedItem, isAr: boolean): string {
  if (item.isUnknown && item.hasBeenCounted) return isAr ? 'غير معرّف (زيادة)' : 'Unknown (Surplus)';
  switch (item.status) {
    case 'exact':
      return isAr ? 'مطابق' : 'Exact';
    case 'surplus':
      return isAr ? 'زيادة' : 'Surplus';
    case 'shortage':
      return isAr ? 'نقص' : 'Shortage';
    case 'uncounted':
      return isAr ? 'غير معدود' : 'Uncounted';
    case 'zero_ignored':
      return isAr ? 'رصيد 0 مستبعد' : 'Zero Excluded';
  }
}

export function exportStocktakeToExcel(
  session: StocktakeSession,
  items: StocktakeComputedItem[],
  summary: StocktakeSummary,
  isAr = true
): void {
  const wb = XLSX.utils.book_new();
  const dateStr = new Date().toLocaleString(isAr ? 'ar-EG' : 'en-US');

  // 1. Summary sheet (ملخص_الجرد)
  const summaryRows = [
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'اسم الجلسة' : 'Session Title',
      [isAr ? 'القيمة' : 'Value']: session.title,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: `${isAr ? 'الفرع' : 'Branch'}: ${session.branchName}`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'تاريخ التصدير' : 'Exported At',
      [isAr ? 'القيمة' : 'Value']: dateStr,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: `${isAr ? 'العملة' : 'Currency'}: ${session.currencyCode}`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'إجمالي الأصناف المطلوب جردها' : 'Required Items',
      [isAr ? 'القيمة' : 'Value']: summary.totalRequiredCount,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: isAr
        ? `تم استبعاد ${summary.zeroIgnoredCount} صنف رصيده 0 في جوليب`
        : `${summary.zeroIgnoredCount} zero-balance items excluded`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'الأصناف المعدودة' : 'Counted Items',
      [isAr ? 'القيمة' : 'Value']: summary.countedCount,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: `${summary.completionPercent}% ${isAr ? 'إنجاز' : 'Complete'}`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'الأصناف المثبّتة' : 'Locked Items',
      [isAr ? 'القيمة' : 'Value']: summary.lockedCount,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: '',
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'الأصناف غير المعدودة (رصيد ≠ 0)' : 'Uncounted Items (Non-zero)',
      [isAr ? 'القيمة' : 'Value']: summary.uncountedCount,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: isAr
        ? `تشمل ${summary.negativeStockCount} صنف رصيد سالب`
        : `Includes ${summary.negativeStockCount} negative balance`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'أصناف مطابقة' : 'Exact Match',
      [isAr ? 'القيمة' : 'Value']: summary.exactCount,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: '',
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'أصناف الزيادة (العدد / الوحدات)' : 'Surplus Items / Units',
      [isAr ? 'القيمة' : 'Value']: summary.surplusCount,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: `+${summary.surplusUnits} ${isAr ? 'وحدة' : 'units'}`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'أصناف النقص (العدد / الوحدات)' : 'Shortage Items / Units',
      [isAr ? 'القيمة' : 'Value']: summary.shortageCount,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: `-${summary.shortageUnits} ${isAr ? 'وحدة' : 'units'}`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'إجمالي قيمة الزيادة (بسعر الشراء)' : 'Surplus Value (Cost)',
      [isAr ? 'القيمة' : 'Value']: summary.surplusCostValue,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: session.currencyCode,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'إجمالي قيمة الزيادة (بسعر البيع)' : 'Surplus Value (Sale)',
      [isAr ? 'القيمة' : 'Value']: summary.surplusSaleValue,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: session.currencyCode,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'إجمالي قيمة النقص (بسعر الشراء)' : 'Shortage Value (Cost)',
      [isAr ? 'القيمة' : 'Value']: summary.shortageCostValue,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: session.currencyCode,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'إجمالي قيمة النقص (بسعر البيع)' : 'Shortage Value (Sale)',
      [isAr ? 'القيمة' : 'Value']: summary.shortageSaleValue,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: session.currencyCode,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'صافي الفرق (بسعر الشراء)' : 'Net Variance (Cost)',
      [isAr ? 'القيمة' : 'Value']: summary.netDiffCostValue,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: session.currencyCode,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'صافي الفرق (بسعر البيع)' : 'Net Variance (Sale)',
      [isAr ? 'القيمة' : 'Value']: summary.netDiffSaleValue,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: session.currencyCode,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'إجمالي الرصيد الدفتري (شراء / بيع)' : 'System Book Value (Cost / Sale)',
      [isAr ? 'القيمة' : 'Value']: summary.totalSystemCost,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: `${isAr ? 'بيع:' : 'Sale:'} ${summary.totalSystemSale}`,
    },
    {
      [isAr ? 'البند' : 'Metric']: isAr ? 'إجمالي القيمة المعدودة (شراء / بيع)' : 'Counted Value (Cost / Sale)',
      [isAr ? 'القيمة' : 'Value']: summary.totalCountedCost,
      [isAr ? 'تفصيل / ملاحظة' : 'Notes']: `${isAr ? 'بيع:' : 'Sale:'} ${summary.totalCountedSale}`,
    },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  setAutoColWidths(wsSummary, summaryRows, [34, 22, 38]);
  XLSX.utils.book_append_sheet(wb, wsSummary, isAr ? 'ملخص_الجرد' : 'Summary');

  const mapItemRow = (it: StocktakeComputedItem) => ({
    [isAr ? 'رقم الصنف' : 'Code']: it.code || '',
    [isAr ? 'اسم الصنف' : 'Item Name']: it.name,
    [isAr ? 'الباركود' : 'Barcode']: it.barcode || '',
    'GTIN': it.gtin || '',
    [isAr ? 'الفئة' : 'Category']: it.category,
    [isAr ? 'رصيد جوليب' : 'Juleb Stock']: it.systemStock,
    [isAr ? 'الكمية المعدودة' : 'Counted Qty']: it.hasBeenCounted ? it.countedQty : 0,
    [isAr ? 'الفرق (وحدة)' : 'Variance Qty']: it.hasBeenCounted ? it.diffQty : 0,
    [isAr ? 'الحالة' : 'Status']: statusLabel(it, isAr),
    [isAr ? 'مثبّت' : 'Locked']: it.locked ? (isAr ? 'نعم' : 'Yes') : (isAr ? 'لا' : 'No'),
    [isAr ? 'سعر الشراء' : 'Cost Price']: it.costPrice,
    [isAr ? 'سعر البيع' : 'Sale Price']: it.salePrice,
    [isAr ? 'قيمة الفرق بالشراء' : 'Diff Value (Cost)']: it.diffCostValue,
    [isAr ? 'قيمة الفرق بالبيع' : 'Diff Value (Sale)']: it.diffSaleValue,
    [isAr ? 'الأرفف / الأقسام' : 'Shelves Breakdown']: it.sectionSummaryText || '',
    [isAr ? 'آخر جهاز عدّ' : 'Last Device']: it.lastDevice || '',
  });

  // 2. Active & Counted Full Report (تقرير_الجرد_الكامل)
  const activeItems = items.filter((it) => it.status !== 'zero_ignored');
  const fullRows = activeItems.map(mapItemRow);
  const wsFull = XLSX.utils.json_to_sheet(fullRows.length ? fullRows : [{ [isAr ? 'ملاحظة' : 'Note']: isAr ? 'لا توجد أصناف' : 'No items' }]);
  setAutoColWidths(wsFull, fullRows);
  XLSX.utils.book_append_sheet(wb, wsFull, isAr ? 'تقرير_الجرد_الكامل' : 'Full_Report');

  // 3. Variances only (النواقص_والزيادات)
  const varianceItems = activeItems
    .filter((it) => it.status === 'shortage' || it.status === 'surplus')
    .sort((a, b) => Math.abs(b.diffCostValue) - Math.abs(a.diffCostValue));
  const varianceRows = varianceItems.map(mapItemRow);
  const wsVar = XLSX.utils.json_to_sheet(varianceRows.length ? varianceRows : [{ [isAr ? 'ملاحظة' : 'Note']: isAr ? 'لا توجد فروقات مسجلة' : 'No variances' }]);
  setAutoColWidths(wsVar, varianceRows);
  XLSX.utils.book_append_sheet(wb, wsVar, isAr ? 'النواقص_والزيادات' : 'Variances');

  // 4. Uncounted non-zero items (الأصناف_غير_المعدودة)
  const uncountedItems = activeItems.filter((it) => it.status === 'uncounted');
  const uncountedRows = uncountedItems.map((it) => ({
    [isAr ? 'رقم الصنف' : 'Code']: it.code || '',
    [isAr ? 'اسم الصنف' : 'Item Name']: it.name,
    [isAr ? 'الباركود' : 'Barcode']: it.barcode || '',
    'GTIN': it.gtin || '',
    [isAr ? 'الفئة' : 'Category']: it.category,
    [isAr ? 'رصيد جوليب' : 'Juleb Stock']: it.systemStock,
    [isAr ? 'سعر الشراء' : 'Cost Price']: it.costPrice,
    [isAr ? 'سعر البيع' : 'Sale Price']: it.salePrice,
    [isAr ? 'القيمة بالشراء' : 'Cost Value']: it.systemCostValue,
    [isAr ? 'القيمة بالبيع' : 'Sale Value']: it.systemSaleValue,
  }));
  const wsUncounted = XLSX.utils.json_to_sheet(
    uncountedRows.length ? uncountedRows : [{ [isAr ? 'ملاحظة' : 'Note']: isAr ? 'تم جرد جميع الأصناف المطلوبة' : 'All required items counted' }]
  );
  setAutoColWidths(wsUncounted, uncountedRows);
  XLSX.utils.book_append_sheet(wb, wsUncounted, isAr ? 'الأصناف_غير_المعدودة' : 'Uncounted_Items');

  // 5. Sections / Shelves Breakdown (تفصيل_الأقسام_والأرفف)
  const sectionRows: Record<string, any>[] = [];
  for (const sec of session.sections) {
    for (const it of activeItems) {
      const q = Number(it.sectionCounts[sec.id]) || 0;
      if (q <= 0) continue;
      sectionRows.push({
        [isAr ? 'القسم / الرف' : 'Section / Shelf']: sec.name,
        [isAr ? 'رقم الصنف' : 'Code']: it.code || '',
        [isAr ? 'اسم الصنف' : 'Item Name']: it.name,
        [isAr ? 'الباركود / GTIN' : 'Barcode / GTIN']: it.gtin || it.barcode || '',
        [isAr ? 'الكمية بالرف' : 'Qty in Shelf']: q,
        [isAr ? 'إجمالي المعدود للصنف' : 'Total Item Counted']: it.countedQty,
        [isAr ? 'رصيد جوليب' : 'Juleb Stock']: it.systemStock,
        [isAr ? 'القيمة بالشراء' : 'Cost Value']: Math.round(q * it.costPrice * 100) / 100,
        [isAr ? 'القيمة بالبيع' : 'Sale Value']: Math.round(q * it.salePrice * 100) / 100,
        [isAr ? 'مثبّت' : 'Locked']: it.locked ? (isAr ? 'نعم' : 'Yes') : (isAr ? 'لا' : 'No'),
      });
    }
  }
  const wsSections = XLSX.utils.json_to_sheet(
    sectionRows.length ? sectionRows : [{ [isAr ? 'ملاحظة' : 'Note']: isAr ? 'لا توجد أصناف معدودة بالأرفف بعد' : 'No shelf counts yet' }]
  );
  setAutoColWidths(wsSections, sectionRows);
  XLSX.utils.book_append_sheet(wb, wsSections, isAr ? 'تفصيل_الأقسام_والأرفف' : 'Sections_Breakdown');

  // 6. Scan Logs (سجل_المسح)
  const logRows = session.scanLogs.map((ev) => ({
    [isAr ? 'الوقت' : 'Timestamp']: new Date(ev.timestamp).toLocaleString(isAr ? 'ar-EG' : 'en-US'),
    [isAr ? 'القسم / الرف' : 'Section']: ev.sectionName,
    [isAr ? 'الصنف' : 'Item']: ev.productName,
    [isAr ? 'الباركود المقروء' : 'Scanned Code']: ev.parsedCode || ev.rawCode,
    [isAr ? 'الكمية المضافة' : 'Qty Delta']: ev.qtyDelta,
    [isAr ? 'الجهاز' : 'Device']: ev.deviceName,
    [isAr ? 'المصدر' : 'Source']: ev.source,
    [isAr ? 'الحالة' : 'Status']:
      ev.status === 'locked_blocked'
        ? isAr ? 'مرفوض (مثبّت)' : 'Blocked (Locked)'
        : ev.status === 'unknown_added'
        ? isAr ? 'غير معرّف' : 'Unknown Added'
        : isAr ? 'مقبول' : 'Counted',
  }));
  const wsLogs = XLSX.utils.json_to_sheet(
    logRows.length ? logRows : [{ [isAr ? 'ملاحظة' : 'Note']: isAr ? 'لا يوجد سجل مسح بعد' : 'No scan logs yet' }]
  );
  setAutoColWidths(wsLogs, logRows);
  XLSX.utils.book_append_sheet(wb, wsLogs, isAr ? 'سجل_المسح' : 'Scan_Logs');

  const safeBranch = session.branchName.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_');
  const fileDate = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `PharPlus_Stocktake_${safeBranch}_${fileDate}.xlsx`);
}
