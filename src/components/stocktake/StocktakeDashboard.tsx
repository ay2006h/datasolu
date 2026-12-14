import React from 'react';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from 'chart.js';
import { Doughnut, Bar } from 'react-chartjs-2';
import {
  CheckCircle2,
  Lock,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Layers,
  PackageCheck,
  PackageX,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { StocktakeSession, StocktakeSummary } from '../../types';
import { formatCurrency } from '../../utils/currencyManager';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

interface StocktakeDashboardProps {
  session: StocktakeSession;
  summary: StocktakeSummary;
  isAr: boolean;
  onGoToTab: (tab: string) => void;
  onSelectSection: (sectionId: string) => void;
}

export const StocktakeDashboard: React.FC<StocktakeDashboardProps> = ({
  session,
  summary,
  isAr,
  onGoToTab,
  onSelectSection,
}) => {
  const fmtMoney = (v: number) => formatCurrency(v, session.currencyCode, isAr ? 'ar' : 'en');
  const fmtSignedMoney = (v: number) => {
    const abs = fmtMoney(Math.abs(v));
    if (v > 0) return `+${abs}`;
    if (v < 0) return `-${abs}`;
    return abs;
  };

  const doughnutData = {
    labels: [
      isAr ? 'مطابق' : 'Exact',
      isAr ? 'زيادة' : 'Surplus',
      isAr ? 'نقص' : 'Shortage',
      isAr ? 'غير معدود' : 'Uncounted',
    ],
    datasets: [
      {
        data: [
          summary.exactCount,
          summary.surplusCount,
          summary.shortageCount,
          summary.uncountedCount,
        ],
        backgroundColor: ['#10b981', '#0ea5e9', '#f43f5e', '#94a3b8'],
        borderWidth: 0,
      },
    ],
  };

  const barData = {
    labels: [
      isAr ? 'الزيادة (بالشراء)' : 'Surplus (Cost)',
      isAr ? 'الزيادة (بالبيع)' : 'Surplus (Sale)',
      isAr ? 'النقص (بالشراء)' : 'Shortage (Cost)',
      isAr ? 'النقص (بالبيع)' : 'Shortage (Sale)',
    ],
    datasets: [
      {
        label: session.currencyCode,
        data: [
          summary.surplusCostValue,
          summary.surplusSaleValue,
          summary.shortageCostValue,
          summary.shortageSaleValue,
        ],
        backgroundColor: ['#0ea5e9', '#38bdf8', '#f43f5e', '#fb7185'],
        borderRadius: 8,
      },
    ],
  };

  return (
    <div className="space-y-6">
      {/* Progress Banner */}
      <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
              {isAr ? 'موقف الجرد والإنجاز العام' : 'Stocktake Progress & Overview'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isAr
                ? `إجمالي المطلوب جرده: ${summary.totalRequiredCount.toLocaleString()} صنف (تم استبعاد ${summary.zeroIgnoredCount.toLocaleString()} صنف رصيده 0 في جوليب تلقائياً من غير المعدود)`
                : `Required SKUs: ${summary.totalRequiredCount.toLocaleString()} (${summary.zeroIgnoredCount.toLocaleString()} zero-balance SKUs auto-excluded from uncounted)`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3.5 py-1.5 rounded-xl bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 text-brand-700 dark:text-brand-300 text-sm font-black">
              {summary.completionPercent}%
            </span>
            <button
              type="button"
              onClick={() => onGoToTab('stocktake_count')}
              className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold shadow-xs"
            >
              {isAr ? 'متابعة الجرد بالأرفف' : 'Resume Shelf Count'}
            </button>
          </div>
        </div>

        <div className="w-full h-3.5 rounded-full bg-slate-100 dark:bg-slate-900 overflow-hidden border border-slate-200 dark:border-slate-700">
          <div
            className="h-full bg-gradient-to-r from-brand-500 to-emerald-500 transition-all duration-300"
            style={{ width: `${Math.min(100, summary.completionPercent)}%` }}
          />
        </div>

        {/* Item Status Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span>{isAr ? 'تم عده' : 'Counted'}</span>
              <PackageCheck className="w-4 h-4 text-brand-500" />
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
              {summary.countedCount.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
            <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-300">
              <span>{isAr ? 'مثبّت (مقفل)' : 'Locked'}</span>
              <Lock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-lg font-black text-amber-800 dark:text-amber-200 mt-1">
              {summary.lockedCount.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <span>{isAr ? 'غير معدود' : 'Uncounted'}</span>
              <PackageX className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
              {summary.uncountedCount.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <span>{isAr ? 'مطابق تماماً' : 'Exact Match'}</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-lg font-black text-emerald-800 dark:text-emerald-200 mt-1">
              {summary.exactCount.toLocaleString()}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800">
            <div className="flex items-center justify-between text-[11px] font-bold text-sky-700 dark:text-sky-300">
              <span>{isAr ? 'زيادة' : 'Surplus'}</span>
              <TrendingUp className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-lg font-black text-sky-800 dark:text-sky-200 mt-1">
              {summary.surplusCount.toLocaleString()}
              <span className="text-[11px] font-bold ms-1 opacity-75">
                (+{summary.surplusUnits.toLocaleString()})
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
            <div className="flex items-center justify-between text-[11px] font-bold text-rose-700 dark:text-rose-300">
              <span>{isAr ? 'نقص' : 'Shortage'}</span>
              <TrendingDown className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-lg font-black text-rose-800 dark:text-rose-200 mt-1">
              {summary.shortageCount.toLocaleString()}
              <span className="text-[11px] font-bold ms-1 opacity-75">
                (-{summary.shortageUnits.toLocaleString()})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Dual Financial Cards (Cost & Sale Price) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Surplus Value */}
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-sky-200 dark:border-sky-800/70 p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-sky-700 dark:text-sky-300">
              {isAr ? 'قيمة الزيادة الكلية' : 'Total Surplus Value'}
            </span>
            <ArrowUpRight className="w-4 h-4 text-sky-500" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'بسعر الشراء:' : 'Cost:'}</span>
              <span className="font-black text-sky-700 dark:text-sky-300">{fmtMoney(summary.surplusCostValue)}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'بسعر البيع:' : 'Sale:'}</span>
              <span className="font-black text-slate-900 dark:text-white">{fmtMoney(summary.surplusSaleValue)}</span>
            </div>
          </div>
        </div>

        {/* Shortage Value */}
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-rose-200 dark:border-rose-800/70 p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-rose-700 dark:text-rose-300">
              {isAr ? 'قيمة النقص الكلية' : 'Total Shortage Value'}
            </span>
            <ArrowDownRight className="w-4 h-4 text-rose-500" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'بسعر الشراء:' : 'Cost:'}</span>
              <span className="font-black text-rose-600 dark:text-rose-400">{fmtMoney(summary.shortageCostValue)}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'بسعر البيع:' : 'Sale:'}</span>
              <span className="font-black text-slate-900 dark:text-white">{fmtMoney(summary.shortageSaleValue)}</span>
            </div>
          </div>
        </div>

        {/* Net Variance */}
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              {isAr ? 'صافي فرق الجرد (المعدود)' : 'Net Variance (Counted)'}
            </span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'بسعر الشراء:' : 'Cost:'}</span>
              <span
                className={`font-black ${
                  summary.netDiffCostValue >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {fmtSignedMoney(summary.netDiffCostValue)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'بسعر البيع:' : 'Sale:'}</span>
              <span
                className={`font-black ${
                  summary.netDiffSaleValue >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {fmtSignedMoney(summary.netDiffSaleValue)}
              </span>
            </div>
          </div>
        </div>

        {/* Book vs Counted Value */}
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              {isAr ? 'القيمة الدفترية مقابل المعدود' : 'Book vs Counted Value'}
            </span>
            <Layers className="w-4 h-4 text-brand-500" />
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'دفتر جوليب (شراء):' : 'Book (Cost):'}</span>
              <span className="font-bold text-slate-800 dark:text-slate-200">{fmtMoney(summary.totalSystemCost)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">{isAr ? 'المعدود (شراء / بيع):' : 'Counted (C/S):'}</span>
              <span className="font-black text-brand-700 dark:text-brand-300">
                {fmtMoney(summary.totalCountedCost)} / {fmtMoney(summary.totalCountedSale)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs">
          <h3 className="text-sm font-black text-slate-900 dark:text-white mb-4">
            {isAr ? 'توزيع حالات الأصناف' : 'Item Status Distribution'}
          </h3>
          <div className="h-64 flex items-center justify-center">
            <Doughnut
              data={doughnutData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { position: 'bottom' },
                },
              }}
            />
          </div>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs">
          <h3 className="text-sm font-black text-slate-900 dark:text-white mb-4">
            {isAr ? 'مقارنة قيمة الزيادة والنقص (شراء vs بيع)' : 'Surplus vs Shortage Value (Cost vs Sale)'}
          </h3>
          <div className="h-64">
            <Bar
              data={barData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
              }}
            />
          </div>
        </div>
      </div>

      {/* Sections Breakdown */}
      <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            {isAr ? 'ملخص الأقسام والأرفف' : 'Shelves & Sections Summary'}
          </h3>
          <button
            type="button"
            onClick={() => onGoToTab('stocktake_count')}
            className="text-xs font-extrabold text-brand-600 hover:underline"
          >
            {isAr ? 'إدارة الأرفف والجرد ←' : 'Manage Shelves ->'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {summary.sectionStats.map((sec) => (
            <button
              key={sec.sectionId}
              type="button"
              onClick={() => {
                onSelectSection(sec.sectionId);
                onGoToTab('stocktake_count');
              }}
              className="text-start p-3.5 rounded-xl bg-slate-50 hover:bg-brand-50/60 dark:bg-slate-900/70 dark:hover:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-brand-400 transition-colors space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-xs text-slate-900 dark:text-white truncate">
                  {sec.sectionName}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
                  {sec.itemsCount} {isAr ? 'صنف' : 'SKUs'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>
                  {isAr ? 'الوحدات:' : 'Units:'} <strong>{sec.totalUnits.toLocaleString()}</strong>
                </span>
                <span>
                  {isAr ? 'مثبّت:' : 'Locked:'} <strong>{sec.lockedItemsCount}</strong>
                </span>
              </div>
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                <span>{fmtMoney(sec.countedCostValue)}</span>
                <span className="text-slate-400">|</span>
                <span>{fmtMoney(sec.countedSaleValue)}</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Top 10 Shortages & Surpluses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-rose-200/80 dark:border-rose-900/60 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-rose-700 dark:text-rose-300">
              {isAr ? 'أكبر 10 نواقص (حسب القيمة)' : 'Top 10 Shortages (by Value)'}
            </h3>
            <button
              type="button"
              onClick={() => onGoToTab('stocktake_items')}
              className="text-xs font-bold text-rose-600 hover:underline"
            >
              {isAr ? 'عرض الكل' : 'View All'}
            </button>
          </div>
          {summary.topShortages.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              {isAr ? 'لا توجد نواقص مسجلة حتى الآن.' : 'No shortages recorded yet.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {summary.topShortages.map((it) => (
                <div
                  key={it.key}
                  className="p-2.5 rounded-xl bg-rose-50/40 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{it.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr ? 'جوليب:' : 'Sys:'} {it.systemStock} • {isAr ? 'معدود:' : 'Counted:'} {it.countedQty} •{' '}
                      <strong className="text-rose-600">{it.diffQty}</strong>
                    </div>
                  </div>
                  <div className="text-end flex-shrink-0">
                    <div className="font-black text-rose-600">{fmtMoney(Math.abs(it.diffCostValue))}</div>
                    <div className="text-[10px] text-slate-500">
                      {isAr ? 'بيع:' : 'Sale:'} {fmtMoney(Math.abs(it.diffSaleValue))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-sky-200/80 dark:border-sky-900/60 p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-sky-700 dark:text-sky-300">
              {isAr ? 'أكبر 10 زيادات (حسب القيمة)' : 'Top 10 Surpluses (by Value)'}
            </h3>
            <button
              type="button"
              onClick={() => onGoToTab('stocktake_items')}
              className="text-xs font-bold text-sky-600 hover:underline"
            >
              {isAr ? 'عرض الكل' : 'View All'}
            </button>
          </div>
          {summary.topSurpluses.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              {isAr ? 'لا توجد زيادات مسجلة حتى الآن.' : 'No surpluses recorded yet.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {summary.topSurpluses.map((it) => (
                <div
                  key={it.key}
                  className="p-2.5 rounded-xl bg-sky-50/40 dark:bg-sky-950/20 border border-sky-100 dark:border-sky-900/40 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{it.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr ? 'جوليب:' : 'Sys:'} {it.systemStock} • {isAr ? 'معدود:' : 'Counted:'} {it.countedQty} •{' '}
                      <strong className="text-sky-600">+{it.diffQty}</strong>
                    </div>
                  </div>
                  <div className="text-end flex-shrink-0">
                    <div className="font-black text-sky-600">+{fmtMoney(it.diffCostValue)}</div>
                    <div className="text-[10px] text-slate-500">
                      {isAr ? 'بيع:' : 'Sale:'} +{fmtMoney(it.diffSaleValue)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
