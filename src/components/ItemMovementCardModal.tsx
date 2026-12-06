import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  RefreshCw,
  Download,
  TrendingUp,
  TrendingDown,
  Package,
  Calendar,
  Activity,
  Zap,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { Bar } from 'react-chartjs-2';
import * as XLSX from 'xlsx';
import { useI18n } from '../locales/i18nContext';
import {
  ItemMovementCardData,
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
}

export const ItemMovementCardModal: React.FC<ItemMovementCardModalProps> = ({
  open,
  onClose,
  initialItem,
  allItems,
  extensionReady,
}) => {
  const { language } = useI18n();
  const isAr = language === 'ar';

  const [selectedItem, setSelectedItem] = useState<ProductAnalyticsItem | null>(initialItem);
  const [searchQuery, setSearchQuery] = useState<string>(initialItem?.itemName || '');
  const [daysBack, setDaysBack] = useState<number>(180);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cardData, setCardData] = useState<ItemMovementCardData | null>(null);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);

  useEffect(() => {
    if (!open) return;
    setSelectedItem(initialItem);
    setSearchQuery(initialItem?.itemName || '');
    setPage(1);
    if (initialItem) {
      loadCard(initialItem, daysBack);
    } else {
      setCardData(null);
      setErrorMsg(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialItem]);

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
      fallbackItem: item,
    });
    setLoading(false);
    if (res.ok && res.card) {
      setCardData(res.card);
    } else {
      setCardData(null);
      setErrorMsg(res.error || (isAr ? 'تعذّر جلب حركة الصنف' : 'Failed to load item movement'));
    }
  };

  const entries = cardData?.entries || [];
  const totalPages = Math.max(1, Math.ceil(entries.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedEntries = entries.slice((safePage - 1) * pageSize, safePage * pageSize);

  const chartData = useMemo(() => {
    const series = (cardData?.dailySeries || []).slice(-45);
    return {
      labels: series.map((d) => d.date),
      datasets: [
        {
          label: isAr ? 'وارد للمخزن (+)' : 'Incoming (+)',
          data: series.map((d) => d.qtyIn),
          backgroundColor: 'rgba(16, 185, 129, 0.85)',
          borderRadius: 6,
        },
        {
          label: isAr ? 'صادر / مبيعات (-)' : 'Outgoing / Sales (-)',
          data: series.map((d) => d.qtyOut),
          backgroundColor: 'rgba(245, 158, 11, 0.85)',
          borderRadius: 6,
        },
      ],
    };
  }, [cardData, isAr]);

  if (!open) return null;

  const handleExportCardExcel = () => {
    if (!cardData) return;
    const rows = cardData.entries.map((e, i) => ({
      [isAr ? 'م' : '#']: i + 1,
      [isAr ? 'التاريخ والوقت' : 'Date & Time']: e.dateTime || e.date,
      [isAr ? 'نوع الحركة' : 'Movement Type']: e.kindLabel,
      [isAr ? 'المرجع / الفاتورة' : 'Reference']: e.reference || '-',
      [isAr ? 'الجهة / الموقع' : 'Source / Destination']: e.counterparty || '-',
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
                {isAr ? 'كارت حركة صنف معين (الوارد والصادر والرصيد)' : 'Single Item Movement Card (Ledger)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {cardData
                  ? `${cardData.productName}${cardData.barcode ? ` • ${cardData.barcode}` : ''}`
                  : isAr
                  ? 'ابحث باسم الصنف أو الباركود لعرض السجل التفصيلي لحركته اليومية'
                  : 'Search by item name or barcode to inspect full movement history'}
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

            {cardData && cardData.entries.length > 0 && (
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
              {/* Source Badge + Summary KPIs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border ${
                    cardData.source === 'juleb_live'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {cardData.source === 'juleb_live'
                      ? isAr
                        ? 'بيانات حركة مخزنية مباشرة من جوليب (شراء + تحويلات + مبيعات + رصيد)'
                        : 'Live Juleb Stock Ledger (Purchases + Transfers + Sales)'
                      : isAr
                      ? 'من المبيعات اليومية المحفوظة (افتح جوليب لسحب الوارد والتحويلات المباشرة)'
                      : 'From cached daily sales (open Juleb for live receipts & transfers)'}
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
                    <span>{isAr ? 'إجمالي الوارد (+)' : 'Total In (+)'}</span>
                  </div>
                  <div className="text-lg font-black text-emerald-700 dark:text-emerald-300 mt-1">
                    +{cardData.totalIn.toLocaleString()}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>{isAr ? 'إجمالي الصادر (-)' : 'Total Out (-)'}</span>
                  </div>
                  <div className="text-lg font-black text-amber-700 dark:text-amber-300 mt-1">
                    -{cardData.totalOut.toLocaleString()}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                    <Calendar className="w-3.5 h-3.5 text-indigo-500" />
                    <span>{isAr ? 'أول دخول للفرع' : 'First Entry'}</span>
                  </div>
                  <div className="text-xs font-black text-slate-900 dark:text-white mt-1.5 font-mono">
                    {cardData.firstReceiptDate || '-'}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                    <Calendar className="w-3.5 h-3.5 text-blue-500" />
                    <span>{isAr ? 'آخر دخول / شراء' : 'Last Entry'}</span>
                  </div>
                  <div className="text-xs font-black text-slate-900 dark:text-white mt-1.5 font-mono">
                    {cardData.lastReceiptDate || '-'}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {isAr ? `مرات الشراء: ${cardData.receiptCount}` : `Receipts: ${cardData.receiptCount}`}
                  </div>
                </div>

                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-slate-500">
                    <Zap className="w-3.5 h-3.5 text-rose-500" />
                    <span>{isAr ? 'أعلى سحب بيوم' : 'Peak Day Out'}</span>
                  </div>
                  <div className="text-sm font-black text-rose-600 dark:text-rose-400 mt-1">
                    {cardData.maxSingleDayOut}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono">{cardData.maxSingleDayDate || '-'}</div>
                </div>
              </div>

              {/* Daily Chart */}
              {cardData.dailySeries && cardData.dailySeries.length > 0 && (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <h4 className="text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-3">
                    {isAr
                      ? 'توزيع حركة الصنف باليوم (الوارد مقابل الصادر / المبيعات)'
                      : 'Daily Item Movement (Incoming vs Outgoing)'}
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

              {/* Chronological Ledger Table */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-extrabold">
                      <tr>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'التاريخ والوقت' : 'Date & Time'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'نوع الحركة' : 'Type'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'المرجع' : 'Reference'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'الجهة / الموقع' : 'Party / Location'}</th>
                        <th className="py-2.5 px-3 text-center">{isAr ? 'وارد (+)' : 'In (+)'}</th>
                        <th className="py-2.5 px-3 text-center">{isAr ? 'صادر (-)' : 'Out (-)'}</th>
                        <th className="py-2.5 px-3 text-center">{isAr ? 'الرصيد' : 'Balance'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pagedEntries.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400 font-bold">
                            {isAr ? 'لا توجد حركات مسجلة في هذه الفترة.' : 'No movements found in this period.'}
                          </td>
                        </tr>
                      ) : (
                        pagedEntries.map((e, idx) => (
                          <tr key={`${e.id}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="py-2 px-3 font-mono text-[11px] whitespace-nowrap" dir="ltr">
                              {e.dateTime || e.date}
                            </td>
                            <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">
                              {e.kindLabel}
                            </td>
                            <td className="py-2 px-3 text-slate-500 font-mono text-[11px]">{e.reference || '-'}</td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{e.counterparty || '-'}</td>
                            <td className="py-2 px-3 text-center font-black text-emerald-600 dark:text-emerald-400">
                              {e.qtyIn > 0 ? `+${e.qtyIn}` : '-'}
                            </td>
                            <td className="py-2 px-3 text-center font-black text-amber-600 dark:text-amber-400">
                              {e.qtyOut > 0 ? `-${e.qtyOut}` : '-'}
                            </td>
                            <td className="py-2 px-3 text-center font-black text-slate-900 dark:text-white">
                              {e.balanceAfter}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={safePage}
                  totalPages={totalPages}
                  pageSize={pageSize}
                  total={entries.length}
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
