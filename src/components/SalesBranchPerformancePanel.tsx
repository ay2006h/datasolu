import React, { useMemo } from 'react';
import {
  UserCheck,
  CreditCard,
  TrendingUp,
  TrendingDown,
  Activity,
  ShoppingBag,
  RefreshCw,
  Award,
  AlertCircle,
  Banknote,
} from 'lucide-react';
import { Bar } from 'react-chartjs-2';
import {
  BranchAnalyticsSnapshot,
  SalesColumnMapping,
  SheetData,
} from '../types';
import { useI18n } from '../locales/i18nContext';
import {
  computeSalesExecutiveSummary,
  formatCurrency,
  formatNumber,
} from '../utils/analyticsEngine';

interface SalesBranchPerformancePanelProps {
  sheet: SheetData;
  mapping: SalesColumnMapping;
  liveSnapshot?: BranchAnalyticsSnapshot | null;
  onTriggerSync?: () => void;
  syncingLive?: boolean;
  compact?: boolean;
  onOpenCashierSheet?: () => void;
  hasCashierSheet?: boolean;
}

export const SalesBranchPerformancePanel: React.FC<SalesBranchPerformancePanelProps> = ({
  sheet,
  mapping,
  liveSnapshot,
  onTriggerSync,
  syncingLive = false,
  compact = false,
  onOpenCashierSheet,
  hasCashierSheet = false,
}) => {
  const { language, theme } = useI18n();
  const isAr = language === 'ar';
  const isDark = theme === 'dark';

  const summary = useMemo(
    () => computeSalesExecutiveSummary(sheet, mapping, liveSnapshot),
    [sheet, mapping, liveSnapshot]
  );

  const visibleCashiers = compact ? summary.cashierList.slice(0, 8) : summary.cashierList;

  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
  const palette = [
    '#0ea5e9',
    '#10b981',
    '#6366f1',
    '#f59e0b',
    '#ec4899',
    '#8b5cf6',
    '#14b8a6',
    '#f97316',
  ];

  const cashierChartData = useMemo(() => {
    const slice = visibleCashiers.slice(0, 10);
    return {
      labels: slice.map((c) => `${c.cashier} (${c.sharePercent}%)`),
      datasets: [
        {
          label: isAr ? 'إجمالي المبيعات' : 'Total Sales',
          data: slice.map((c) => c.revenue),
          backgroundColor: slice.map((_, idx) => palette[idx % palette.length]),
          borderRadius: 8,
          borderWidth: 0,
        },
      ],
    };
  }, [visibleCashiers, isAr]);

  const nonCashPct = Math.max(0, Math.round((100 - summary.cashSharePercent) * 10) / 10);

  return (
    <div className="space-y-6">
      {/* 1. Daily Min / Max / Avg / Basket Strip */}
      <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-700/70 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300 flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {isAr
                  ? 'مؤشرات المبيعات اليومية وحدود البيع القصوى والدنيا'
                  : 'Daily Sales Range, Averages & Basket Metrics'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {summary.source === 'juleb_orders'
                  ? isAr
                    ? `محسوبة مباشرة من فواتير نقطة بيع جوليب (${formatNumber(summary.totalOrders, 0)} فاتورة على ${summary.activeSalesDays} يوم بيع)`
                    : `Computed from live Juleb POS orders (${formatNumber(summary.totalOrders, 0)} orders across ${summary.activeSalesDays} active days)`
                  : isAr
                  ? `محسوبة من بيانات الملف (${summary.activeSalesDays} يوم بيع فعلي)`
                  : `Computed from loaded sheet (${summary.activeSalesDays} active days)`}
              </p>
            </div>
          </div>

          {onTriggerSync && (
            <button
              type="button"
              onClick={onTriggerSync}
              disabled={syncingLive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/70 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 text-xs font-extrabold transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin' : ''}`} />
              <span>{syncingLive ? (isAr ? 'جاري التحديث...' : 'Syncing...') : isAr ? 'تحديث من جوليب' : 'Refresh Juleb'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Peak Day */}
          <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <span className="flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                {isAr ? 'أعلى يوم مبيعات' : 'Highest Sales Day'}
              </span>
              <span className="font-mono">{summary.highestDay?.date || '—'}</span>
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {summary.highestDay ? formatCurrency(summary.highestDay.revenue, isAr) : '—'}
            </div>
            {summary.highestDay && summary.highestDay.orders > 0 && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatNumber(summary.highestDay.orders, 0)} {isAr ? 'فاتورة في ذلك اليوم' : 'orders that day'}
              </div>
            )}
          </div>

          {/* Lowest Active Day */}
          <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-300">
              <span className="flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5" />
                {isAr ? 'أدنى يوم بيع نشط' : 'Lowest Active Day'}
              </span>
              <span className="font-mono">{summary.lowestDay?.date || '—'}</span>
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {summary.lowestDay ? formatCurrency(summary.lowestDay.revenue, isAr) : '—'}
            </div>
            {summary.lowestDay && summary.lowestDay.orders > 0 && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatNumber(summary.lowestDay.orders, 0)} {isAr ? 'فاتورة في ذلك اليوم' : 'orders that day'}
              </div>
            )}
          </div>

          {/* Daily Average */}
          <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-800/60 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-blue-700 dark:text-blue-300">
              <span className="flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                {isAr ? 'المتوسط اليومي للمبيعات' : 'Daily Sales Average'}
              </span>
              <span>
                {summary.activeSalesDays} {isAr ? 'يوم' : 'days'}
              </span>
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {formatCurrency(summary.dailyAvgRevenue, isAr)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr
                ? `متوسط الفواتير اليومي: ${summary.activeSalesDays > 0 ? Math.round(summary.totalOrders / summary.activeSalesDays) : 0} فاتورة`
                : `Avg orders/day: ${summary.activeSalesDays > 0 ? Math.round(summary.totalOrders / summary.activeSalesDays) : 0}`}
            </div>
          </div>

          {/* Avg Basket & Order Range */}
          <div className="p-4 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-800/60 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
              <span className="flex items-center gap-1">
                <ShoppingBag className="w-3.5 h-3.5" />
                {isAr ? 'متوسط الفاتورة (السلة)' : 'Average Order Value'}
              </span>
              <span>{formatNumber(summary.totalOrders, 0)}</span>
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white">
              {formatCurrency(summary.avgOrderValue, isAr)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {summary.maxOrderValue !== null && summary.minOrderValue !== null
                ? isAr
                  ? `أعلى فاتورة: ${formatCurrency(summary.maxOrderValue, isAr)} | أدنى: ${formatCurrency(summary.minOrderValue, isAr)}`
                  : `Max: ${formatCurrency(summary.maxOrderValue, isAr)} | Min: ${formatCurrency(summary.minOrderValue, isAr)}`
                : isAr
                ? `نسبة صافي الربح: ${summary.profitMarginPercent.toFixed(1)}%`
                : `Net Margin: ${summary.profitMarginPercent.toFixed(1)}%`}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cashier Sales Performance + Payment Methods */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Cashiers Leaderboard & Chart (2 columns wide on desktop) */}
        <div className="xl:col-span-2 bg-white dark:bg-slate-800/90 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-700/70 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 flex items-center justify-center">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  {isAr
                    ? 'مبيعات الكاشير والصيادلة ونسب المساهمة'
                    : 'Cashier / Pharmacist Sales & Share %'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isAr
                    ? 'المبيعات الفعلية، نسبة كل كاشير من الإجمالي، متوسط الفاتورة، وأعلى/أدنى يوم بيع'
                    : 'Revenue, share %, average basket, active days, and daily peak/trough per cashier'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {hasCashierSheet && onOpenCashierSheet && (
                <button
                  type="button"
                  onClick={onOpenCashierSheet}
                  className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-[11px] font-bold"
                >
                  {isAr ? 'فتح جدول الكاشير اليومي' : 'Open Cashier Daily Sheet'}
                </button>
              )}
              <span className="px-2.5 py-1 rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 text-xs font-extrabold">
                {summary.cashierList.length} {isAr ? 'كاشير' : 'cashiers'}
              </span>
            </div>
          </div>

          {summary.cashierList.length === 0 ? (
            <div className="p-6 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    {isAr
                      ? 'بيانات الكاشير غير متوفرة في اللقطة الحالية'
                      : 'Cashier breakdown is not in the current snapshot'}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isAr
                      ? 'حدّث إضافة جوليب إلى v2.4.2 ثم اضغط «تحديث من جوليب» لسحب مبيعات كل كاشير وطرق الدفع مباشرة، أو اختر عمود الكاشير من ربط الأعمدة إذا كان ملف Excel مرفوعاً يدوياً.'
                      : 'Update the Juleb extension to v2.4.2 and click Refresh Juleb, or map a Cashier column for manual Excel uploads.'}
                  </p>
                </div>
              </div>
              {onTriggerSync && (
                <button
                  type="button"
                  onClick={onTriggerSync}
                  disabled={syncingLive}
                  className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold whitespace-nowrap"
                >
                  {isAr ? 'مزامنة الآن' : 'Sync Now'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {visibleCashiers.length > 1 && (
                <div className="h-56 w-full">
                  <Bar
                    data={cashierChartData}
                    options={{
                      indexAxis: 'y' as const,
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: {
                        legend: { display: false },
                        tooltip: {
                          callbacks: {
                            label: (ctx: any) =>
                              `${isAr ? 'المبيعات:' : 'Sales:'} ${formatCurrency(ctx.raw, isAr)}`,
                          },
                        },
                      },
                      scales: {
                        x: {
                          ticks: { color: textColor, font: { family: 'Cairo, Inter, sans-serif', size: 11 } },
                          grid: { color: gridColor },
                        },
                        y: {
                          ticks: { color: textColor, font: { family: 'Cairo, Inter, sans-serif', size: 11 } },
                          grid: { display: false },
                        },
                      },
                    }}
                  />
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-100/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="p-2.5 text-center w-9">#</th>
                      <th className="p-2.5 text-start sticky start-0 bg-slate-100 dark:bg-slate-900 z-10">
                        {isAr ? 'الكاشير / الصيدلي' : 'Cashier'}
                      </th>
                      <th className="p-2.5 text-center">{isAr ? 'إجمالي المبيعات' : 'Revenue'}</th>
                      <th className="p-2.5 text-center min-w-[115px]">{isAr ? 'نسبة البيع %' : 'Share %'}</th>
                      <th className="p-2.5 text-center">{isAr ? 'الفواتير' : 'Orders'}</th>
                      <th className="p-2.5 text-center">{isAr ? 'متوسط الفاتورة' : 'Avg Basket'}</th>
                      <th className="p-2.5 text-center">{isAr ? 'أيام' : 'Days'}</th>
                      <th className="p-2.5 text-center">{isAr ? 'أعلى يوم' : 'Peak Day'}</th>
                      <th className="p-2.5 text-center">{isAr ? 'أدنى يوم' : 'Low Day'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {visibleCashiers.map((c, idx) => (
                      <tr key={c.cashier} className="hover:bg-slate-50/80 dark:hover:bg-slate-700/30">
                        <td className="p-2.5 text-center font-bold text-slate-500">{idx + 1}</td>
                        <td className="p-2.5 font-extrabold text-slate-900 dark:text-white sticky start-0 bg-white dark:bg-slate-800 z-10 whitespace-nowrap">
                          {c.cashier}
                        </td>
                        <td className="p-2.5 text-center font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(c.revenue, isAr)}
                        </td>
                        <td className="p-2.5">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-teal-500"
                                style={{ width: `${Math.min(100, Math.max(2, c.sharePercent))}%` }}
                              />
                            </div>
                            <span className="font-mono font-extrabold text-slate-800 dark:text-slate-200 w-11 text-end">
                              {c.sharePercent.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="p-2.5 text-center font-mono">{formatNumber(c.orders, 0)}</td>
                        <td className="p-2.5 text-center font-mono whitespace-nowrap">
                          {formatCurrency(c.avgOrderValue, isAr)}
                        </td>
                        <td className="p-2.5 text-center font-mono">{c.activeDays || '-'}</td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          {c.highestDayRevenue ? (
                            <div className="leading-tight">
                              <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                {formatCurrency(c.highestDayRevenue, isAr)}
                              </div>
                              <div className="text-[10px] text-slate-400">{c.highestDayDate}</div>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="p-2.5 text-center whitespace-nowrap">
                          {c.lowestDayRevenue ? (
                            <div className="leading-tight">
                              <div className="font-mono font-bold text-amber-600 dark:text-amber-400">
                                {formatCurrency(c.lowestDayRevenue, isAr)}
                              </div>
                              <div className="text-[10px] text-slate-400">{c.lowestDayDate}</div>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Payment Methods Breakdown (1 column wide on desktop) */}
        <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 border-b border-slate-100 dark:border-slate-700/70 pb-3">
            <div className="w-9 h-9 rounded-xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                {isAr ? 'طرق الدفع والنقدي vs الشبكة' : 'Payment Methods & Cash Mix'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isAr ? 'نسبة الكاش مقابل مدى/الشبكة/التأمين' : 'Cash vs Card/Transfer/Insurance share'}
              </p>
            </div>
          </div>

          {summary.paymentMethods.length === 0 ? (
            <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 text-center space-y-2">
              <Banknote className="w-6 h-6 mx-auto text-slate-400" />
              <p>
                {isAr
                  ? 'ستظهر نسب طرق الدفع (كاش / مدى / تأمين) هنا بمجرد المزامنة مع إضافة جوليب v2.4.2.'
                  : 'Payment method breakdown (Cash / Card / Insurance) appears here after syncing with Juleb Extension v2.4.2.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cash vs Non-Cash Proportion Bar */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {isAr ? 'كاش:' : 'Cash:'} {summary.cashSharePercent.toFixed(1)}%
                  </span>
                  <span className="text-sky-600 dark:text-sky-400">
                    {isAr ? 'غير نقدي:' : 'Non-Cash:'} {nonCashPct.toFixed(1)}%
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-sky-500/30 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, summary.cashSharePercent))}%` }}
                  />
                  <div
                    className="h-full bg-sky-500 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, nonCashPct))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  <span>{formatCurrency(summary.cashTotal, isAr)}</span>
                  <span>{formatCurrency(summary.nonCashTotal, isAr)}</span>
                </div>
              </div>

              <div className="space-y-2">
                {summary.paymentMethods.map((m) => (
                  <div
                    key={m.method}
                    className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-900/40 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            m.isCash ? 'bg-emerald-500' : 'bg-sky-500'
                          }`}
                        />
                        {m.method}
                      </span>
                      <span className="font-mono font-black text-slate-800 dark:text-slate-200">
                        {formatCurrency(m.total, isAr)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {formatNumber(m.count, 0)} {isAr ? 'عملية' : 'tx'}
                      </span>
                      <span className="font-bold text-brand-600 dark:text-brand-400">
                        {m.sharePercent.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
