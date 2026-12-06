import React, { useState, useMemo, useEffect } from 'react';
import {
  BranchAnalyticsSnapshot,
  SalesColumnMapping,
  SheetData,
  TimeComparisonPeriod,
  TimeGranularity,
} from '../types';
import { useI18n } from '../locales/i18nContext';
import {
  aggregateTimeSeries,
  formatCurrency,
  formatNumber,
  isMonetaryMetricName,
} from '../utils/analyticsEngine';
import { parseDateValue } from '../utils/excelParser';
import { usePagination } from '../hooks/usePagination';
import { Pagination } from './ui/Pagination';
import { Bar } from 'react-chartjs-2';
import {
  Calendar,
  TrendingUp,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
  Award,
  AlertCircle,
} from 'lucide-react';

interface PeriodComparisonProps {
  sheet: SheetData;
  mapping?: SalesColumnMapping;
  liveSnapshot?: BranchAnalyticsSnapshot | null;
}

export const PeriodComparison: React.FC<PeriodComparisonProps> = ({
  sheet,
  mapping,
  liveSnapshot,
}) => {
  const { t, language, theme } = useI18n();
  const isAr = language === 'ar';
  const isDark = theme === 'dark';
  const { rows, columns } = sheet;

  const dateCols = columns.filter((c) => c.type === 'date');
  const numericCols = columns.filter((c) => c.type === 'number');

  const primaryDateCol =
    (mapping?.dateCol && columns.some((c) => c.name === mapping.dateCol) ? mapping.dateCol : '') ||
    dateCols.find((c) => {
      const n = c.name.toLowerCase();
      return n.includes('date') || n.includes('تاريخ') || n.includes('التاريخ');
    })?.name ||
    dateCols[0]?.name ||
    columns.find((c) => c.name.toLowerCase().includes('date') || c.name.toLowerCase().includes('تاريخ'))?.name ||
    '';

  const primaryMetricCol =
    (mapping?.revenueCol && columns.some((c) => c.name === mapping.revenueCol)
      ? mapping.revenueCol
      : '') ||
    numericCols.find((c) => /revenue|sales|مبيعات|إيراد|ايراد|مبلغ/i.test(c.name))?.name ||
    numericCols[0]?.name ||
    '';

  const suggestedGranularity = useMemo<TimeGranularity>(() => {
    const col = primaryDateCol;
    if (!col) return 'month';
    let minMs = Infinity;
    let maxMs = -Infinity;
    for (const r of rows) {
      const d = parseDateValue(r[col]);
      if (d) {
        const ms = d.getTime();
        if (ms < minMs) minMs = ms;
        if (ms > maxMs) maxMs = ms;
      }
    }
    if (isFinite(minMs) && isFinite(maxMs)) {
      const spanDays = (maxMs - minMs) / 86400000;
      if (spanDays <= 120) return 'day';
    }
    return 'month';
  }, [rows, primaryDateCol]);

  const [selectedDateCol, setSelectedDateCol] = useState<string>(primaryDateCol);
  const [selectedMetric, setSelectedMetric] = useState<string>(primaryMetricCol);
  const [granularity, setGranularity] = useState<TimeGranularity>(suggestedGranularity);

  useEffect(() => {
    setSelectedDateCol(primaryDateCol);
    setSelectedMetric(primaryMetricCol);
    setGranularity(suggestedGranularity);
  }, [sheet, primaryDateCol, primaryMetricCol, suggestedGranularity]);

  const activeDate = selectedDateCol || primaryDateCol;
  const activeMetric = selectedMetric || primaryMetricCol;
  const isMonetary = isMonetaryMetricName(activeMetric);
  const fmtMetric = (v: number) => (isMonetary ? formatCurrency(v, isAr) : formatNumber(v));

  const usingLiveBranchOrders = Boolean(
    liveSnapshot?.dailyBranchTotals?.length &&
      (!mapping?.revenueCol || activeMetric === mapping.revenueCol)
  );

  const timeResult = useMemo(() => {
    if (usingLiveBranchOrders && liveSnapshot?.dailyBranchTotals?.length) {
      const buckets: Record<
        string,
        { label: string; sortKey: number; revenues: number[]; orders: number[] }
      > = {};
      liveSnapshot.dailyBranchTotals.forEach((d) => {
        const dt = new Date(`${d.date}T12:00:00`);
        if (isNaN(dt.getTime())) return;
        const yr = dt.getFullYear();
        const mo = dt.getMonth() + 1;
        const dy = dt.getDate();
        let key = d.date;
        let label = d.date;
        let sortKey = dt.getTime();
        if (granularity === 'month') {
          key = `${yr}-${String(mo).padStart(2, '0')}`;
          label = key;
          sortKey = yr * 100 + mo;
        } else if (granularity === 'quarter') {
          const q = Math.ceil(mo / 3);
          key = `${yr}-Q${q}`;
          label = key;
          sortKey = yr * 10 + q;
        } else if (granularity === 'year') {
          key = `${yr}`;
          label = key;
          sortKey = yr;
        }
        if (!buckets[key]) {
          buckets[key] = { label, sortKey, revenues: [], orders: [] };
        }
        buckets[key].revenues.push(Number(d.revenue) || 0);
        buckets[key].orders.push(Number(d.orders) || 0);
      });

      const sorted = Object.values(buckets).sort((a, b) => a.sortKey - b.sortKey);
      const labels: string[] = [];
      const values: number[] = [];
      const periods: TimeComparisonPeriod[] = [];
      let highestPeriod: { label: string; value: number } | undefined;
      let lowestPeriod: { label: string; value: number } | undefined;

      sorted.forEach((item, index) => {
        const sumRev = Math.round(item.revenues.reduce((s, v) => s + v, 0) * 100) / 100;
        const sumOrders = item.orders.reduce((s, v) => s + v, 0);
        labels.push(item.label);
        values.push(sumRev);
        let growthPercent: number | undefined;
        if (index > 0 && values[index - 1] > 0) {
          growthPercent = Math.round(((sumRev - values[index - 1]) / values[index - 1]) * 1000) / 10;
        }
        if (!highestPeriod || sumRev > highestPeriod.value) {
          highestPeriod = { label: item.label, value: sumRev };
        }
        if (sumRev > 0 && (!lowestPeriod || sumRev < lowestPeriod.value)) {
          lowestPeriod = { label: item.label, value: sumRev };
        }
        periods.push({
          periodLabel: item.label,
          totalValue: sumRev,
          avgValue: sumOrders > 0 ? Math.round((sumRev / sumOrders) * 100) / 100 : 0,
          count: sumOrders,
          growthPercent,
        });
      });

      const total = values.reduce((a, b) => a + b, 0);
      const avg = values.length > 0 ? total / values.length : 0;
      const growthTotal =
        values.length > 1 && values[0] > 0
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
    }

    if (!activeDate || !activeMetric) return null;
    return aggregateTimeSeries(rows, activeDate, activeMetric, granularity, 'sum', language);
  }, [rows, activeDate, activeMetric, granularity, language, usingLiveBranchOrders, liveSnapshot]);

  const pg = usePagination(timeResult?.periods || [], 10);

  const textColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';

  if (!timeResult || timeResult.labels.length === 0) {
    return null;
  }

  const { labels, values, periods, summary } = timeResult;

  const chartData = {
    labels,
    datasets: [
      {
        label: activeMetric,
        data: values,
        backgroundColor: values.map((v) => {
          if (summary.highestPeriod && v === summary.highestPeriod.value) return '#10b981';
          if (summary.lowestPeriod && v === summary.lowestPeriod.value) return '#f59e0b';
          return '#0284c7';
        }),
        borderRadius: 8,
        borderWidth: 0,
      },
    ],
  };

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false,
      },
      tooltip: {
        backgroundColor: isDark ? '#0f172a' : '#ffffff',
        titleColor: isDark ? '#f8fafc' : '#0f172a',
        bodyColor: isDark ? '#cbd5e1' : '#334155',
        borderColor: isDark ? '#334155' : '#e2e8f0',
        borderWidth: 1,
        padding: 12,
        boxPadding: 4,
        bodyFont: { family: 'Cairo, Inter, sans-serif' },
        titleFont: { family: 'Cairo, Inter, sans-serif', weight: 'bold' as const },
        callbacks: {
          label: (context: any) => {
            const idx = context.dataIndex;
            const period = periods[idx];
            const valStr = `${context.dataset.label}: ${fmtMetric(context.raw)}`;
            const growthStr =
              period?.growthPercent !== undefined
                ? ` (${period.growthPercent >= 0 ? '+' : ''}${period.growthPercent}%)`
                : '';
            return valStr + growthStr;
          },
        },
      },
    },
    scales: {
      x: {
        ticks: { color: textColor, font: { family: 'Cairo, Inter, sans-serif' } },
        grid: { color: gridColor },
      },
      y: {
        ticks: { color: textColor, font: { family: 'Cairo, Inter, sans-serif' } },
        grid: { color: gridColor },
      },
    },
  };

  return (
    <div className="bg-white dark:bg-slate-800/90 rounded-2xl p-5 sm:p-6 border border-slate-200 dark:border-slate-700 shadow-sm space-y-5">
      {/* Header & Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-700/60">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300 flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            {t.time.compareTitle}
          </h3>
        </div>

        {/* Time Granularity Switcher Pills */}
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-900/60 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
          {(['day', 'month', 'quarter', 'year'] as TimeGranularity[]).map((g) => (
            <button
              key={g}
              onClick={() => setGranularity(g)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                granularity === g
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.time[g]}
            </button>
          ))}
        </div>
      </div>

      {/* Metric and Date Column Selectors */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-xl border border-slate-200/70 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand-500" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {t.time.dateColumn}
            </span>
            <select
              value={activeDate}
              onChange={(e) => setSelectedDateCol(e.target.value)}
              className="text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-200"
            >
              {columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} {c.type === 'date' ? `(${isAr ? 'تاريخ' : 'Date'})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-brand-500" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              {isAr ? 'المؤشر:' : 'Metric:'}
            </span>
            <select
              value={activeMetric}
              onChange={(e) => setSelectedMetric(e.target.value)}
              className="text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg px-3 py-1.5 text-slate-800 dark:text-slate-200"
            >
              {numericCols.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <span className="text-xs font-bold text-brand-600 dark:text-brand-400 bg-brand-50 dark:bg-brand-950 px-3 py-1 rounded-full">
          {periods.length} {isAr ? 'فترات' : 'periods'}
        </span>
      </div>

      {/* Summary Highlight Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {summary.highestPeriod && (
          <div className="p-3.5 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-300 flex items-center justify-center">
                <Award className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                  {t.time.peakPeriod}
                </span>
                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  {summary.highestPeriod.label}
                </span>
              </div>
            </div>
            <span className="text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400">
              {fmtMetric(summary.highestPeriod.value)}
            </span>
          </div>
        )}

        {summary.lowestPeriod && (
          <div className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-600 dark:text-amber-300 flex items-center justify-center">
                <AlertCircle className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                  {t.time.lowestPeriod}
                </span>
                <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  {summary.lowestPeriod.label}
                </span>
              </div>
            </div>
            <span className="text-xs sm:text-sm font-black text-amber-600 dark:text-amber-400">
              {fmtMetric(summary.lowestPeriod.value)}
            </span>
          </div>
        )}

        <div className="p-3.5 rounded-xl bg-brand-50/50 dark:bg-brand-950/20 border border-brand-200 dark:border-brand-900/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-brand-100 dark:bg-brand-900/60 text-brand-600 dark:text-brand-300 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">
                {t.time.overallGrowth}
              </span>
              <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                {summary.growthTotal >= 0 ? `+${summary.growthTotal}%` : `${summary.growthTotal}%`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Comparative Bar Chart */}
      <div className="h-72 w-full">
        <Bar data={chartData} options={chartOptions} />
      </div>

      {/* Comparative Breakdown Table (Paginated) */}
      <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-700">
        <table className="w-full text-xs text-start">
          <thead className="bg-slate-100/90 dark:bg-slate-900/90 text-slate-800 dark:text-slate-200 font-bold border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="p-3 text-start sticky start-0 bg-slate-100 dark:bg-slate-900 z-10">{isAr ? 'الفترة' : 'Period'}</th>
              <th className="p-3 text-center">{t.time.periodTotal} ({activeMetric})</th>
              <th className="p-3 text-center">{usingLiveBranchOrders ? (isAr ? 'متوسط الفاتورة' : 'Avg Basket') : t.time.periodAvg}</th>
              <th className="p-3 text-center">{usingLiveBranchOrders ? (isAr ? 'عدد الفواتير' : 'Orders') : t.time.transactionsCount}</th>
              <th className="p-3 text-center">{t.time.growthRate}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
            {pg.pageItems.map((p, idx) => (
              <tr key={idx} className="hover:bg-slate-50/80 dark:hover:bg-slate-700/30">
                <td className="p-3 font-bold text-slate-900 dark:text-white sticky start-0 bg-white dark:bg-slate-800 z-10 whitespace-nowrap">
                  {p.periodLabel}
                </td>
                <td className="p-3 text-center font-mono font-bold text-brand-600 dark:text-brand-400">
                  {fmtMetric(p.totalValue)}
                </td>
                <td className="p-3 text-center font-mono">
                  {fmtMetric(p.avgValue)}
                </td>
                <td className="p-3 text-center font-mono">
                  {p.count}
                </td>
                <td className="p-3 text-center">
                  {p.growthPercent !== undefined ? (
                    <span
                      className={`inline-flex items-center gap-1 font-bold px-2.5 py-0.5 rounded-full text-[11px] ${
                        p.growthPercent >= 0
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                      }`}
                    >
                      {p.growthPercent >= 0 ? (
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      ) : (
                        <ArrowDownRight className="w-3.5 h-3.5" />
                      )}
                      <span>{p.growthPercent >= 0 ? `+${p.growthPercent}%` : `${p.growthPercent}%`}</span>
                    </span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        page={pg.page}
        totalPages={pg.totalPages}
        pageSize={pg.pageSize}
        total={pg.total}
        onPageChange={pg.setPage}
        onPageSizeChange={pg.setPageSize}
      />
    </div>
  );
};
