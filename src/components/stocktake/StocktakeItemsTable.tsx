import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Search,
  CheckCircle2,
} from 'lucide-react';
import { StocktakeComputedItem, StocktakeSession } from '../../types';
import { extractGtinFromScan } from '../../utils/gs1Parser';
import { formatCurrency } from '../../utils/currencyManager';
import { usePagination } from '../../hooks/usePagination';
import { Pagination } from '../ui/Pagination';

type SortField =
  | 'name'
  | 'code'
  | 'category'
  | 'systemStock'
  | 'countedQty'
  | 'diffQty'
  | 'diffCostValue'
  | 'diffSaleValue'
  | 'status'
  | 'locked';

type StatusFilter =
  | 'all'
  | 'uncounted'
  | 'counted'
  | 'locked'
  | 'unlocked'
  | 'surplus'
  | 'shortage'
  | 'exact'
  | 'unknown';

interface StocktakeItemsTableProps {
  session: StocktakeSession;
  computedItems: StocktakeComputedItem[];
  isAr: boolean;
  readOnly?: boolean;
  onToggleLock: (productKey: string) => void;
  onLockAllCounted: () => void;
  onSetItemTotalQty: (productKey: string, totalQty: number) => void;
}

export const StocktakeItemsTable: React.FC<StocktakeItemsTableProps> = ({
  session,
  computedItems,
  isAr,
  readOnly = false,
  onToggleLock,
  onLockAllCounted,
  onSetItemTotalQty,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showZeroIgnored, setShowZeroIgnored] = useState<boolean>(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});

  const [sortField, setSortField] = useState<SortField>('diffCostValue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const commitDraft = (
    key: string,
    rawVal: string,
    currentCountedQty: number,
    hasBeenCounted: boolean
  ) => {
    setQtyDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    const trimmed = rawVal.trim();
    if (trimmed === '') return;
    const parsed = Math.max(0, Number(trimmed));
    if (!Number.isFinite(parsed)) return;
    if (!hasBeenCounted || parsed !== currentCountedQty) {
      onSetItemTotalQty(key, parsed);
    }
  };

  const fmtMoney = (v: number) => formatCurrency(v, session.currencyCode, isAr ? 'ar' : 'en');

  const categories = useMemo(() => {
    const set = new Set<string>();
    computedItems.forEach((it) => {
      if (it.category) set.add(it.category);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [computedItems]);

  const handleHeaderSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'name' || field === 'code' || field === 'category' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 opacity-45" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-brand-600" />
    ) : (
      <ArrowDown className="w-3 h-3 text-brand-600" />
    );
  };

  const filteredAndSorted = useMemo(() => {
    const parsedSearch = searchQuery.trim() ? extractGtinFromScan(searchQuery.trim()) : null;
    const rawLower = searchQuery.trim().toLowerCase();
    const codeLower = parsedSearch ? parsedSearch.code.toLowerCase() : '';

    const list = computedItems.filter((it) => {
      if (it.status === 'zero_ignored' && !showZeroIgnored) return false;

      if (statusFilter === 'uncounted' && it.status !== 'uncounted') return false;
      if (statusFilter === 'counted' && !it.hasBeenCounted) return false;
      if (statusFilter === 'locked' && !it.locked) return false;
      if (statusFilter === 'unlocked' && (!it.hasBeenCounted || it.locked)) return false;
      if (statusFilter === 'surplus' && it.status !== 'surplus') return false;
      if (statusFilter === 'shortage' && it.status !== 'shortage') return false;
      if (statusFilter === 'exact' && it.status !== 'exact') return false;
      if (statusFilter === 'unknown' && !it.isUnknown) return false;

      if (sectionFilter !== 'all' && !(Number(it.sectionCounts[sectionFilter]) > 0)) {
        return false;
      }

      if (categoryFilter !== 'all' && it.category !== categoryFilter) return false;

      if (rawLower) {
        const hitName = it.name.toLowerCase().includes(rawLower);
        const hitCode = it.code.toLowerCase().includes(rawLower);
        const hitBc = it.barcode.toLowerCase().includes(codeLower);
        const hitGtin = Boolean(it.gtin && it.gtin.toLowerCase().includes(codeLower));
        const hitExtra = Boolean(it.extraBarcodes?.some((eb) => eb.toLowerCase().includes(codeLower)));
        if (!hitName && !hitCode && !hitBc && !hitGtin && !hitExtra) return false;
      }

      return true;
    });

    const mult = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'name':
          cmp = a.name.localeCompare(b.name);
          break;
        case 'code':
          cmp = (a.gtin || a.barcode || a.code).localeCompare(b.gtin || b.barcode || b.code);
          break;
        case 'category':
          cmp = a.category.localeCompare(b.category);
          break;
        case 'systemStock':
          cmp = a.systemStock - b.systemStock;
          break;
        case 'countedQty':
          cmp = a.countedQty - b.countedQty;
          break;
        case 'diffQty':
          cmp = a.diffQty - b.diffQty;
          break;
        case 'diffCostValue':
          cmp = Math.abs(a.diffCostValue) - Math.abs(b.diffCostValue);
          if (cmp === 0) cmp = a.diffCostValue - b.diffCostValue;
          break;
        case 'diffSaleValue':
          cmp = Math.abs(a.diffSaleValue) - Math.abs(b.diffSaleValue);
          if (cmp === 0) cmp = a.diffSaleValue - b.diffSaleValue;
          break;
        case 'status':
          cmp = a.status.localeCompare(b.status);
          break;
        case 'locked':
          cmp = Number(a.locked) - Number(b.locked);
          break;
      }
      return cmp * mult;
    });

    return list;
  }, [
    computedItems,
    showZeroIgnored,
    statusFilter,
    sectionFilter,
    categoryFilter,
    searchQuery,
    sortField,
    sortDir,
  ]);

  const { page, setPage, pageSize, setPageSize, totalPages, pageItems } = usePagination(
    filteredAndSorted,
    50
  );

  const filterPills: { id: StatusFilter; label: string }[] = [
    { id: 'all', label: isAr ? 'الكل' : 'All' },
    { id: 'uncounted', label: isAr ? 'غير معدود' : 'Uncounted' },
    { id: 'counted', label: isAr ? 'المعدود' : 'Counted' },
    { id: 'shortage', label: isAr ? 'نقص' : 'Shortage' },
    { id: 'surplus', label: isAr ? 'زيادة' : 'Surplus' },
    { id: 'exact', label: isAr ? 'مطابق' : 'Exact' },
    { id: 'locked', label: isAr ? 'مثبّت' : 'Locked' },
    { id: 'unlocked', label: isAr ? 'معدود غير مثبّت' : 'Counted Unlocked' },
    { id: 'unknown', label: isAr ? 'غير معرّف' : 'Unknown' },
  ];

  const renderStatusBadge = (it: StocktakeComputedItem) => {
    switch (it.status) {
      case 'exact':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            {isAr ? 'مطابق' : 'Exact'}
          </span>
        );
      case 'surplus':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
            {it.isUnknown ? (isAr ? 'غير معرّف (+)' : 'Unknown (+)') : isAr ? 'زيادة' : 'Surplus'}
          </span>
        );
      case 'shortage':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
            {isAr ? 'نقص' : 'Shortage'}
          </span>
        );
      case 'uncounted':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
            {isAr ? 'غير معدود' : 'Uncounted'}
          </span>
        );
      case 'zero_ignored':
        return (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
            {isAr ? 'رصيد 0 مستبعد' : 'Zero Excluded'}
          </span>
        );
    }
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 sm:p-5 shadow-xs space-y-4">
      {/* Top Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterPills.map((fp) => (
            <button
              key={fp.id}
              type="button"
              onClick={() => {
                setStatusFilter(fp.id);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition-colors ${
                statusFilter === fp.id
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {fp.label}
            </button>
          ))}
        </div>

        {!readOnly && (
        <button
          type="button"
          onClick={onLockAllCounted}
          className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-xs"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{isAr ? 'تثبيت كل الأصناف المعدودة' : 'Lock All Counted'}</span>
        </button>
        )}
      </div>

      {/* Search + Section + Category + Zero-stock toggle */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder={isAr ? 'بحث بالاسم أو الكود أو باركود GS1...' : 'Search name, code, or GS1...'}
            className="w-full ps-9 pe-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        <select
          value={sectionFilter}
          onChange={(e) => {
            setSectionFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
        >
          <option value="all">{isAr ? 'كل الأقسام والأرفف' : 'All Sections / Shelves'}</option>
          {session.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold"
        >
          <option value="all">{isAr ? 'كل الفئات' : 'All Categories'}</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showZeroIgnored}
            onChange={(e) => {
              setShowZeroIgnored(e.target.checked);
              setPage(1);
            }}
            className="rounded text-brand-600"
          />
          <span className="text-slate-600 dark:text-slate-300">
            {isAr ? 'عرض رصيد 0 المستبعد' : 'Show excluded 0-stock'}
          </span>
        </label>
      </div>

      {/* Sortable Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-start">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 bg-slate-50/70 dark:bg-slate-900/50">
              <th className="py-2.5 px-2 text-start">
                <button type="button" onClick={() => handleHeaderSort('name')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'اسم الصنف' : 'Item Name'}</span>
                  {renderSortIcon('name')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-start">
                <button type="button" onClick={() => handleHeaderSort('code')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'الباركود / الكود' : 'Barcode / Code'}</span>
                  {renderSortIcon('code')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-start">
                <button type="button" onClick={() => handleHeaderSort('category')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'الفئة' : 'Category'}</span>
                  {renderSortIcon('category')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-center">
                <button type="button" onClick={() => handleHeaderSort('systemStock')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'رصيد جوليب' : 'Juleb'}</span>
                  {renderSortIcon('systemStock')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-center">
                <button type="button" onClick={() => handleHeaderSort('countedQty')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'المعدود' : 'Counted'}</span>
                  {renderSortIcon('countedQty')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-center">
                <button type="button" onClick={() => handleHeaderSort('diffQty')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'الفرق' : 'Diff'}</span>
                  {renderSortIcon('diffQty')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-center">
                <button type="button" onClick={() => handleHeaderSort('diffCostValue')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'قيمة الفرق (شراء)' : 'Diff (Cost)'}</span>
                  {renderSortIcon('diffCostValue')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-center">
                <button type="button" onClick={() => handleHeaderSort('diffSaleValue')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'قيمة الفرق (بيع)' : 'Diff (Sale)'}</span>
                  {renderSortIcon('diffSaleValue')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-center">
                <button type="button" onClick={() => handleHeaderSort('status')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'الحالة' : 'Status'}</span>
                  {renderSortIcon('status')}
                </button>
              </th>
              <th className="py-2.5 px-2 text-center">
                <button type="button" onClick={() => handleHeaderSort('locked')} className="inline-flex items-center gap-1 font-extrabold hover:text-brand-600">
                  <span>{isAr ? 'تثبيت' : 'Lock'}</span>
                  {renderSortIcon('locked')}
                </button>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-slate-400">
                  {isAr ? 'لا توجد أصناف مطابقة للفلتر الحالي.' : 'No items match current filters.'}
                </td>
              </tr>
            ) : (
              pageItems.map((it) => {
                const activeShelvesCount = Object.values(it.sectionCounts).filter((q) => (Number(q) || 0) > 0).length;
                const draftVal = qtyDrafts[it.key];
                const inputVal =
                  draftVal !== undefined
                    ? draftVal
                    : it.hasBeenCounted
                    ? String(it.countedQty)
                    : '';
                return (
                  <tr
                    key={it.key}
                    className={
                      it.locked
                        ? 'bg-amber-50/40 dark:bg-amber-950/10'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-900/40'
                    }
                  >
                    <td className="py-2.5 px-2 max-w-[250px]">
                      <div className="font-bold text-slate-900 dark:text-white truncate">{it.name}</div>
                      {it.sectionSummaryText && (
                        <div className="text-[10px] text-brand-600 dark:text-brand-400 truncate">
                          {activeShelvesCount > 1
                            ? `${isAr ? `مجموع ${activeShelvesCount} أرفف:` : `${activeShelvesCount} shelves:`} ${it.sectionSummaryText}`
                            : it.sectionSummaryText}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 dark:text-slate-300" dir="ltr">
                      <div>{it.gtin || it.barcode || '-'}</div>
                      {it.code && <div className="text-[10px] text-slate-400">{it.code}</div>}
                    </td>
                    <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300">{it.category}</td>
                    <td className={`py-2.5 px-2 text-center font-bold ${it.systemStock < 0 ? 'text-rose-600' : ''}`}>
                      {it.systemStock}
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      {readOnly || it.locked ? (
                        <span className="font-black text-slate-900 dark:text-white">
                          {it.hasBeenCounted ? it.countedQty : '-'}
                        </span>
                      ) : (
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={inputVal}
                          placeholder="0"
                          onChange={(e) =>
                            setQtyDrafts((prev) => ({ ...prev, [it.key]: e.target.value }))
                          }
                          onBlur={(e) =>
                            commitDraft(it.key, e.target.value, it.countedQty, it.hasBeenCounted)
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            } else if (e.key === 'Escape') {
                              setQtyDrafts((prev) => {
                                const next = { ...prev };
                                delete next[it.key];
                                return next;
                              });
                              e.currentTarget.blur();
                            }
                          }}
                          className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-center font-black focus:outline-none focus:ring-2 focus:ring-brand-500"
                          title={
                            isAr
                              ? 'تعديل الكمية الكلية للصنف (يستبدل مجموع الأرفف)'
                              : 'Edit total item quantity (replaces shelf total)'
                          }
                        />
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center font-black">
                      {it.hasBeenCounted ? (
                        <span
                          className={
                            it.diffQty > 0
                              ? 'text-sky-600'
                              : it.diffQty < 0
                              ? 'text-rose-600'
                              : 'text-emerald-600'
                          }
                        >
                          {it.diffQty > 0 ? `+${it.diffQty}` : it.diffQty}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold">
                      {it.hasBeenCounted && it.diffCostValue !== 0 ? (
                        <span className={it.diffCostValue > 0 ? 'text-sky-600' : 'text-rose-600'}>
                          {it.diffCostValue > 0 ? `+${fmtMoney(it.diffCostValue)}` : fmtMoney(it.diffCostValue)}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold">
                      {it.hasBeenCounted && it.diffSaleValue !== 0 ? (
                        <span className={it.diffSaleValue > 0 ? 'text-sky-600' : 'text-rose-600'}>
                          {it.diffSaleValue > 0 ? `+${fmtMoney(it.diffSaleValue)}` : fmtMoney(it.diffSaleValue)}
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center">{renderStatusBadge(it)}</td>
                    <td className="py-2.5 px-2 text-center">
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => onToggleLock(it.key)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-extrabold border disabled:opacity-50 ${
                          it.locked
                            ? 'bg-amber-500 text-white border-amber-500'
                            : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
                        }`}
                      >
                        {it.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <Pagination
        page={page}
        totalPages={totalPages}
        pageSize={pageSize}
        total={filteredAndSorted.length}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        pageSizeOptions={[25, 50, 100, 200]}
      />
    </div>
  );
};
