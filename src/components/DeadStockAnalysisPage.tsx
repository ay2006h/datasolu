import React, { useEffect, useMemo, useState } from 'react';
import {
  Snowflake,
  Search,
  Download,
  ShieldCheck,
  Clock,
  DollarSign,
  Package,
  AlertTriangle,
  Activity,
  ArrowUpDown,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Layers,
  CheckCircle2,
} from 'lucide-react';
import { Bar } from 'react-chartjs-2';
import * as XLSX from 'xlsx';
import { useI18n } from '../locales/i18nContext';
import {
  BranchAnalyticsSnapshot,
  ItemMovementCardData,
  JulebProductSnapshot,
  ProductAnalyticsItem,
  SheetData,
} from '../types';
import {
  analyzeProductsAndInventory,
  autoDetectProductMapping,
  formatCurrency,
} from '../utils/analyticsEngine';
import { Pagination } from './ui/Pagination';
import { ItemMovementCardModal } from './ItemMovementCardModal';

interface DeadStockAnalysisPageProps {
  sheet: SheetData;
  liveSnapshot?: BranchAnalyticsSnapshot | null;
  extensionReady?: boolean;
  onBackToInventory?: () => void;
}

type AgingBucket = 'all' | '30_59' | '60_89' | '90_179' | '180_plus' | 'never_sold';
type SortField = 'daysSinceLastSale' | 'lockedCapital' | 'currentStock' | 'retailValue' | 'lastReceiptDate';

interface DeadStockRow extends ProductAnalyticsItem {
  unsoldDays: number;
  stockUnits: number;
  lockedCapital: number;
  retailValue: number;
  suggestedDiscountPct: number;
  promoPrice: number;
  expectedCashFreed: number;
  bucket: Exclude<AgingBucket, 'all'>;
  actionLabelAr: string;
  actionLabelEn: string;
}

const PRESET_UNSOLD_DAYS = [15, 30, 45, 60, 90, 120, 180, 365];

export const DeadStockAnalysisPage: React.FC<DeadStockAnalysisPageProps> = ({
  sheet,
  liveSnapshot = null,
  extensionReady = false,
  onBackToInventory,
}) => {
  const { language, dir } = useI18n();
  const isAr = language === 'ar';

  // Threshold & Rule States (persisted)
  const [minUnsoldDays, setMinUnsoldDays] = useState<number>(() => {
    try {
      return Math.max(1, Number(localStorage.getItem('datasolu_dead_min_unsold_days_v1')) || 60);
    } catch {
      return 60;
    }
  });
  const [onlyInStock, setOnlyInStock] = useState<boolean>(() => {
    try {
      return localStorage.getItem('datasolu_dead_only_instock_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [excludeNewArrivals, setExcludeNewArrivals] = useState<boolean>(() => {
    try {
      return localStorage.getItem('datasolu_dead_excl_new_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [recentArrivalDays, setRecentArrivalDays] = useState<number>(() => {
    try {
      return Math.max(1, Number(localStorage.getItem('datasolu_inv_recent_days_v1')) || 30);
    } catch {
      return 30;
    }
  });
  const [includeNeverSold, setIncludeNeverSold] = useState<boolean>(() => {
    try {
      return localStorage.getItem('datasolu_dead_incl_never_v1') !== 'false';
    } catch {
      return true;
    }
  });
  const [excludeOneTimePurchase, setExcludeOneTimePurchase] = useState<boolean>(() => {
    try {
      return localStorage.getItem('datasolu_dead_excl_onetime_v1') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('datasolu_dead_min_unsold_days_v1', String(minUnsoldDays));
      localStorage.setItem('datasolu_dead_only_instock_v1', String(onlyInStock));
      localStorage.setItem('datasolu_dead_excl_new_v1', String(excludeNewArrivals));
      localStorage.setItem('datasolu_inv_recent_days_v1', String(recentArrivalDays));
      localStorage.setItem('datasolu_dead_incl_never_v1', String(includeNeverSold));
      localStorage.setItem('datasolu_dead_excl_onetime_v1', String(excludeOneTimePurchase));
    } catch {
      // ignore
    }
  }, [minUnsoldDays, onlyInStock, excludeNewArrivals, recentArrivalDays, includeNeverSold, excludeOneTimePurchase]);

  // Filters, Sorting & Pagination
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [bucketFilter, setBucketFilter] = useState<AgingBucket>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortField>('daysSinceLastSale');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  // Single-item card modal & live receipt date overrides backfilled from fetched cards
  const [movementCardOpen, setMovementCardOpen] = useState<boolean>(false);
  const [selectedCardItem, setSelectedCardItem] = useState<ProductAnalyticsItem | null>(null);
  const [liveReceiptOverrides, setLiveReceiptOverrides] = useState<
    Record<string, { firstReceiptDate: string | null; lastReceiptDate: string | null; receiptCount: number }>
  >({});

  const handleCardLoaded = (card: ItemMovementCardData) => {
    if (!card || (!card.lastReceiptDate && !card.firstReceiptDate)) return;
    const key = (card.productName || '').trim().toLowerCase();
    if (!key) return;
    setLiveReceiptOverrides((prev) => ({
      ...prev,
      [key]: {
        firstReceiptDate: card.firstReceiptDate,
        lastReceiptDate: card.lastReceiptDate,
        receiptCount: card.receiptCount,
      },
    }));
  };

  useEffect(() => {
    setPage(1);
  }, [minUnsoldDays, onlyInStock, excludeNewArrivals, recentArrivalDays, includeNeverSold, excludeOneTimePurchase, categoryFilter, bucketFilter, searchQuery, sortBy, sortOrder]);

  const mapping = useMemo(() => autoDetectProductMapping(sheet.columns), [sheet.columns]);

  const snapshotProductsByName = useMemo(() => {
    const map = new Map<string, JulebProductSnapshot>();
    if (liveSnapshot && Array.isArray(liveSnapshot.products)) {
      liveSnapshot.products.forEach((p) => {
        if (p && p.name) map.set(p.name.trim().toLowerCase(), { ...p });
      });
    }
    Object.entries(liveReceiptOverrides).forEach(([key, ov]) => {
      const existing = map.get(key);
      if (existing) {
        map.set(key, {
          ...existing,
          firstReceiptDate: ov.firstReceiptDate || existing.firstReceiptDate,
          lastReceiptDate: ov.lastReceiptDate || existing.lastReceiptDate,
          receiptCount: ov.receiptCount > 0 ? ov.receiptCount : existing.receiptCount,
        });
      }
    });
    return map.size > 0 ? map : undefined;
  }, [liveSnapshot, liveReceiptOverrides]);

  const showMissingReceiptNotice = useMemo(() => {
    if (!liveSnapshot || !Array.isArray(liveSnapshot.products)) return false;
    const stocked = liveSnapshot.products.filter((p) => (p.onHand ?? 0) > 0 || (p.available ?? 0) > 0);
    if (stocked.length < 10) return false;
    const withRec = stocked.filter((p) => {
      const ov = liveReceiptOverrides[(p.name || '').trim().toLowerCase()];
      return Boolean(p.lastReceiptDate || ov?.lastReceiptDate);
    }).length;
    return withRec / stocked.length < 0.2;
  }, [liveSnapshot, liveReceiptOverrides]);

  const analysis = useMemo(() => {
    return analyzeProductsAndInventory(
      sheet.rows,
      mapping,
      {
        categoryFilter,
        targetCoverageDays: 30,
        safetyStockPercent: 20,
        defaultPeriodDays: liveSnapshot?.periodDays || 90,
        useManualPeriodDays: !mapping.dateCol,
        recentArrivalDays,
        staleNotEnteredDays: 120,
        excludeLongNotEntered: false,
        excludeOneTimePurchase: false,
        snapshotProductsByName,
      },
      language
    );
  }, [sheet.rows, mapping, categoryFilter, liveSnapshot?.periodDays, recentArrivalDays, snapshotProductsByName, language]);

  const { allItems, categories } = analysis;

  // Compute Dead Stock Candidates strictly by Unsold Days
  const { deadRows, protectedNewCount, totalStockedItemsCount } = useMemo(() => {
    let protectedCnt = 0;
    let stockedCnt = 0;

    const list: DeadStockRow[] = [];

    allItems.forEach((it) => {
      const stockUnits = it.currentStock !== null ? it.currentStock : 0;
      if (stockUnits > 0) stockedCnt += 1;
      if (onlyInStock && stockUnits <= 0) return;
      if (excludeOneTimePurchase && it.isOneTimePurchase) return;

      const unsoldDays = it.daysSinceLastSale ?? 0;
      const meetsDays = unsoldDays >= minUnsoldDays || (includeNeverSold && it.neverSoldInHistory && (it.daysInBranch ?? unsoldDays) >= minUnsoldDays);
      if (!meetsDays && !(includeNeverSold && it.neverSoldInHistory && minUnsoldDays <= 60 && it.daysInBranch === null)) {
        return;
      }

      if (excludeNewArrivals && (it.isNewItem || it.isRecentArrival)) {
        protectedCnt += 1;
        return;
      }

      const estUnitCost =
        it.unitCost > 0
          ? it.unitCost
          : it.unitPrice > 0
          ? it.unitPrice * 0.72
          : 15;
      const estUnitPrice =
        it.unitPrice > 0 ? it.unitPrice : estUnitCost * 1.35;

      const effectiveUnits = stockUnits > 0 ? stockUnits : 0;
      const lockedCapital = effectiveUnits * estUnitCost;
      const retailValue = effectiveUnits * estUnitPrice;

      const maxSafeDiscountPct =
        estUnitPrice > estUnitCost * 1.05
          ? Math.min(
              35,
              Math.max(
                10,
                Math.floor(((estUnitPrice - estUnitCost * 1.05) / estUnitPrice) * 100)
              )
            )
          : 5;
      const promoPrice = estUnitPrice * (1 - maxSafeDiscountPct / 100);
      const expectedCashFreed = effectiveUnits * promoPrice;

      let bucket: Exclude<AgingBucket, 'all'> = '30_59';
      if (it.neverSoldInHistory) bucket = 'never_sold';
      else if (unsoldDays >= 180) bucket = '180_plus';
      else if (unsoldDays >= 90) bucket = '90_179';
      else if (unsoldDays >= 60) bucket = '60_89';
      else bucket = '30_59';

      let actionLabelAr = 'عرض ترويجي بخصم آمن';
      let actionLabelEn = 'Safe Promo Discount';
      if (bucket === '180_plus' || bucket === 'never_sold') {
        actionLabelAr = 'إرجاع للمورد / تحويل لفرع نشط';
        actionLabelEn = 'Return to Supplier / Transfer';
      } else if (bucket === '90_179') {
        actionLabelAr = 'تصفية عاجلة بخصم أو باقة';
        actionLabelEn = 'Urgent Bundle / Liquidation';
      }

      list.push({
        ...it,
        unsoldDays,
        stockUnits: effectiveUnits,
        lockedCapital,
        retailValue,
        suggestedDiscountPct: maxSafeDiscountPct,
        promoPrice,
        expectedCashFreed,
        bucket,
        actionLabelAr,
        actionLabelEn,
      });
    });

    return {
      deadRows: list,
      protectedNewCount: protectedCnt,
      totalStockedItemsCount: stockedCnt,
    };
  }, [allItems, onlyInStock, excludeOneTimePurchase, minUnsoldDays, includeNeverSold, excludeNewArrivals]);

  // Bucket Stats
  const bucketStats = useMemo(() => {
    const map: Record<Exclude<AgingBucket, 'all'>, { count: number; capital: number }> = {
      '30_59': { count: 0, capital: 0 },
      '60_89': { count: 0, capital: 0 },
      '90_179': { count: 0, capital: 0 },
      '180_plus': { count: 0, capital: 0 },
      never_sold: { count: 0, capital: 0 },
    };
    deadRows.forEach((r) => {
      map[r.bucket].count += 1;
      map[r.bucket].capital += r.lockedCapital;
    });
    return map;
  }, [deadRows]);

  // Apply bucket, search & sort
  const filteredRows = useMemo(() => {
    return deadRows
      .filter((r) => {
        if (bucketFilter !== 'all' && r.bucket !== bucketFilter) return false;
        if (searchQuery.trim() !== '') {
          const q = searchQuery.trim().toLowerCase();
          return (
            r.itemName.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q) ||
            (r.barcode && r.barcode.toLowerCase().includes(q)) ||
            (r.defaultCode && r.defaultCode.toLowerCase().includes(q))
          );
        }
        return true;
      })
      .sort((a, b) => {
        let va = 0;
        let vb = 0;
        if (sortBy === 'daysSinceLastSale') {
          va = a.unsoldDays;
          vb = b.unsoldDays;
        } else if (sortBy === 'lockedCapital') {
          va = a.lockedCapital;
          vb = b.lockedCapital;
        } else if (sortBy === 'currentStock') {
          va = a.stockUnits;
          vb = b.stockUnits;
        } else if (sortBy === 'retailValue') {
          va = a.retailValue;
          vb = b.retailValue;
        } else if (sortBy === 'lastReceiptDate') {
          const da = a.lastReceiptDate || '';
          const db = b.lastReceiptDate || '';
          return sortOrder === 'desc' ? db.localeCompare(da) : da.localeCompare(db);
        }
        return sortOrder === 'desc' ? vb - va : va - vb;
      });
  }, [deadRows, bucketFilter, searchQuery, sortBy, sortOrder]);

  const totals = useMemo(() => {
    const units = filteredRows.reduce((s, r) => s + r.stockUnits, 0);
    const locked = filteredRows.reduce((s, r) => s + r.lockedCapital, 0);
    const retail = filteredRows.reduce((s, r) => s + r.retailValue, 0);
    const freed = filteredRows.reduce((s, r) => s + r.expectedCashFreed, 0);
    return { units, locked, retail, freed };
  }, [filteredRows]);

  const bucketChartData = useMemo(() => {
    const labels = isAr
      ? ['أقل من 60 يوم', '60 - 89 يوم', '90 - 179 يوم', '180+ يوم', 'لم يُبع أبداً']
      : ['< 60 Days', '60-89 Days', '90-179 Days', '180+ Days', 'Never Sold'];
    const keys: Exclude<AgingBucket, 'all'>[] = ['30_59', '60_89', '90_179', '180_plus', 'never_sold'];
    return {
      labels,
      datasets: [
        {
          label: isAr ? 'السيولة المجمدة (بالتكلفة)' : 'Locked Capital (Cost)',
          data: keys.map((k) => Math.round(bucketStats[k].capital)),
          backgroundColor: [
            'rgba(59, 130, 246, 0.8)',
            'rgba(245, 158, 11, 0.85)',
            'rgba(249, 115, 22, 0.85)',
            'rgba(225, 29, 72, 0.85)',
            'rgba(139, 92, 246, 0.85)',
          ],
          borderRadius: 8,
        },
      ],
    };
  }, [bucketStats, isAr]);

  const categoryChartData = useMemo(() => {
    const catMap = new Map<string, number>();
    filteredRows.forEach((r) => {
      catMap.set(r.category, (catMap.get(r.category) || 0) + r.lockedCapital);
    });
    const top8 = Array.from(catMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
    return {
      labels: top8.map(([c]) => (c.length > 20 ? c.slice(0, 20) + '...' : c)),
      datasets: [
        {
          label: isAr ? 'السيولة المجمدة حسب القسم' : 'Locked Capital by Category',
          data: top8.map(([, val]) => Math.round(val)),
          backgroundColor: 'rgba(244, 63, 94, 0.82)',
          borderRadius: 8,
        },
      ],
    };
  }, [filteredRows, isAr]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (col: SortField) => {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortOrder('desc');
    }
  };

  const handleExportDeadStockExcel = () => {
    if (filteredRows.length === 0) return;
    const rows = filteredRows.map((r, idx) => ({
      [isAr ? 'م' : '#']: idx + 1,
      [isAr ? 'اسم الصنف' : 'Item Name']: r.itemName,
      [isAr ? 'كود الصنف' : 'Item Code']: r.defaultCode || '',
      [isAr ? 'الباركود' : 'Barcode']: r.barcode || '',
      [isAr ? 'القسم / الفئة' : 'Category']: r.category,
      [isAr ? 'أيام عدم البيع' : 'Unsold Days']: r.unsoldDays,
      [isAr ? 'تاريخ آخر بيع' : 'Last Sale Date']: r.lastSaleDate || (isAr ? 'لم يُبع' : 'Never Sold'),
      [isAr ? 'الرصيد بالمخزن' : 'Current Stock']: r.stockUnits,
      [isAr ? 'تكلفة الوحدة' : 'Unit Cost']: Number(r.unitCost.toFixed(2)),
      [isAr ? 'السيولة المجمدة (التكلفة)' : 'Locked Capital']: Number(r.lockedCapital.toFixed(2)),
      [isAr ? 'سعر البيع' : 'Sale Price']: Number(r.unitPrice.toFixed(2)),
      [isAr ? 'القيمة البيعية' : 'Retail Value']: Number(r.retailValue.toFixed(2)),
      [isAr ? 'تاريخ أول دخول' : 'First Entry']: r.firstReceiptDate || '',
      [isAr ? 'تاريخ آخر دخول' : 'Last Entry']: r.lastReceiptDate || '',
      [isAr ? 'عدد مرات الشراء' : 'Purchase Count']: r.receiptCount ?? 0,
      [isAr ? 'نسبة الخصم الآمن %' : 'Safe Promo %']: `${r.suggestedDiscountPct}%`,
      [isAr ? 'سعر العرض الآمن' : 'Safe Promo Price']: Number(r.promoPrice.toFixed(2)),
      [isAr ? 'التوصية' : 'Recommendation']: isAr ? r.actionLabelAr : r.actionLabelEn,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, isAr ? 'الرواكد وتفاصيلها' : 'Dead Stock Details');
    XLSX.writeFile(
      wb,
      isAr
        ? `تقرير_الرواكد_عدم_البيع_${minUnsoldDays}يوم_${new Date().toISOString().split('T')[0]}.xlsx`
        : `Dead_Stock_Unsold_${minUnsoldDays}d_${new Date().toISOString().split('T')[0]}.xlsx`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls Card */}
      <div className="bg-white dark:bg-slate-800/95 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-700 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center shadow-md">
              <Snowflake className="w-6 h-6" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-[11px] font-extrabold mb-1">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {liveSnapshot
                    ? isAr
                      ? `مبني على بيانات جوليب المباشرة لفرع: ${liveSnapshot.branchName || liveSnapshot.branch?.name || 'الفرع'}`
                      : `Based on Live Juleb Data: ${liveSnapshot.branchName || 'Branch'}`
                    : isAr
                    ? 'تحليل الرواكد وتفاصيلها حسب أيام عدم البيع'
                    : 'Dead Stock Details by Unsold Days'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                {isAr
                  ? 'صفحة الرواكد وتفاصيلها (تحديد الراكد بعدد أيام عدم البيع)'
                  : 'Dead Stock & Stagnant Inventory Details'}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onBackToInventory && (
              <button
                type="button"
                onClick={onBackToInventory}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1.5"
              >
                {dir === 'rtl' ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
                <span>{isAr ? 'العودة لتحليل الأصناف' : 'Back to Inventory'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={filteredRows.length === 0}
              onClick={handleExportDeadStockExcel}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>{isAr ? `تصدير الرواكد التفصيلي (${filteredRows.length})` : `Export Dead Stock (${filteredRows.length})`}</span>
            </button>
          </div>
        </div>

        {/* Unsold Days Selector */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-50/90 via-rose-50/40 to-amber-50/80 dark:from-slate-900 dark:via-amber-950/20 dark:to-slate-900 border border-amber-300/80 dark:border-amber-700/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                {isAr
                  ? 'اعتبار الصنف راكداً إذا لم يُبع منذ (عدد أيام عدم البيع):'
                  : 'Classify item as Dead Stock if unsold for at least (Days):'}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {isAr
                  ? 'يتم حساب أيام عدم البيع تلقائياً من تاريخ آخر بيعة مسجلة للصنف في جوليب (أو تاريخ دخوله للفرع إذا لم يُبع نهائياً).'
                  : 'Calculated automatically from each item’s exact last sale date in Juleb (or branch entry date if never sold).'}
              </p>
            </div>

            <div className="flex items-center gap-2 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-xl border-2 border-amber-400 dark:border-amber-600">
              <input
                type="number"
                min={1}
                max={1825}
                value={minUnsoldDays}
                onChange={(e) => setMinUnsoldDays(Math.max(1, Number(e.target.value) || 1))}
                className="w-16 text-center text-sm font-black bg-transparent text-amber-700 dark:text-amber-300 focus:outline-none"
              />
              <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                {isAr ? 'يوم فأكثر' : 'days+'}
              </span>
            </div>
          </div>

          {/* Preset Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 me-1">
              {isAr ? 'فترات جاهزة:' : 'Presets:'}
            </span>
            {PRESET_UNSOLD_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setMinUnsoldDays(d)}
                className={`px-3 py-1 rounded-xl text-xs font-extrabold transition-all ${
                  minUnsoldDays === d
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-amber-400'
                }`}
              >
                {d} {isAr ? 'يوم' : 'd'}
              </button>
            ))}
          </div>

          {/* Smart Rules Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-amber-200/70 dark:border-slate-700/70 text-xs">
            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyInStock}
                onChange={(e) => setOnlyInStock(e.target.checked)}
                className="rounded text-amber-600"
              />
              <span>{isAr ? 'المتوفر له رصيد بالمخزن فقط (> 0)' : 'In-stock items only (> 0)'}</span>
            </label>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 font-bold text-slate-800 dark:text-slate-200">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeNewArrivals}
                  onChange={(e) => setExcludeNewArrivals(e.target.checked)}
                  className="rounded text-emerald-600"
                />
                <span>{isAr ? 'استبعاد الجديد/الواصل قريب' : 'Exclude new/recent'}</span>
              </label>
              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={recentArrivalDays}
                  onChange={(e) => setRecentArrivalDays(Math.max(1, Number(e.target.value) || 30))}
                  className="w-11 px-1 py-0.5 text-center rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-[11px] font-black"
                />
                <span className="text-[10px]">{isAr ? 'ي' : 'd'}</span>
              </div>
            </div>

            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeNeverSold}
                onChange={(e) => setIncludeNeverSold(e.target.checked)}
                className="rounded text-amber-600"
              />
              <span>{isAr ? 'تضمين ما لم يُبع نهائياً' : 'Include never-sold items'}</span>
            </label>

            <label className="flex items-center gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeOneTimePurchase}
                onChange={(e) => setExcludeOneTimePurchase(e.target.checked)}
                className="rounded text-indigo-600"
              />
              <span>{isAr ? 'استبعاد المشتراة مرة واحدة' : 'Exclude 1-time purchases'}</span>
            </label>
          </div>
        </div>
      </div>

      {showMissingReceiptNotice && (
        <div className="p-3.5 rounded-2xl bg-sky-50/90 dark:bg-sky-950/35 border border-sky-300 dark:border-sky-800 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-900 dark:text-sky-200 font-bold">
          <span>
            {isAr
              ? '💡 ملاحظة: اللقطة الحالية تم سحبها قبل تحديث إصلاح تواريخ التوريد — حدّث إضافة جوليب إلى v2.4.3 ثم اضغط «مزامنة» ليتم سحب تواريخ التوريد لكل الأصناف دفعة واحدة (أو اضغط «حركة» بجانب أي صنف لجلب تاريخه فوراً).'
              : '💡 Tip: Current snapshot was synced before the supply-date fix — update Juleb extension to v2.4.3 and re-sync to populate all supply dates (or click Card on any row).'}
          </span>
        </div>
      )}

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl p-4 bg-white dark:bg-slate-800/90 border border-amber-300/70 dark:border-amber-800/60 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>{isAr ? 'عدد الأصناف الراكدة' : 'Dead Stock SKUs'}</span>
            <Snowflake className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">
            {filteredRows.length.toLocaleString()}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {totalStockedItemsCount > 0
              ? isAr
                ? `${Math.round((filteredRows.length / totalStockedItemsCount) * 100)}% من أصناف المخزن`
                : `${Math.round((filteredRows.length / totalStockedItemsCount) * 100)}% of stocked SKUs`
              : '-'}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>{isAr ? 'إجمالي الوحدات الراكدة' : 'Total Stagnant Units'}</span>
            <Package className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">
            {Math.round(totals.units).toLocaleString()}
          </div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1">
            {protectedNewCount > 0
              ? isAr
                ? `🛡️ مستبعد ${protectedNewCount} صنف جديد`
                : `🛡️ ${protectedNewCount} new SKUs protected`
              : isAr
              ? 'وحدة متوقفة بالمخزن'
              : 'Units sitting in stock'}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-rose-700 dark:text-rose-300">
            <span>{isAr ? 'السيولة المجمدة (التكلفة)' : 'Locked Capital (Cost)'}</span>
            <DollarSign className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-xl font-black text-rose-700 dark:text-rose-300 mt-2">
            {formatCurrency(totals.locked, isAr)}
          </div>
          <p className="text-[11px] text-rose-600/80 dark:text-rose-400 mt-1">
            {isAr ? 'رأس مال معطل في الرواكد' : 'Capital tied up in stock'}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>{isAr ? 'القيمة البيعية للرواكد' : 'Retail Value'}</span>
            <Layers className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-2">
            {formatCurrency(totals.retail, isAr)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {isAr ? 'بسعر البيع الحالي' : 'At current selling prices'}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <span>{isAr ? 'السيولة المستردة بعروض آمنة' : 'Cash Freed (Safe Promo)'}</span>
            <Sparkles className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-2">
            {formatCurrency(totals.freed, isAr)}
          </div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
            {isAr ? 'بدون بيع بأقل من التكلفة' : 'Above unit cost (+5% margin)'}
          </p>
        </div>
      </div>

      {/* Aging Buckets Strip + Charts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { id: 'all' as AgingBucket, labelAr: 'كل الرواكد', labelEn: 'All Dead Stock', count: deadRows.length, cap: deadRows.reduce((s, r) => s + r.lockedCapital, 0) },
          { id: '30_59' as AgingBucket, labelAr: 'أقل من 60 يوم', labelEn: '< 60 Days', count: bucketStats['30_59'].count, cap: bucketStats['30_59'].capital },
          { id: '60_89' as AgingBucket, labelAr: '60 - 89 يوم', labelEn: '60-89 Days', count: bucketStats['60_89'].count, cap: bucketStats['60_89'].capital },
          { id: '90_179' as AgingBucket, labelAr: '90 - 179 يوم', labelEn: '90-179 Days', count: bucketStats['90_179'].count, cap: bucketStats['90_179'].capital },
          { id: '180_plus' as AgingBucket, labelAr: '180+ يوم', labelEn: '180+ Days', count: bucketStats['180_plus'].count, cap: bucketStats['180_plus'].capital },
          { id: 'never_sold' as AgingBucket, labelAr: 'لم يُبع أبداً', labelEn: 'Never Sold', count: bucketStats.never_sold.count, cap: bucketStats.never_sold.capital },
        ].map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setBucketFilter(b.id)}
            className={`text-start p-3 rounded-2xl border transition-all ${
              bucketFilter === b.id
                ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm'
                : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-amber-400'
            }`}
          >
            <div className="text-[11px] font-extrabold">{isAr ? b.labelAr : b.labelEn}</div>
            <div className="text-lg font-black mt-0.5">{b.count}</div>
            <div className={`text-[10px] font-bold ${bucketFilter === b.id ? 'text-slate-900' : 'text-slate-500 dark:text-slate-400'}`}>
              {formatCurrency(b.cap, isAr)}
            </div>
          </button>
        ))}
      </div>

      {deadRows.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-800/90 rounded-3xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 dark:text-white mb-3">
              {isAr ? 'توزيع السيولة المجمدة حسب مدة عدم البيع' : 'Locked Capital by Unsold Duration'}
            </h3>
            <div className="h-60">
              <Bar
                data={bucketChartData}
                options={{ responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }}
              />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800/90 rounded-3xl p-5 border border-slate-200 dark:border-slate-700 shadow-sm">
            <h3 className="text-sm font-black text-slate-900 dark:text-white mb-3">
              {isAr ? 'أعلى الأقسام احتجازاً للسيولة في الرواكد' : 'Top Categories by Locked Dead Stock Capital'}
            </h3>
            <div className="h-60">
              <Bar
                data={categoryChartData}
                options={{ responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Detailed Dead Stock Table */}
      <div className="bg-white dark:bg-slate-800/95 rounded-3xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200"
            >
              <option value="all">{isAr ? 'كل الأقسام' : 'All Categories'}</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {protectedNewCount > 0 && excludeNewArrivals && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? `محمي: ${protectedNewCount} صنف جديد/واصل قريب`
                    : `Protected: ${protectedNewCount} new SKUs`}
                </span>
              </span>
            )}
          </div>

          <div className="relative min-w-[230px]">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'ابحث باسم الصنف أو الباركود...' : 'Search item or barcode...'}
              className="w-full ps-9 pe-4 py-2 text-xs font-semibold rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-900/80 text-[11px] font-extrabold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                <th className="py-3 px-3 text-start">#</th>
                <th className="py-3 px-4 text-start sticky start-0 bg-slate-50 dark:bg-slate-900 z-10">
                  {isAr ? 'الصنف وتفاصيله' : 'Item & Details'}
                </th>
                <th
                  onClick={() => toggleSort('daysSinceLastSale')}
                  className="py-3 px-3 text-start cursor-pointer hover:text-amber-600 select-none"
                >
                  <div className="inline-flex items-center gap-1">
                    <span>{isAr ? 'أيام عدم البيع / آخر بيع' : 'Unsold Days / Last Sale'}</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('currentStock')}
                  className="py-3 px-3 text-start cursor-pointer hover:text-amber-600 select-none"
                >
                  <div className="inline-flex items-center gap-1">
                    <span>{isAr ? 'الرصيد بالمخزن' : 'Stock'}</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('lastReceiptDate')}
                  className="py-3 px-3 text-start cursor-pointer hover:text-amber-600 select-none"
                >
                  <div className="inline-flex items-center gap-1">
                    <span>{isAr ? 'تاريخ الدخول / التوريدات' : 'Entry Date / Receipts'}</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('lockedCapital')}
                  className="py-3 px-3 text-start cursor-pointer hover:text-rose-600 select-none"
                >
                  <div className="inline-flex items-center gap-1">
                    <span>{isAr ? 'السيولة المجمدة (التكلفة)' : 'Locked Capital'}</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th
                  onClick={() => toggleSort('retailValue')}
                  className="py-3 px-3 text-start cursor-pointer hover:text-amber-600 select-none"
                >
                  <div className="inline-flex items-center gap-1">
                    <span>{isAr ? 'القيمة البيعية' : 'Retail Value'}</span>
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  </div>
                </th>
                <th className="py-3 px-3 text-start">{isAr ? 'التوصية والخصم الآمن' : 'Action & Safe Promo'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/60 text-xs">
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400 font-bold">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                    {isAr
                      ? `لا توجد أصناف راكدة غير مباعة منذ ${minUnsoldDays} يوم فأكثر حسب الفلاتر الحالية.`
                      : `No dead-stock items unsold for ${minUnsoldDays}+ days match your filters.`}
                  </td>
                </tr>
              ) : (
                pagedRows.map((r, idx) => {
                  const rowNum = (safePage - 1) * pageSize + idx + 1;
                  const sevClass =
                    r.bucket === '180_plus' || r.bucket === 'never_sold'
                      ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      : r.bucket === '90_179'
                      ? 'bg-orange-100 dark:bg-orange-950/70 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800'
                      : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800';
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-3 font-bold text-slate-400">{rowNum}</td>
                      <td className="py-3 px-4 sticky start-0 bg-white dark:bg-slate-800 z-10">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-black text-slate-900 dark:text-white">{r.itemName}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {r.category}
                              {r.barcode ? ` • ${r.barcode}` : ''}
                            </div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {r.neverSoldInHistory && (
                                <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[10px] font-extrabold">
                                  {isAr ? 'لم يُبع أبداً' : 'Never sold'}
                                </span>
                              )}
                              {r.isOneTimePurchase && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 text-[10px] font-bold">
                                  {isAr ? '1× اشتري مرة' : '1× Bought once'}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCardItem(r);
                              setMovementCardOpen(true);
                            }}
                            className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-extrabold border border-indigo-200 dark:border-indigo-800 shrink-0 flex items-center gap-1"
                          >
                            <Activity className="w-3 h-3" />
                            <span>{isAr ? 'حركة' : 'Card'}</span>
                          </button>
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black border ${sevClass}`}>
                          <AlertTriangle className="w-3 h-3" />
                          {r.unsoldDays} {isAr ? 'يوم' : 'd'}
                        </span>
                        <div className="text-[10px] text-slate-500 mt-1 font-mono">
                          {r.lastSaleDate
                            ? `${isAr ? 'آخر بيع:' : 'Last:'} ${r.lastSaleDate}`
                            : isAr
                            ? 'لا توجد مبيعات مسجلة'
                            : 'No sales recorded'}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-black text-slate-900 dark:text-white text-sm">
                          {r.stockUnits.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {isAr ? `مباع بالفترة: ${r.soldQty}` : `Sold in period: ${r.soldQty}`}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-[11px]">
                        <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {r.lastReceiptDate
                            ? `${isAr ? 'آخر توريد:' : 'Supply:'} ${r.lastReceiptDate}`
                            : r.productCreatedDate
                            ? `${isAr ? 'إنشاء:' : 'Created:'} ${r.productCreatedDate}`
                            : isAr
                            ? 'غير مسجل'
                            : 'Not recorded'}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {r.firstReceiptDate ? `${isAr ? 'أول توريد:' : '1st:'} ${r.firstReceiptDate}` : ''}
                          {r.receiptCount !== null && r.receiptCount > 0 ? ` • (${r.receiptCount}×)` : ''}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-black text-rose-600 dark:text-rose-400">
                          {formatCurrency(r.lockedCapital, isAr)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {isAr ? 'تكلفة الوحدة:' : 'Unit:'} {r.unitCost.toFixed(2)}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {formatCurrency(r.retailValue, isAr)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {isAr ? 'سعر البيع:' : 'Price:'} {r.unitPrice.toFixed(2)}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px]">
                            -{r.suggestedDiscountPct}%
                          </span>
                          <span className="font-black text-indigo-600 dark:text-indigo-400">
                            {r.promoPrice.toFixed(2)}
                          </span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-600 dark:text-slate-300 mt-1">
                          {isAr ? r.actionLabelAr : r.actionLabelEn}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={safePage}
          totalPages={totalPages}
          pageSize={pageSize}
          total={filteredRows.length}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
          pageSizeOptions={[10, 15, 25, 50, 100]}
        />
      </div>

      <ItemMovementCardModal
        open={movementCardOpen}
        onClose={() => setMovementCardOpen(false)}
        initialItem={selectedCardItem}
        allItems={allItems}
        extensionReady={extensionReady}
        sourceSystem={liveSnapshot?.sourceSystem}
        onCardLoaded={handleCardLoaded}
      />
    </div>
  );
};
