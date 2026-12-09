import React, { useEffect, useMemo, useState } from 'react';
import {
  Tag,
  TrendingUp,
  AlertTriangle,
  Percent,
  Search,
  Download,
  ArrowRight,
  ArrowLeft,
  ArrowUpDown,
  Activity,
  History,
  DollarSign,
  Sliders,
  Gem,
  HelpCircle,
} from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import * as XLSX from 'xlsx';
import { useI18n } from '../locales/i18nContext';
import {
  BranchAnalyticsSnapshot,
  JulebProductSnapshot,
  PriceChangeEntry,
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

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

interface PriceAndMarginAnalysisPageProps {
  sheet: SheetData;
  liveSnapshot?: BranchAnalyticsSnapshot | null;
  extensionReady?: boolean;
  onBackToInventory?: () => void;
}

type MarginStatus = 'loss' | 'low' | 'healthy' | 'high' | 'missing';
type PriceFilter = 'all' | 'loss' | 'low' | 'high' | 'below_target' | 'missing' | 'in_stock';
type SortField = 'marginPercent' | 'unitPrice' | 'unitCost' | 'unitProfit' | 'inventoryRetailValue' | 'soldQty' | 'potentialExtraProfit';
type SubViewTab = 'audit' | 'changes';
type ChangeFilter = 'all' | 'cost_up' | 'sale_changed' | 'margin_squeeze';

interface PricedItemRow extends ProductAnalyticsItem {
  resolvedSalePrice: number;
  resolvedCostPrice: number;
  resolvedUnitProfit: number;
  resolvedMarginPct: number;
  resolvedMarkupPct: number;
  stockUnits: number;
  inventoryCostValue: number;
  inventoryRetailValue: number;
  marginStatus: MarginStatus;
  suggestedPrice: number;
  potentialExtraProfit: number;
}

export const PriceAndMarginAnalysisPage: React.FC<PriceAndMarginAnalysisPageProps> = ({
  sheet,
  liveSnapshot = null,
  extensionReady = false,
  onBackToInventory,
}) => {
  const { language, dir } = useI18n();
  const isAr = language === 'ar';

  const [subView, setSubView] = useState<SubViewTab>('audit');
  const [lowMarginThreshold, setLowMarginThreshold] = useState<number>(() => {
    try {
      return Math.max(1, Math.min(80, Number(localStorage.getItem('datasolu_price_low_margin_v1')) || 15));
    } catch {
      return 15;
    }
  });
  const [highMarginThreshold, setHighMarginThreshold] = useState<number>(30);
  const [targetMarginPct, setTargetMarginPct] = useState<number>(() => {
    try {
      return Math.max(5, Math.min(85, Number(localStorage.getItem('datasolu_price_target_margin_v1')) || 25));
    } catch {
      return 25;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('datasolu_price_low_margin_v1', String(lowMarginThreshold));
      localStorage.setItem('datasolu_price_target_margin_v1', String(targetMarginPct));
    } catch {
      // ignore
    }
  }, [lowMarginThreshold, targetMarginPct]);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<PriceFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortField>('marginPercent');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  const [changeFilter, setChangeFilter] = useState<ChangeFilter>('all');
  const [changeSearch, setChangeSearch] = useState<string>('');
  const [changePage, setChangePage] = useState<number>(1);

  const [movementCardOpen, setMovementCardOpen] = useState<boolean>(false);
  const [selectedCardItem, setSelectedCardItem] = useState<ProductAnalyticsItem | null>(null);

  useEffect(() => {
    setPage(1);
  }, [categoryFilter, statusFilter, searchQuery, sortBy, sortOrder, lowMarginThreshold, targetMarginPct]);

  useEffect(() => {
    setChangePage(1);
  }, [changeFilter, changeSearch]);

  const mapping = useMemo(() => autoDetectProductMapping(sheet.columns), [sheet.columns]);

  const snapshotProductsByName = useMemo(() => {
    const map = new Map<string, JulebProductSnapshot>();
    if (liveSnapshot && Array.isArray(liveSnapshot.products)) {
      liveSnapshot.products.forEach((p) => {
        if (p && p.name) map.set(p.name.trim().toLowerCase(), p);
      });
    }
    return map.size > 0 ? map : undefined;
  }, [liveSnapshot]);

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
        recentArrivalDays: 30,
        staleNotEnteredDays: 120,
        excludeLongNotEntered: false,
        excludeOneTimePurchase: false,
        snapshotProductsByName,
      },
      language
    );
  }, [sheet.rows, mapping, categoryFilter, liveSnapshot?.periodDays, snapshotProductsByName, language]);

  const { allItems, categories } = analysis;

  const pricedRows: PricedItemRow[] = useMemo(() => {
    return allItems.map((it) => {
      const snapProd = snapshotProductsByName?.get(it.itemName.trim().toLowerCase());
      const resolvedSalePrice =
        it.unitPrice > 0
          ? it.unitPrice
          : snapProd && snapProd.salePrice > 0
          ? snapProd.salePrice
          : 0;
      const resolvedCostPrice =
        it.unitCost > 0
          ? it.unitCost
          : snapProd && snapProd.costPrice > 0
          ? snapProd.costPrice
          : 0;

      const stockUnits = it.currentStock !== null ? Math.max(0, it.currentStock) : Math.max(0, snapProd?.onHand ?? 0);
      const resolvedUnitProfit = resolvedSalePrice > 0 && resolvedCostPrice > 0 ? resolvedSalePrice - resolvedCostPrice : 0;
      const resolvedMarginPct =
        resolvedSalePrice > 0 && resolvedCostPrice > 0
          ? ((resolvedSalePrice - resolvedCostPrice) / resolvedSalePrice) * 100
          : 0;
      const resolvedMarkupPct =
        resolvedCostPrice > 0 && resolvedSalePrice > 0
          ? ((resolvedSalePrice - resolvedCostPrice) / resolvedCostPrice) * 100
          : 0;

      let marginStatus: MarginStatus = 'healthy';
      if (resolvedSalePrice <= 0 || resolvedCostPrice <= 0) {
        marginStatus = 'missing';
      } else if (resolvedSalePrice <= resolvedCostPrice) {
        marginStatus = 'loss';
      } else if (resolvedMarginPct < lowMarginThreshold) {
        marginStatus = 'low';
      } else if (resolvedMarginPct >= highMarginThreshold) {
        marginStatus = 'high';
      }

      const suggestedPrice =
        resolvedCostPrice > 0 && targetMarginPct < 95
          ? Math.round((resolvedCostPrice / (1 - targetMarginPct / 100)) * 100) / 100
          : resolvedSalePrice;
      const exposureQty = Math.max(it.soldQty, stockUnits);
      const potentialExtraProfit =
        resolvedCostPrice > 0 && suggestedPrice > resolvedSalePrice && exposureQty > 0
          ? Math.round((suggestedPrice - resolvedSalePrice) * exposureQty * 100) / 100
          : 0;

      return {
        ...it,
        resolvedSalePrice,
        resolvedCostPrice,
        resolvedUnitProfit,
        resolvedMarginPct,
        resolvedMarkupPct,
        stockUnits,
        inventoryCostValue: stockUnits * resolvedCostPrice,
        inventoryRetailValue: stockUnits * resolvedSalePrice,
        marginStatus,
        suggestedPrice,
        potentialExtraProfit,
      };
    });
  }, [allItems, snapshotProductsByName, lowMarginThreshold, highMarginThreshold, targetMarginPct]);

  const summary = useMemo(() => {
    let lossCount = 0;
    let lowCount = 0;
    let highCount = 0;
    let missingCount = 0;
    let belowTargetCount = 0;
    let totalExtraOpportunity = 0;
    let sumStockRetail = 0;
    let sumStockCost = 0;
    let weightedRev = 0;
    let weightedCost = 0;

    pricedRows.forEach((r) => {
      if (r.marginStatus === 'loss') lossCount++;
      else if (r.marginStatus === 'low') lowCount++;
      else if (r.marginStatus === 'high') highCount++;
      else if (r.marginStatus === 'missing') missingCount++;

      if (r.resolvedCostPrice > 0 && r.resolvedSalePrice > 0 && r.resolvedMarginPct < targetMarginPct) {
        belowTargetCount++;
        totalExtraOpportunity += r.potentialExtraProfit;
      }
      sumStockRetail += r.inventoryRetailValue;
      sumStockCost += r.inventoryCostValue;
      if (r.soldQty > 0 && r.resolvedSalePrice > 0 && r.resolvedCostPrice > 0) {
        weightedRev += r.soldQty * r.resolvedSalePrice;
        weightedCost += r.soldQty * r.resolvedCostPrice;
      }
    });

    const weightedAvgMarginPct =
      weightedRev > 0
        ? ((weightedRev - weightedCost) / weightedRev) * 100
        : sumStockRetail > 0 && sumStockCost > 0
        ? ((sumStockRetail - sumStockCost) / sumStockRetail) * 100
        : 0;

    return {
      totalItems: pricedRows.length,
      lossCount,
      lowCount,
      highCount,
      missingCount,
      belowTargetCount,
      totalExtraOpportunity,
      sumStockRetail,
      sumStockCost,
      weightedAvgMarginPct,
      priceChangesCount: (liveSnapshot?.priceChanges || []).length,
    };
  }, [pricedRows, targetMarginPct, liveSnapshot?.priceChanges]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pricedRows
      .filter((r) => {
        if (statusFilter === 'loss' && r.marginStatus !== 'loss') return false;
        if (statusFilter === 'low' && r.marginStatus !== 'low') return false;
        if (statusFilter === 'high' && r.marginStatus !== 'high') return false;
        if (statusFilter === 'missing' && r.marginStatus !== 'missing') return false;
        if (statusFilter === 'below_target' && (r.marginStatus === 'missing' || r.resolvedMarginPct >= targetMarginPct)) return false;
        if (statusFilter === 'in_stock' && r.stockUnits <= 0) return false;
        if (q) {
          const hit =
            r.itemName.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q) ||
            (r.barcode && r.barcode.toLowerCase().includes(q)) ||
            (r.defaultCode && r.defaultCode.toLowerCase().includes(q));
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        let va = 0;
        let vb = 0;
        if (sortBy === 'marginPercent') {
          va = a.marginStatus === 'missing' ? 99999 : a.resolvedMarginPct;
          vb = b.marginStatus === 'missing' ? 99999 : b.resolvedMarginPct;
        } else if (sortBy === 'unitPrice') {
          va = a.resolvedSalePrice;
          vb = b.resolvedSalePrice;
        } else if (sortBy === 'unitCost') {
          va = a.resolvedCostPrice;
          vb = b.resolvedCostPrice;
        } else if (sortBy === 'unitProfit') {
          va = a.resolvedUnitProfit;
          vb = b.resolvedUnitProfit;
        } else if (sortBy === 'inventoryRetailValue') {
          va = a.inventoryRetailValue;
          vb = b.inventoryRetailValue;
        } else if (sortBy === 'soldQty') {
          va = a.soldQty;
          vb = b.soldQty;
        } else {
          va = a.potentialExtraProfit;
          vb = b.potentialExtraProfit;
        }
        return sortOrder === 'asc' ? va - vb : vb - va;
      });
  }, [pricedRows, statusFilter, searchQuery, sortBy, sortOrder, targetMarginPct]);

  // Price Change History List (populated mainly from E-Stock SQL)
  const filteredChanges = useMemo(() => {
    const raw: PriceChangeEntry[] = liveSnapshot?.priceChanges || [];
    const q = changeSearch.trim().toLowerCase();
    return raw.filter((c) => {
      if (changeFilter === 'cost_up' && !(c.costChangePct !== null && c.costChangePct !== undefined && c.costChangePct > 0)) {
        return false;
      }
      if (changeFilter === 'sale_changed' && c.oldSalePrice == null && c.newSalePrice == null) {
        return false;
      }
      if (changeFilter === 'margin_squeeze') {
        const cUp = (c.costChangePct ?? 0) > 0;
        const sUp = (c.saleChangePct ?? 0) > 0;
        if (!(cUp && (!sUp || (c.costChangePct ?? 0) > (c.saleChangePct ?? 0)))) return false;
      }
      if (q) {
        const hit =
          (c.productName || '').toLowerCase().includes(q) ||
          (c.code || '').toLowerCase().includes(q) ||
          (c.barcode || '').toLowerCase().includes(q) ||
          (c.category || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [liveSnapshot?.priceChanges, changeFilter, changeSearch]);

  // Charts Data
  const marginDistChart = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0];
    pricedRows.forEach((r) => {
      if (r.marginStatus === 'missing') return;
      const m = r.resolvedMarginPct;
      if (m <= 0) counts[0]++;
      else if (m < 10) counts[1]++;
      else if (m < 20) counts[2]++;
      else if (m < 30) counts[3]++;
      else if (m < 45) counts[4]++;
      else counts[5]++;
    });
    return {
      labels: isAr
        ? ['≤ 0% (خسارة)', '0 - 10%', '10 - 20%', '20 - 30%', '30 - 45%', '45%+']
        : ['<= 0% Loss', '0-10%', '10-20%', '20-30%', '30-45%', '45%+'],
      datasets: [
        {
          label: isAr ? 'عدد الأصناف' : 'SKU Count',
          data: counts,
          backgroundColor: [
            'rgba(225, 29, 72, 0.85)',
            'rgba(249, 115, 22, 0.85)',
            'rgba(245, 158, 11, 0.85)',
            'rgba(59, 130, 246, 0.85)',
            'rgba(16, 185, 129, 0.85)',
            'rgba(139, 92, 246, 0.85)',
          ],
          borderRadius: 8,
        },
      ],
    };
  }, [pricedRows, isAr]);

  const categoryMarginChart = useMemo(() => {
    const map = new Map<string, { retail: number; cost: number; count: number }>();
    pricedRows.forEach((r) => {
      if (r.marginStatus === 'missing') return;
      const prev = map.get(r.category) || { retail: 0, cost: 0, count: 0 };
      const wt = Math.max(1, r.stockUnits + r.soldQty);
      prev.retail += r.resolvedSalePrice * wt;
      prev.cost += r.resolvedCostPrice * wt;
      prev.count++;
      map.set(r.category, prev);
    });
    const top = Array.from(map.entries())
      .filter(([, v]) => v.retail > 0)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 8);
    return {
      labels: top.map(([k]) => (k.length > 18 ? k.slice(0, 18) + '...' : k)),
      datasets: [
        {
          label: isAr ? 'متوسط هامش الربح (%)' : 'Avg Margin (%)',
          data: top.map(([, v]) => Math.round(((v.retail - v.cost) / v.retail) * 1000) / 10),
          backgroundColor: 'rgba(16, 185, 129, 0.85)',
          borderRadius: 8,
        },
      ],
    };
  }, [pricedRows, isAr]);

  const toggleSort = (col: SortField) => {
    if (sortBy === col) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortOrder(col === 'marginPercent' ? 'asc' : 'desc');
    }
  };

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const changeTotalPages = Math.max(1, Math.ceil(filteredChanges.length / pageSize));
  const safeChangePage = Math.min(changePage, changeTotalPages);
  const pagedChanges = filteredChanges.slice((safeChangePage - 1) * pageSize, safeChangePage * pageSize);

  const handleExportExcel = () => {
    if (subView === 'changes') {
      if (filteredChanges.length === 0) return;
      const rows = filteredChanges.map((c, idx) => ({
        [isAr ? 'م' : '#']: idx + 1,
        [isAr ? 'التاريخ' : 'Date']: c.changeDate,
        [isAr ? 'اسم الصنف' : 'Item Name']: c.productName,
        [isAr ? 'الكود / الباركود' : 'Code / Barcode']: c.barcode || c.code || '',
        [isAr ? 'التكلفة السابقة' : 'Old Cost']: c.oldCostPrice ?? '',
        [isAr ? 'التكلفة الجديدة' : 'New Cost']: c.newCostPrice ?? '',
        [isAr ? 'نسبة تغير التكلفة %' : 'Cost Change %']: c.costChangePct ?? '',
        [isAr ? 'سعر البيع السابق' : 'Old Sale']: c.oldSalePrice ?? '',
        [isAr ? 'سعر البيع الجديد' : 'New Sale']: c.newSalePrice ?? '',
        [isAr ? 'نسبة تغير البيع %' : 'Sale Change %']: c.saleChangePct ?? '',
        [isAr ? 'سعر البيع الحالي' : 'Current Sale']: c.currentSalePrice ?? '',
        [isAr ? 'التكلفة الحالية' : 'Current Cost']: c.currentCostPrice ?? '',
        [isAr ? 'المخزون الحالي' : 'Current Stock']: c.currentStock ?? '',
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, isAr ? 'تغيرات الأسعار' : 'Price Changes');
      XLSX.writeFile(wb, `تقرير_تغيرات_الاسعار_${new Date().toISOString().split('T')[0]}.xlsx`);
      return;
    }

    if (filteredRows.length === 0) return;
    const rows = filteredRows.map((r, idx) => ({
      [isAr ? 'م' : '#']: idx + 1,
      [isAr ? 'اسم الصنف' : 'Item Name']: r.itemName,
      [isAr ? 'كود الصنف' : 'Code']: r.defaultCode || '',
      [isAr ? 'الباركود' : 'Barcode']: r.barcode || '',
      [isAr ? 'القسم' : 'Category']: r.category,
      [isAr ? 'سعر البيع' : 'Sale Price']: Number(r.resolvedSalePrice.toFixed(2)),
      [isAr ? 'سعر التكلفة' : 'Unit Cost']: Number(r.resolvedCostPrice.toFixed(2)),
      [isAr ? 'ربح الوحدة' : 'Unit Profit']: Number(r.resolvedUnitProfit.toFixed(2)),
      [isAr ? 'هامش الربح %' : 'Margin %']: Number(r.resolvedMarginPct.toFixed(1)),
      [isAr ? 'نسبة الإضافة %' : 'Markup %']: Number(r.resolvedMarkupPct.toFixed(1)),
      [`${isAr ? 'السعر المقترح عند' : 'Target Price @'} ${targetMarginPct}%`]: Number(r.suggestedPrice.toFixed(2)),
      [isAr ? 'الرصيد الحالي' : 'Current Stock']: r.stockUnits,
      [isAr ? 'قيمة المخزون بالتكلفة' : 'Stock Cost Value']: Number(r.inventoryCostValue.toFixed(2)),
      [isAr ? 'قيمة المخزون بالبيع' : 'Stock Retail Value']: Number(r.inventoryRetailValue.toFixed(2)),
      [isAr ? 'الكمية المباعة' : 'Sold Qty']: r.soldQty,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, isAr ? 'تحليل الأسعار والهوامش' : 'Prices & Margins');
    XLSX.writeFile(wb, `تحليل_الاسعار_والهوامش_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-white dark:bg-slate-800/95 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-700 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-600/20">
              <Tag className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                  {isAr
                    ? 'تحليل الأسعار وهوامش الربح وسجل التغييرات'
                    : 'Pricing, Margin Audit & Price Change Intelligence'}
                </h2>
                {liveSnapshot?.sourceSystem === 'estock' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    E-Stock SQL Live
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'كشف الأصناف المباعة بخسارة أو بهامش ضعيف، محاكاة السعر المقترح للوصول للهامش المستهدف، وتتبع تغيّرات أسعار الشراء والبيع.'
                  : 'Spot below-cost & low-margin SKUs, simulate target pricing, and inspect supplier cost / retail price changes.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onBackToInventory && (
              <button
                type="button"
                onClick={onBackToInventory}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center gap-1.5"
              >
                {dir === 'rtl' ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
                <span>{isAr ? 'العودة لتحليل الأصناف' : 'Back to Inventory'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
            >
              <Download className="w-4 h-4" />
              <span>{isAr ? 'تصدير Excel' : 'Export Excel'}</span>
            </button>
          </div>
        </div>

        {/* Interactive Margin Thresholds & Simulator Bar */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 text-xs">
              <Sliders className="w-4 h-4 text-brand-500" />
              <span className="font-extrabold text-slate-700 dark:text-slate-200">
                {isAr ? 'حد الهامش الضعيف (%):' : 'Low Margin < (%):'}
              </span>
              <input
                type="number"
                min={1}
                max={80}
                value={lowMarginThreshold}
                onChange={(e) => setLowMarginThreshold(Math.max(1, Math.min(80, Number(e.target.value) || 15)))}
                className="w-16 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-center font-black text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center gap-2 text-xs">
              <Percent className="w-4 h-4 text-emerald-500" />
              <span className="font-extrabold text-slate-700 dark:text-slate-200">
                {isAr ? 'الهامش المستهدف للمحاكاة (%):' : 'Target Margin (%):'}
              </span>
              <input
                type="number"
                min={5}
                max={85}
                value={targetMarginPct}
                onChange={(e) => setTargetMarginPct(Math.max(5, Math.min(85, Number(e.target.value) || 25)))}
                className="w-16 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-center font-black text-emerald-700 dark:text-emerald-300"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="px-3 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-extrabold">
              {isAr
                ? `${summary.belowTargetCount} صنف دون المستهدف (${targetMarginPct}%) • ربح إضافي محتمل: ${formatCurrency(summary.totalExtraOpportunity, isAr)}`
                : `${summary.belowTargetCount} SKUs below ${targetMarginPct}% • Potential uplift: ${formatCurrency(summary.totalExtraOpportunity, isAr)}`}
            </span>
          </div>
        </div>
      </div>

      {/* 6 Executive KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>{isAr ? 'متوسط هامش الربح المرجح' : 'Weighted Avg Margin'}</span>
            <Percent className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 text-xl font-black text-emerald-600 dark:text-emerald-400">
            {summary.weightedAvgMarginPct.toFixed(1)}%
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {isAr ? `من إجمالي ${summary.totalItems} صنف` : `Across ${summary.totalItems} SKUs`}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
          <div className="flex items-center justify-between text-[11px] font-bold text-rose-700 dark:text-rose-300">
            <span>{isAr ? 'بيع بخسارة / ≤ التكلفة' : 'Loss / Below Cost'}</span>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-1.5 text-xl font-black text-rose-700 dark:text-rose-300">
            {summary.lossCount}
          </div>
          <p className="text-[11px] text-rose-600/80 dark:text-rose-400 mt-0.5">
            {isAr ? 'يتطلب مراجعة فورية' : 'Immediate review'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-700 dark:text-amber-300">
            <span>{isAr ? `هامش ضعيف (<${lowMarginThreshold}%)` : `Low Margin (<${lowMarginThreshold}%)`}</span>
            <TrendingUp className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-xl font-black text-amber-700 dark:text-amber-300">
            {summary.lowCount}
          </div>
          <p className="text-[11px] text-amber-600/80 dark:text-amber-400 mt-0.5">
            {isAr ? 'أصناف تحتاج تحسين تسعير' : 'Low profit contribution'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
          <div className="flex items-center justify-between text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <span>{isAr ? `هامش مرتفع (≥${highMarginThreshold}%)` : `High Margin (>=${highMarginThreshold}%)`}</span>
            <Gem className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-xl font-black text-emerald-700 dark:text-emerald-300">
            {summary.highCount}
          </div>
          <p className="text-[11px] text-emerald-600/80 dark:text-emerald-400 mt-0.5">
            {isAr ? 'الأعلى ربحية للصيدلية' : 'Top margin contributors'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
          <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
            <span>{isAr ? 'تغيّرات الأسعار المرصودة' : 'Price Changes'}</span>
            <History className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-1.5 text-xl font-black text-indigo-700 dark:text-indigo-300">
            {summary.priceChangesCount}
          </div>
          <p className="text-[11px] text-indigo-600/80 dark:text-indigo-400 mt-0.5">
            {isAr ? 'من فواتير الشراء والبيع' : 'Purchase & POS history'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
            <span>{isAr ? 'قيمة المخزون (بيع / تكلفة)' : 'Stock Value (Retail/Cost)'}</span>
            <DollarSign className="w-4 h-4 text-brand-500" />
          </div>
          <div className="mt-1.5 text-sm font-black text-slate-900 dark:text-white truncate">
            {formatCurrency(summary.sumStockRetail, isAr)}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
            {isAr ? `التكلفة: ${formatCurrency(summary.sumStockCost, isAr)}` : `Cost: ${formatCurrency(summary.sumStockCost, isAr)}`}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-3xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
          <h3 className="text-sm font-black text-slate-900 dark:text-white mb-4">
            {isAr ? 'توزيع الأصناف حسب شرائح هامش الربح (%)' : 'SKU Distribution by Profit Margin Bucket'}
          </h3>
          <div className="h-64">
            <Bar
              data={marginDistChart}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
              }}
            />
          </div>
        </div>

        <div className="rounded-3xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
          <h3 className="text-sm font-black text-slate-900 dark:text-white mb-4">
            {isAr ? 'متوسط هامش الربح حسب القسم / الفئة (%)' : 'Average Profit Margin by Category (%)'}
          </h3>
          <div className="h-64">
            <Bar
              data={categoryMarginChart}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
              }}
            />
          </div>
        </div>
      </div>

      {/* Main Content Card: Sub-view Switcher */}
      <div className="rounded-3xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubView('audit')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                subView === 'audit'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              🏷️ {isAr ? `تدقيق الأسعار والهوامش (${filteredRows.length})` : `Price & Margin Audit (${filteredRows.length})`}
            </button>
            <button
              type="button"
              onClick={() => setSubView('changes')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all ${
                subView === 'changes'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              📈 {isAr ? `سجل تغيّرات الأسعار (${summary.priceChangesCount})` : `Price Change History (${summary.priceChangesCount})`}
            </button>
          </div>
        </div>

        {subView === 'audit' && (
          <>
            {/* Quick Filters & Search */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: isAr ? 'الكل' : 'All' },
                  { id: 'loss', label: isAr ? `🚨 خسارة (${summary.lossCount})` : `Loss (${summary.lossCount})` },
                  { id: 'low', label: isAr ? `⚠️ هامش ضعيف (${summary.lowCount})` : `Low (${summary.lowCount})` },
                  { id: 'below_target', label: isAr ? `📉 دون المستهدف (${summary.belowTargetCount})` : `Below Target` },
                  { id: 'high', label: isAr ? `💎 هامش مرتفع (${summary.highCount})` : `High Margin` },
                  { id: 'missing', label: isAr ? `❓ بدون سعر/تكلفة (${summary.missingCount})` : `Missing (${summary.missingCount})` },
                  { id: 'in_stock', label: isAr ? '📦 متوفر بالمخزن فقط' : 'In Stock Only' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id as PriceFilter)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all ${
                      statusFilter === f.id
                        ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100"
                >
                  <option value="all">{isAr ? 'جميع الأقسام' : 'All Categories'}</option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isAr ? 'بحث بالاسم أو الباركود...' : 'Search item or barcode...'}
                    className="ps-8 pe-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white w-52"
                  />
                </div>
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-xs text-start border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-black">
                  <tr>
                    <th className="p-3 text-start">{isAr ? 'الصنف / الباركود' : 'Item / Barcode'}</th>
                    <th className="p-3 text-start">{isAr ? 'القسم' : 'Category'}</th>
                    <th className="p-3 text-center cursor-pointer hover:text-brand-600" onClick={() => toggleSort('unitCost')}>
                      <span className="inline-flex items-center gap-1">
                        {isAr ? 'سعر التكلفة' : 'Cost'} <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th className="p-3 text-center cursor-pointer hover:text-brand-600" onClick={() => toggleSort('unitPrice')}>
                      <span className="inline-flex items-center gap-1">
                        {isAr ? 'سعر البيع' : 'Sale Price'} <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th className="p-3 text-center cursor-pointer hover:text-brand-600" onClick={() => toggleSort('unitProfit')}>
                      <span className="inline-flex items-center gap-1">
                        {isAr ? 'ربح الوحدة' : 'Unit Profit'} <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th className="p-3 text-center cursor-pointer hover:text-brand-600" onClick={() => toggleSort('marginPercent')}>
                      <span className="inline-flex items-center gap-1">
                        {isAr ? 'الهامش %' : 'Margin %'} <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th className="p-3 text-center">{isAr ? `مقترح (${targetMarginPct}%)` : `Target (${targetMarginPct}%)`}</th>
                    <th className="p-3 text-center cursor-pointer hover:text-brand-600" onClick={() => toggleSort('soldQty')}>
                      <span className="inline-flex items-center gap-1">
                        {isAr ? 'المخزون / المباع' : 'Stock / Sold'} <ArrowUpDown className="w-3 h-3" />
                      </span>
                    </th>
                    <th className="p-3 text-center">{isAr ? 'الحركة' : 'Card'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedRows.map((r) => {
                    const badgeCls =
                      r.marginStatus === 'loss'
                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                        : r.marginStatus === 'low'
                        ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                        : r.marginStatus === 'high'
                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                        : r.marginStatus === 'missing'
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-300 dark:border-slate-700'
                        : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800';

                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                        <td className="p-3">
                          <div className="font-black text-slate-900 dark:text-white">{r.itemName}</div>
                          {(r.barcode || r.defaultCode) && (
                            <div className="text-[10px] text-slate-400">
                              {r.barcode ? `Barcode: ${r.barcode}` : ''} {r.defaultCode ? `• #${r.defaultCode}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="p-3 text-slate-600 dark:text-slate-300 font-bold">{r.category}</td>
                        <td className="p-3 text-center font-bold text-slate-700 dark:text-slate-200">
                          {r.resolvedCostPrice > 0 ? formatCurrency(r.resolvedCostPrice, isAr) : '—'}
                        </td>
                        <td className="p-3 text-center font-black text-slate-900 dark:text-white">
                          {r.resolvedSalePrice > 0 ? formatCurrency(r.resolvedSalePrice, isAr) : '—'}
                        </td>
                        <td
                          className={`p-3 text-center font-black ${
                            r.resolvedUnitProfit < 0
                              ? 'text-rose-600'
                              : r.resolvedUnitProfit > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-400'
                          }`}
                        >
                          {r.marginStatus === 'missing' ? '—' : formatCurrency(r.resolvedUnitProfit, isAr)}
                        </td>
                        <td className="p-3 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-lg text-[11px] font-black border ${badgeCls}`}>
                            {r.marginStatus === 'missing'
                              ? isAr
                                ? 'ناقص'
                                : 'N/A'
                              : `${r.resolvedMarginPct.toFixed(1)}%`}
                          </span>
                        </td>
                        <td className="p-3 text-center">
                          {r.resolvedCostPrice > 0 && r.suggestedPrice > r.resolvedSalePrice ? (
                            <span className="font-black text-indigo-600 dark:text-indigo-400">
                              {formatCurrency(r.suggestedPrice, isAr)}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="p-3 text-center font-bold text-slate-700 dark:text-slate-300">
                          {r.stockUnits} / <span className="text-brand-600 dark:text-brand-400">{r.soldQty}</span>
                        </td>
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCardItem(r);
                              setMovementCardOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300"
                            title={isAr ? 'فتح كارت حركة الصنف' : 'Open Item Movement Card'}
                          >
                            <Activity className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {pagedRows.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-500 font-bold">
                        {isAr ? 'لا توجد أصناف مطابقة لهذا الفلتر.' : 'No items match this filter.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <Pagination
              page={safePage}
              totalPages={totalPages}
              total={filteredRows.length}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              pageSizeOptions={[10, 15, 25, 50, 100]}
            />
          </>
        )}

        {subView === 'changes' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all', label: isAr ? 'كل التغيّرات' : 'All Changes' },
                  { id: 'cost_up', label: isAr ? '📈 ارتفاع سعر الشراء/التكلفة' : 'Cost Increases' },
                  { id: 'sale_changed', label: isAr ? '🏷️ تغيّر سعر البيع' : 'Sale Price Changes' },
                  { id: 'margin_squeeze', label: isAr ? '⚠️ ضغط على الهامش' : 'Margin Squeeze' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setChangeFilter(f.id as ChangeFilter)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all ${
                      changeFilter === f.id
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={changeSearch}
                  onChange={(e) => setChangeSearch(e.target.value)}
                  placeholder={isAr ? 'بحث في التغييرات...' : 'Search price changes...'}
                  className="ps-8 pe-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white w-52"
                />
              </div>
            </div>

            {filteredChanges.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
                <HelpCircle className="w-8 h-8 text-indigo-500 mx-auto" />
                <p className="text-sm font-black text-slate-800 dark:text-white">
                  {isAr ? 'لا توجد تغيّرات أسعار مسجلة في اللقطة الحالية' : 'No price changes recorded in current snapshot'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
                  {isAr
                    ? 'يتم رصد تغيّرات أسعار الشراء والبيع تلقائياً عند مزامنة البيانات من قاعدة بيانات E-Stock SQL عبر أداة الربط.'
                    : 'Purchase cost and selling price transitions are automatically detected when syncing from E-Stock SQL Bridge.'}
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full text-xs text-start border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-900/80 text-slate-600 dark:text-slate-300 font-black">
                      <tr>
                        <th className="p-3 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                        <th className="p-3 text-start">{isAr ? 'الصنف' : 'Item'}</th>
                        <th className="p-3 text-center">{isAr ? 'تغيّر التكلفة' : 'Cost Change'}</th>
                        <th className="p-3 text-center">{isAr ? 'تغيّر سعر البيع' : 'Sale Price Change'}</th>
                        <th className="p-3 text-center">{isAr ? 'الوضع الحالي (بيع / تكلفة)' : 'Current (Sale/Cost)'}</th>
                        <th className="p-3 text-center">{isAr ? 'المخزون' : 'Stock'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pagedChanges.map((c, idx) => (
                        <tr key={`${c.productId}-${c.changeDate}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                          <td className="p-3 font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">{c.changeDate}</td>
                          <td className="p-3">
                            <div className="font-black text-slate-900 dark:text-white">{c.productName}</div>
                            {(c.barcode || c.code) && (
                              <div className="text-[10px] text-slate-400">{c.barcode || c.code}</div>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {c.oldCostPrice != null && c.newCostPrice != null ? (
                              <div className="space-y-0.5">
                                <span className="font-bold text-slate-700 dark:text-slate-200">
                                  {c.oldCostPrice.toFixed(2)} ← {c.newCostPrice.toFixed(2)}
                                </span>
                                {c.costChangePct != null && (
                                  <div>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                        c.costChangePct > 0
                                          ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                      }`}
                                    >
                                      {c.costChangePct > 0 ? '+' : ''}
                                      {c.costChangePct}%
                                    </span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            {c.oldSalePrice != null && c.newSalePrice != null ? (
                              <div className="space-y-0.5">
                                <span className="font-bold text-slate-700 dark:text-slate-200">
                                  {c.oldSalePrice.toFixed(2)} ← {c.newSalePrice.toFixed(2)}
                                </span>
                                {c.saleChangePct != null && (
                                  <div>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                        c.saleChangePct > 0
                                          ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                                          : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                      }`}
                                    >
                                      {c.saleChangePct > 0 ? '+' : ''}
                                      {c.saleChangePct}%
                                    </span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="p-3 text-center font-bold text-slate-700 dark:text-slate-200">
                            {c.currentSalePrice != null ? formatCurrency(c.currentSalePrice, isAr) : '—'} /{' '}
                            <span className="text-slate-500">
                              {c.currentCostPrice != null ? formatCurrency(c.currentCostPrice, isAr) : '—'}
                            </span>
                          </td>
                          <td className="p-3 text-center font-bold">{c.currentStock ?? 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <Pagination
                  page={safeChangePage}
                  totalPages={changeTotalPages}
                  total={filteredChanges.length}
                  pageSize={pageSize}
                  onPageChange={setChangePage}
                  onPageSizeChange={(n) => {
                    setPageSize(n);
                    setChangePage(1);
                  }}
                  pageSizeOptions={[10, 15, 25, 50, 100]}
                />
              </>
            )}
          </>
        )}
      </div>

      {/* Item Movement Card Modal */}
      <ItemMovementCardModal
        open={movementCardOpen}
        onClose={() => setMovementCardOpen(false)}
        initialItem={selectedCardItem}
        allItems={allItems}
        extensionReady={extensionReady}
        sourceSystem={liveSnapshot?.sourceSystem}
      />
    </div>
  );
};
