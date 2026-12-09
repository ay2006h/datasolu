import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  RefreshCw,
  Download,
  TrendingUp,
  Package,
  Calendar,
  Activity,
  Zap,
  CheckCircle2,
  AlertCircle,
  Truck,
  ShoppingCart,
  ArrowLeftRight,
} from 'lucide-react';
import { Bar } from 'react-chartjs-2';
import * as XLSX from 'xlsx';
import { useI18n } from '../locales/i18nContext';
import {
  ItemMovementCardData,
  ItemMovementLedgerEntry,
  ProductAnalyticsItem,
} from '../types';
import { fetchItemMovementCard } from '../utils/localServerBridge';
import { Pagination } from './ui/Pagination';

interface ItemMovementCardModalProps {
  open: boolean;
  onClose: () => void;
  initialItem: ProductAnalyticsItem | null;
  allItems: ProductAnalyticsItem[];
  extensionReady: boolean;
  sourceSystem?: 'juleb' | 'estock' | 'excel';
  onCardLoaded?: (card: ItemMovementCardData) => void;
}

type LedgerKindFilter = 'all' | 'sales' | 'transfers' | 'purchases' | 'other';

function getEntryStyle(kind: ItemMovementLedgerEntry['kind']) {
  switch (kind) {
    case 'transfer_out':
      return {
        rowClass:
          'bg-purple-50/80 dark:bg-purple-950/35 hover:bg-purple-100/70 dark:hover:bg-purple-900/40 border-s-4 border-s-purple-500',
        badgeClass:
          'bg-purple-100 dark:bg-purple-900/70 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-700',
        outClass: 'text-purple-700 dark:text-purple-300 font-black',
        inClass: 'text-slate-400',
        icon: '🚚',
      };
    case 'transfer_in':
      return {
        rowClass:
          'bg-sky-50/70 dark:bg-sky-950/25 hover:bg-sky-100/60 dark:hover:bg-sky-900/35 border-s-4 border-s-sky-500',
        badgeClass:
          'bg-sky-100 dark:bg-sky-900/70 text-sky-800 dark:text-sky-200 border border-sky-300 dark:border-sky-700',
        outClass: 'text-slate-400',
        inClass: 'text-sky-700 dark:text-sky-300 font-black',
        icon: '📦',
      };
    case 'sale_out':
      return {
        rowClass: 'hover:bg-amber-50/40 dark:hover:bg-slate-800/60',
        badgeClass:
          'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800',
        outClass: 'text-amber-700 dark:text-amber-400 font-black',
        inClass: 'text-slate-400',
        icon: '🛒',
      };
    case 'purchase_in':
      return {
        rowClass: 'hover:bg-emerald-50/40 dark:hover:bg-slate-800/60',
        badgeClass:
          'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800',
        outClass: 'text-slate-400',
        inClass: 'text-emerald-600 dark:text-emerald-400 font-black',
        icon: '🧾',
      };
    case 'customer_return':
      return {
        rowClass: 'hover:bg-teal-50/40 dark:hover:bg-slate-800/60',
        badgeClass:
          'bg-teal-100 dark:bg-teal-950/70 text-teal-800 dark:text-teal-300 border border-teal-300 dark:border-teal-800',
        outClass: 'text-slate-400',
        inClass: 'text-teal-600 dark:text-teal-400 font-black',
        icon: '↩️',
      };
    case 'supplier_return':
      return {
        rowClass: 'hover:bg-orange-50/40 dark:hover:bg-slate-800/60',
        badgeClass:
          'bg-orange-100 dark:bg-orange-950/70 text-orange-800 dark:text-orange-300 border border-orange-300 dark:border-orange-800',
        outClass: 'text-orange-600 dark:text-orange-400 font-black',
        inClass: 'text-slate-400',
        icon: '↩️',
      };
    default:
      return {
        rowClass: 'hover:bg-slate-50 dark:hover:bg-slate-800/50',
        badgeClass:
          'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700',
        outClass: 'text-slate-600 dark:text-slate-300 font-bold',
        inClass: 'text-slate-600 dark:text-slate-300 font-bold',
        icon: '⚖️',
      };
  }
}

export const ItemMovementCardModal: React.FC<ItemMovementCardModalProps> = ({
  open,
  onClose,
  initialItem,
  allItems,
  extensionReady,
  sourceSystem,
  onCardLoaded,
}) => {
  const { language } = useI18n();
  const isAr = language === 'ar';

  const [selectedItem, setSelectedItem] = useState<ProductAnalyticsItem | null>(initialItem);
  const [searchQuery, setSearchQuery] = useState<string>(initialItem?.itemName || '');
  const [daysBack, setDaysBack] = useState<number>(180);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cardData, setCardData] = useState<ItemMovementCardData | null>(null);
  const [kindFilter, setKindFilter] = useState<LedgerKindFilter>('all');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  useEffect(() => {
    if (!open) return;
    setSelectedItem(initialItem);
    setSearchQuery(initialItem?.itemName || '');
    setKindFilter('all');
    setPage(1);
    if (initialItem) {
      loadCard(initialItem, daysBack);
    } else {
      setCardData(null);
      setErrorMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialItem]);

  useEffect(() => {
    setPage(1);
  }, [kindFilter]);

  const matchingSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allItems.slice(0, 12);
    return allItems
      .filter(
        (it) =>
          it.itemName.toLowerCase().includes(q) ||
          (it.barcode && it.barcode.toLowerCase().includes(q)) ||
          (it.defaultCode && it.defaultCode.toLowerCase().includes(q))
      )
      .slice(0, 15);
  }, [allItems, searchQuery]);

  const loadCard = async (item: ProductAnalyticsItem | null, days: number, manualQuery?: string) => {
    setLoading(true);
    setErrorMsg(null);
    setPage(1);
    const qText = manualQuery !== undefined ? manualQuery.trim() : item?.itemName || searchQuery.trim();
    const isCode = /^\d{6,14}$/.test(qText);
    const res = await fetchItemMovementCard({
      productId: item?.productId,
      productName: !isCode ? qText : item?.itemName,
      barcode: isCode ? qText : item?.barcode,
      daysBack: days,
      sourceSystem,
      fallbackItem: item,
    });
    setLoading(false);
    if (res.ok && res.card) {
      setCardData(res.card);
      if (onCardLoaded) onCardLoaded(res.card);
    } else {
      setCardData(null);
      setErrorMsg(res.error || (isAr ? 'تعذّر جلب حركة الصنف' : 'Failed to load item movement'));
    }
  };

  // Compute separated totals & daily series from entries so even older cached cards get exact breakdown
  const breakdown = useMemo(() => {
    const entries = cardData?.entries || [];
    let purchaseInTotal = 0;
    let transferInTotal = 0;
    let salesOutTotal = 0;
    let transferOutTotal = 0;
    let otherInTotal = 0;
    let otherOutTotal = 0;

    let salesCount = 0;
    let transferCount = 0;
    let purchaseCount = 0;
    let otherCount = 0;

    const dailyMap = new Map<
      string,
      {
        date: string;
        purchaseIn: number;
        transferIn: number;
        salesOut: number;
        transferOut: number;
        otherOut: number;
      }
    >();

    entries.forEach((e) => {
      const d = e.date;
      if (d && !dailyMap.has(d)) {
        dailyMap.set(d, { date: d, purchaseIn: 0, transferIn: 0, salesOut: 0, transferOut: 0, otherOut: 0 });
      }
      const dp = d ? dailyMap.get(d)! : null;

      if (e.kind === 'purchase_in') {
        purchaseInTotal += e.qtyIn;
        purchaseCount++;
        if (dp) dp.purchaseIn += e.qtyIn;
      } else if (e.kind === 'transfer_in') {
        transferInTotal += e.qtyIn;
        transferCount++;
        if (dp) dp.transferIn += e.qtyIn;
      } else if (e.kind === 'sale_out') {
        salesOutTotal += e.qtyOut;
        salesCount++;
        if (dp) dp.salesOut += e.qtyOut;
      } else if (e.kind === 'transfer_out') {
        transferOutTotal += e.qtyOut;
        transferCount++;
        if (dp) dp.transferOut += e.qtyOut;
      } else {
        otherInTotal += e.qtyIn;
        otherOutTotal += e.qtyOut;
        otherCount++;
        if (dp && e.qtyOut > 0) dp.otherOut += e.qtyOut;
      }
    });

    if (entries.length === 0 && cardData) {
      purchaseInTotal = cardData.totalPurchaseIn ?? cardData.totalIn;
      transferInTotal = cardData.totalTransferIn ?? 0;
      salesOutTotal = cardData.totalSalesOut ?? cardData.totalOut;
      transferOutTotal = cardData.totalTransferOut ?? 0;
    }

    const r3 = (v: number) => Math.round(v * 1000) / 1000;
    const sortedDaily =
      dailyMap.size > 0
        ? Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date))
        : (cardData?.dailySeries || []).map((d) => ({
            date: d.date,
            purchaseIn: d.purchaseIn ?? d.qtyIn,
            transferIn: d.transferIn ?? 0,
            salesOut: d.salesOut ?? d.qtyOut,
            transferOut: d.transferOut ?? 0,
            otherOut: d.otherOut ?? 0,
          }));

    let peakSalesDay = 0;
    let peakSalesDate: string | null = null;
    sortedDaily.forEach((d) => {
      if (d.salesOut > peakSalesDay) {
        peakSalesDay = d.salesOut;
        peakSalesDate = d.date;
      }
    });

    return {
      purchaseInTotal: r3(purchaseInTotal),
      transferInTotal: r3(transferInTotal),
      salesOutTotal: r3(salesOutTotal),
      transferOutTotal: r3(transferOutTotal),
      otherInTotal: r3(otherInTotal),
      otherOutTotal: r3(otherOutTotal),
      salesCount,
      transferCount,
      purchaseCount,
      otherCount,
      peakSalesDay: r3(peakSalesDay),
      peakSalesDate,
      sortedDaily,
    };
  }, [cardData]);

  const filteredEntries = useMemo(() => {
    const entries = cardData?.entries || [];
    if (kindFilter === 'all') return entries;
    if (kindFilter === 'sales') return entries.filter((e) => e.kind === 'sale_out');
    if (kindFilter === 'transfers') {
      return entries.filter((e) => e.kind === 'transfer_out' || e.kind === 'transfer_in');
    }
    if (kindFilter === 'purchases') return entries.filter((e) => e.kind === 'purchase_in');
    return entries.filter(
      (e) =>
        e.kind !== 'sale_out' &&
        e.kind !== 'transfer_out' &&
        e.kind !== 'transfer_in' &&
        e.kind !== 'purchase_in'
    );
  }, [cardData?.entries, kindFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedEntries = filteredEntries.slice((safePage - 1) * pageSize, safePage * pageSize);

  const chartData = useMemo(() => {
    const series = breakdown.sortedDaily.slice(-45);
    const datasets = [];
    if (series.some((d) => d.purchaseIn > 0)) {
      datasets.push({
        label: isAr ? 'توريد / شراء (+)' : 'Purchases In (+)',
        data: series.map((d) => d.purchaseIn),
        backgroundColor: 'rgba(16, 185, 129, 0.88)',
        borderRadius: 6,
      });
    }
    if (series.some((d) => d.transferIn > 0)) {
      datasets.push({
        label: isAr ? 'تحويل وارد من مخزن (+)' : 'Transfers In (+)',
        data: series.map((d) => d.transferIn),
        backgroundColor: 'rgba(14, 165, 233, 0.88)',
        borderRadius: 6,
      });
    }
    if (series.some((d) => d.salesOut > 0) || datasets.length === 0) {
      datasets.push({
        label: isAr ? 'مبيعات عملاء (-)' : 'Customer Sales (-)',
        data: series.map((d) => d.salesOut),
        backgroundColor: 'rgba(245, 158, 11, 0.9)',
        borderRadius: 6,
      });
    }
    if (series.some((d) => d.transferOut > 0)) {
      datasets.push({
        label: isAr ? 'تحويل صادر لمخزن آخر (-)' : 'Warehouse Transfers Out (-)',
        data: series.map((d) => d.transferOut),
        backgroundColor: 'rgba(139, 92, 246, 0.92)',
        borderRadius: 6,
      });
    }
    return {
      labels: series.map((d) => d.date),
      datasets,
    };
  }, [breakdown.sortedDaily, isAr]);

  if (!open) return null;

  const handleExportCardExcel = () => {
    if (!cardData) return;
    const rows = filteredEntries.map((e, i) => ({
      [isAr ? 'م' : '#']: i + 1,
      [isAr ? 'التاريخ والوقت' : 'Date & Time']: e.dateTime || e.date,
      [isAr ? 'التصنيف' : 'Category']:
        e.kind === 'transfer_out' || e.kind === 'transfer_in'
          ? isAr
            ? 'تحويل بين مخازن'
            : 'Warehouse Transfer'
          : e.kind === 'sale_out'
          ? isAr
            ? 'مبيعات'
            : 'Sales'
          : e.kind === 'purchase_in'
          ? isAr
            ? 'توريد / شراء'
            : 'Purchase Supply'
          : isAr
          ? 'أخرى'
          : 'Other',
      [isAr ? 'نوع الحركة' : 'Movement Type']: e.kindLabel,
      [isAr ? 'المرجع / الفاتورة' : 'Reference']: e.reference || '-',
      [isAr ? 'الجهة / المخزن' : 'Source / Destination']: e.counterparty || '-',
      [isAr ? 'وارد (+)' : 'In (+)']: e.qtyIn,
      [isAr ? 'صادر (-)' : 'Out (-)']: e.qtyOut,
      [isAr ? 'الرصيد بعد الحركة' : 'Balance After']: e.balanceAfter,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, isAr ? 'كارت حركة الصنف' : 'Item Movement Card');
    XLSX.writeFile(
      wb,
      `كارت_حركة_${cardData.productName.replace(/[^\w\u0600-\u06FF]+/g, '_').slice(0, 30)}.xlsx`
    );
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-brand-600 text-white flex items-center justify-center flex-shrink-0 shadow-md">
              <Activity className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                {isAr
                  ? 'كارت حركة صنف معين (التوريد والمبيعات والتحويلات)'
                  : 'Single Item Movement Card (Supply, Sales & Transfers)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {cardData
                  ? `${cardData.productName}${cardData.barcode ? ` • ${cardData.barcode}` : ''}`
                  : isAr
                  ? 'ابحث باسم الصنف أو الباركود لعرض السجل التفصيلي مع فصل التحويلات عن المبيعات'
                  : 'Search by item name or barcode to inspect separated supply, sales & transfers'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900/60">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[230px] relative">
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                {isAr ? 'اختر الصنف أو اكتب اسمه / الباركود:' : 'Search Item Name / Barcode:'}
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const exact = allItems.find(
                        (it) =>
                          it.itemName.toLowerCase() === searchQuery.trim().toLowerCase() ||
                          it.barcode === searchQuery.trim()
                      );
                      setSelectedItem(exact || null);
                      loadCard(exact || null, daysBack, searchQuery);
                    }
                  }}
                  placeholder={isAr ? 'اكتب اسم الصنف أو امسح الباركود...' : 'Item name or barcode...'}
                  className="w-full ps-9 pe-3 py-2 text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                {isAr ? 'النطاق الزمني:' : 'Period:'}
              </label>
              <select
                value={daysBack}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setDaysBack(next);
                  if (selectedItem || searchQuery.trim()) {
                    loadCard(selectedItem, next, searchQuery);
                  }
                }}
                className="px-3 py-2 text-xs font-bold rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              >
                <option value={30}>{isAr ? 'آخر 30 يوم' : 'Last 30 days'}</option>
                <option value={90}>{isAr ? 'آخر 90 يوم' : 'Last 90 days'}</option>
                <option value={180}>{isAr ? 'آخر 180 يوم' : 'Last 180 days'}</option>
                <option value={365}>{isAr ? 'آخر سنة' : 'Last 1 year'}</option>
                <option value={0}>{isAr ? 'كل الحركات' : 'All history'}</option>
              </select>
            </div>

            <button
              type="button"
              disabled={loading || (!selectedItem && !searchQuery.trim())}
              onClick={() => {
                const exact = allItems.find(
                  (it) =>
                    it.itemName.toLowerCase() === searchQuery.trim().toLowerCase() ||
                    it.barcode === searchQuery.trim()
                );
                const target = exact || selectedItem;
                loadCard(target, daysBack, searchQuery);
              }}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>
                {extensionReady
                  ? isAr
                    ? 'جلب الحركة المباشرة من جوليب'
                    : 'Fetch Live from Juleb'
                  : isAr
                  ? 'عرض الحركة'
                  : 'Show Movement'}
              </span>
            </button>

            {cardData && filteredEntries.length > 0 && (
              <button
                type="button"
                onClick={handleExportCardExcel}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'تصدير Excel' : 'Export Excel'}</span>
              </button>
            )}
          </div>

          {/* Quick Pick Suggestions */}
          {matchingSuggestions.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap">
                {isAr ? 'اختيار سريع:' : 'Quick pick:'}
              </span>
              {matchingSuggestions.slice(0, 8).map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setSelectedItem(it);
                    setSearchQuery(it.itemName);
                    loadCard(it, daysBack, it.itemName);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap transition-colors border ${
                    selectedItem?.id === it.id
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                  }`}
                >
                  {it.itemName}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {loading && (
            <div className="py-12 text-center space-y-2">
              <RefreshCw className="w-8 h-8 text-brand-500 animate-spin mx-auto" />
              <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                {isAr ? 'جاري جلب حركات الصنف التفصيلية...' : 'Loading item movement history...'}
              </p>
            </div>
          )}

          {!loading && errorMsg && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!loading && cardData && (
            <>
              {/* Source Badge + Pattern Badge */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border ${
                    cardData.source === 'juleb_live' || cardData.source === 'estock_live'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {cardData.source === 'estock_live'
                      ? isAr
                        ? 'بيانات حية مباشرة من E-Stock SQL (توريد + تحويلات + مبيعات + رصيد)'
                        : 'Live E-Stock SQL Ledger (Supply + Transfers + Sales)'
                      : cardData.source === 'juleb_live'
                      ? isAr
                        ? 'بيانات حركة مخزنية مباشرة من جوليب (توريد + تحويلات + مبيعات + رصيد)'
                        : 'Live Juleb Stock Ledger (Supply + Transfers + Sales)'
                      : isAr
                      ? 'من المبيعات اليومية المحفوظة (افتح جوليب أو أداة E-Stock لسحب التوريد والتحويلات المباشرة)'
                      : 'From cached daily sales (connect Juleb or E-Stock for live receipts & transfers)'}
                  </span>
                </span>

                {selectedItem && (
                  <span
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-extrabold ${
                      selectedItem.movementPattern === 'bulk_spike'
                        ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                        : selectedItem.movementPattern === 'regular'
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {selectedItem.movementPattern === 'bulk_spike'
                      ? isAr
                        ? `خرج دفعة كبيرة (${selectedItem.maxSingleDayQty} في ${selectedItem.maxSingleDayDate})`
                        : `Bulk Spike (${selectedItem.maxSingleDayQty})`
                      : selectedItem.movementPattern === 'regular'
                      ? isAr
                        ? `سحب منتظم (${selectedItem.activeSaleDays} يوم بيع)`
                        : `Regular (${selectedItem.activeSaleDays} active days)`
                      : isAr
                      ? 'سحب متقطع / بطيء'
                      : 'Sporadic / Slow'}
                  </span>
                )}
              </div>

              {/* 6 Summary KPIs — Explicitly Separating Sales vs Transfers */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                    <Package className="w-3.5 h-3.5 text-brand-500" />
                    <span>{isAr ? 'الرصيد الحالي' : 'On Hand'}</span>
                  </div>
                  <div className="text-lg font-black text-slate-900 dark:text-white mt-1">
                    {cardData.currentStock.toLocaleString()}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>{isAr ? 'توريد / شراء (+)' : 'Supply / Purchase (+)'}</span>
                  </div>
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-1">
                    +{breakdown.purchaseInTotal.toLocaleString()}
                  </div>
                  {breakdown.transferInTotal > 0 && (
                    <div className="text-[10px] font-bold text-sky-600 dark:text-sky-400">
                      +{breakdown.transferInTotal.toLocaleString()} {isAr ? 'تحويل وارد' : 'transfer in'}
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>{isAr ? 'مبيعات فعلية (-)' : 'Customer Sales (-)'}</span>
                  </div>
                  <div className="text-lg font-black text-amber-700 dark:text-amber-300 mt-1">
                    -{breakdown.salesOutTotal.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-amber-600/80 dark:text-amber-400">
                    {isAr ? 'بيع للعملاء فقط' : 'Retail sales only'}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-purple-50/80 dark:bg-purple-950/35 border border-purple-300 dark:border-purple-700">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-purple-700 dark:text-purple-300">
                    <Truck className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تحويل لمخزن (-)' : 'Transfer Out (-)'}</span>
                  </div>
                  <div className="text-lg font-black text-purple-700 dark:text-purple-300 mt-1">
                    {breakdown.transferOutTotal > 0 ? `-${breakdown.transferOutTotal.toLocaleString()}` : '0'}
                  </div>
                  <div className="text-[10px] font-bold text-purple-600/85 dark:text-purple-400">
                    {isAr ? 'ليست مبيعات' : 'Not counted as sales'}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                    <Calendar className="w-3.5 h-3.5 text-blue-500" />
                    <span>{isAr ? 'آخر تاريخ توريد' : 'Last Supply Date'}</span>
                  </div>
                  <div className="text-xs font-black text-slate-900 dark:text-white mt-1.5 font-mono">
                    {cardData.lastReceiptDate || '-'}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {cardData.firstReceiptDate
                      ? `${isAr ? 'أول:' : '1st:'} ${cardData.firstReceiptDate} (${cardData.receiptCount}×)`
                      : isAr
                      ? `مرات: ${cardData.receiptCount}`
                      : `Count: ${cardData.receiptCount}`}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                    <Zap className="w-3.5 h-3.5 text-rose-500" />
                    <span>{isAr ? 'أعلى مبيعات بيوم' : 'Peak Sale Day'}</span>
                  </div>
                  <div className="text-sm font-black text-rose-600 dark:text-rose-400 mt-1">
                    {breakdown.peakSalesDay > 0 ? breakdown.peakSalesDay : 0}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">
                    {breakdown.peakSalesDate || (breakdown.transferOutTotal > 0 ? (isAr ? 'بدون التحويلات' : 'Excl. transfers') : '-')}
                  </div>
                </div>
              </div>

              {/* Explicit Distinction Banner when Warehouse Transfers Exist */}
              {(breakdown.transferOutTotal > 0 || breakdown.transferInTotal > 0) && (
                <div className="p-3.5 rounded-2xl bg-purple-50/90 dark:bg-purple-950/30 border border-purple-300 dark:border-purple-700 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2.5 text-purple-900 dark:text-purple-200 font-bold">
                    <ArrowLeftRight className="w-4 h-4 text-purple-600 dark:text-purple-400 flex-shrink-0" />
                    <span>
                      {isAr
                        ? 'تنبيه تمييز الحركات: الحركات باللون البنفسجي هي «تحويلات صادرة لمخزن آخر» واللون السماوي «تحويلات واردة» ولا تُحتسب ضمن المبيعات الفعلية للعملاء (اللون البرتقالي).'
                        : 'Movement Clarity: Purple rows are Outgoing Warehouse Transfers and Sky-Blue rows are Incoming Transfers — completely separated from actual Customer Sales (Amber).'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-extrabold">
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      🛒 {isAr ? 'مبيعات:' : 'Sales:'} -{breakdown.salesOutTotal}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-purple-200 text-purple-900">
                      🚚 {isAr ? 'تحويل صادر:' : 'Transfer Out:'} -{breakdown.transferOutTotal}
                    </span>
                    {breakdown.transferInTotal > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                        📦 {isAr ? 'تحويل وارد:' : 'Transfer In:'} +{breakdown.transferInTotal}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Daily Chart with Color-Coded Transfers vs Sales */}
              {breakdown.sortedDaily.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-3">
                    {isAr
                      ? 'توزيع حركة الصنف باليوم (أخضر: توريد • سماوي: تحويل وارد • برتقالي: مبيعات عملاء • بنفسجي: تحويل لمخزن)'
                      : 'Daily Item Movement (Green: Purchase • Sky: Transfer In • Amber: Sales • Purple: Transfer Out)'}
                  </h4>
                  <div className="h-52">
                    <Bar
                      data={chartData}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        scales: { y: { beginAtZero: true } },
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Movement Type Filter Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    {
                      id: 'all' as LedgerKindFilter,
                      label: isAr ? 'كل الحركات' : 'All',
                      count: cardData.entries.length,
                      activeCls: 'bg-brand-600 text-white border-brand-600',
                    },
                    {
                      id: 'sales' as LedgerKindFilter,
                      label: isAr ? '🛒 المبيعات فقط' : '🛒 Sales Only',
                      count: breakdown.salesCount,
                      activeCls: 'bg-amber-500 text-slate-950 border-amber-500',
                    },
                    {
                      id: 'transfers' as LedgerKindFilter,
                      label: isAr ? '🚚 التحويلات بين المخازن' : '🚚 Warehouse Transfers',
                      count: breakdown.transferCount,
                      activeCls: 'bg-purple-600 text-white border-purple-600',
                    },
                    {
                      id: 'purchases' as LedgerKindFilter,
                      label: isAr ? '🧾 التوريد / الشراء' : '🧾 Purchases',
                      count: breakdown.purchaseCount,
                      activeCls: 'bg-emerald-600 text-white border-emerald-600',
                    },
                    {
                      id: 'other' as LedgerKindFilter,
                      label: isAr ? '⚖️ مرتجعات وتسويات' : '⚖️ Returns & Adj',
                      count: breakdown.otherCount,
                      activeCls: 'bg-slate-700 text-white border-slate-700',
                    },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setKindFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all flex items-center gap-1.5 ${
                        kindFilter === f.id
                          ? f.activeCls
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <span>{f.label}</span>
                      <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-black/10 dark:bg-white/10">
                        {f.count}
                      </span>
                    </button>
                  ))}
                </div>

                {/* Quick Color Legend */}
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
                  <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                    {isAr ? 'مبيعات' : 'Sales'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-purple-700 dark:text-purple-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-purple-600" />
                    {isAr ? 'تحويل صادر لمخزن' : 'Transfer Out'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />
                    {isAr ? 'تحويل وارد' : 'Transfer In'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                    {isAr ? 'توريد شراء' : 'Supply'}
                  </span>
                </div>
              </div>

              {/* Chronological Color-Coded Ledger Table */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-extrabold">
                      <tr>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'التاريخ والوقت' : 'Date & Time'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'نوع الحركة' : 'Type'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'المرجع' : 'Reference'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'الجهة / المخزن' : 'Party / Warehouse'}</th>
                        <th className="py-2.5 px-3 text-center">{isAr ? 'وارد (+)' : 'In (+)'}</th>
                        <th className="py-2.5 px-3 text-center">{isAr ? 'صادر (-)' : 'Out (-)'}</th>
                        <th className="py-2.5 px-3 text-center">{isAr ? 'الرصيد' : 'Balance'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pagedEntries.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400 font-bold">
                            {isAr ? 'لا توجد حركات مطابقة في هذه الفترة.' : 'No matching movements in this period.'}
                          </td>
                        </tr>
                      ) : (
                        pagedEntries.map((e, idx) => {
                          const st = getEntryStyle(e.kind);
                          const destLabel =
                            e.kind === 'transfer_out' && e.counterparty
                              ? `${isAr ? 'إلى مخزن:' : 'To:'} ${e.counterparty}`
                              : e.kind === 'transfer_in' && e.counterparty
                              ? `${isAr ? 'من مخزن:' : 'From:'} ${e.counterparty}`
                              : e.counterparty || '-';
                          const labelText =
                            e.kind === 'transfer_out'
                              ? isAr
                                ? 'تحويل صادر لمخزن آخر'
                                : 'Warehouse Transfer Out'
                              : e.kind === 'transfer_in'
                              ? isAr
                                ? 'تحويل وارد من مخزن'
                                : 'Warehouse Transfer In'
                              : e.kind === 'sale_out'
                              ? isAr
                                ? 'مبيعات عميل'
                                : 'Customer Sale'
                              : e.kindLabel;
                          return (
                            <tr key={`${e.id}-${idx}`} className={st.rowClass}>
                              <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap" dir="ltr">
                                {e.dateTime || e.date}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${st.badgeClass}`}
                                >
                                  <span>{st.icon}</span>
                                  <span>{labelText}</span>
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                                {e.reference || '-'}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 dark:text-slate-200 font-semibold">
                                {destLabel}
                              </td>
                              <td className={`py-2.5 px-3 text-center ${st.inClass}`}>
                                {e.qtyIn > 0 ? `+${e.qtyIn}` : '-'}
                              </td>
                              <td className={`py-2.5 px-3 text-center ${st.outClass}`}>
                                {e.qtyOut > 0 ? `-${e.qtyOut}` : '-'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-black text-slate-900 dark:text-white">
                                {e.balanceAfter}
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
                  total={filteredEntries.length}
                  onPageChange={setPage}
                  onPageSizeChange={(s) => {
                    setPageSize(s);
                    setPage(1);
                  }}
                  pageSizeOptions={[10, 15, 30, 50]}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
