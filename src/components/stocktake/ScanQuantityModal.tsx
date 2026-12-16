import React, { useEffect, useRef, useState } from 'react';
import { Lock, Unlock, CheckCircle2, Layers, X, AlertTriangle, Plus, Minus, Edit3 } from 'lucide-react';
import { formatCurrency } from '../../utils/currencyManager';

export interface ScanLookupPayload {
  found: boolean;
  isUnknown: boolean;
  productKey?: string;
  productName: string;
  rawCode: string;
  parsedCode: string;
  category: string;
  salePrice: number;
  costPrice: number;
  systemStock: number;
  sectionId: string;
  sectionName: string;
  currentSectionQty: number;
  otherShelvesQty: number;
  otherShelvesSummary: string;
  sectionLocked: boolean;
  currencyCode: string;
}

interface ScanQuantityModalProps {
  lookup: ScanLookupPayload;
  isAr: boolean;
  onCommit: (params: {
    mode: 'set' | 'add';
    qty: number;
    lock: boolean;
    unlockFirst?: boolean;
    customName?: string;
  }) => void;
  onClose: () => void;
}

export const ScanQuantityModal: React.FC<ScanQuantityModalProps> = ({
  lookup,
  isAr,
  onCommit,
  onClose,
}) => {
  const [mode, setMode] = useState<'set' | 'add'>(
    lookup.currentSectionQty > 0 ? 'add' : 'set'
  );
  const [qtyStr, setQtyStr] = useState<string>('1');
  const canEditName = !lookup.found || lookup.isUnknown;
  const [customName, setCustomName] = useState<string>(
    lookup.found
      ? lookup.productName
      : isAr
      ? `صنف غير معرّف (${lookup.parsedCode})`
      : `Unknown Item (${lookup.parsedCode})`
  );
  const [allowUnlockEdit, setAllowUnlockEdit] = useState<boolean>(false);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const numericQty = Math.max(0, Number(qtyStr) || 0);
  const projectedShelfQty =
    mode === 'add'
      ? Math.round((lookup.currentSectionQty + numericQty) * 1000) / 1000
      : Math.round(numericQty * 1000) / 1000;
  const projectedTotalQty =
    Math.round((lookup.otherShelvesQty + projectedShelfQty) * 1000) / 1000;
  const projectedDiff =
    Math.round((projectedTotalQty - lookup.systemStock) * 1000) / 1000;
  const diffCost = Math.round(projectedDiff * lookup.costPrice * 100) / 100;
  const diffSale = Math.round(projectedDiff * lookup.salePrice * 100) / 100;

  const fmtMoney = (v: number) =>
    formatCurrency(v, lookup.currencyCode, isAr ? 'ar' : 'en');

  const isLockedBlocked = lookup.sectionLocked && !allowUnlockEdit;

  const handleSubmit = (lock: boolean) => {
    if (isLockedBlocked) return;
    onCommit({
      mode,
      qty: numericQty,
      lock,
      unlockFirst: lookup.sectionLocked && allowUnlockEdit,
      customName: canEditName ? customName.trim() : undefined,
    });
  };

  const adjustQty = (delta: number) => {
    const next = Math.max(0, Math.round((numericQty + delta) * 1000) / 1000);
    setQtyStr(String(next));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-800 rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-700 pb-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300 text-[11px] font-black">
                <Layers className="w-3 h-3" />
                <span>{lookup.sectionName}</span>
              </span>
              {canEditName && (
                <span className="px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 text-[11px] font-black">
                  {isAr ? 'صنف جديد / غير موجود في جوليب' : 'New / Not in Juleb'}
                </span>
              )}
            </div>

            {canEditName ? (
              <div className="space-y-1 pt-0.5">
                <label className="text-[11px] font-extrabold text-purple-700 dark:text-purple-300 flex items-center gap-1">
                  <Edit3 className="w-3 h-3" />
                  <span>{isAr ? 'اسم الصنف الجديد (يمكنك تعديله)' : 'New Item Name (Editable)'}</span>
                </label>
                <input
                  type="text"
                  value={customName}
                  disabled={isLockedBlocked}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={isAr ? 'اكتب اسم الصنف الجديد...' : 'Enter new item name...'}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-purple-300 dark:border-purple-700 text-sm font-black text-slate-900 dark:text-white disabled:opacity-50"
                />
              </div>
            ) : (
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                {lookup.productName}
              </h3>
            )}

            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
              {lookup.parsedCode} • {lookup.category}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Locked Warning */}
        {lookup.sectionLocked && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>
                {allowUnlockEdit
                  ? isAr
                    ? `تم السماح بتعديل كمية هذا الرف (الحالي: ${lookup.currentSectionQty})`
                    : `Editing unlocked for this shelf (current: ${lookup.currentSectionQty})`
                  : isAr
                  ? `هذا الصنف مثبّت في «${lookup.sectionName}» بكمية ${lookup.currentSectionQty}`
                  : `Locked in "${lookup.sectionName}" at qty ${lookup.currentSectionQty}`}
              </span>
            </span>
            {!allowUnlockEdit && (
              <button
                type="button"
                onClick={() => setAllowUnlockEdit(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold flex items-center gap-1"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>{isAr ? 'فك التثبيت للتعديل' : 'Unlock to Edit'}</span>
              </button>
            )}
          </div>
        )}

        {/* Mode toggle if already counted on this shelf */}
        {lookup.currentSectionQty > 0 && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('add');
                setQtyStr('1');
                setTimeout(() => {
                  inputRef.current?.focus();
                  inputRef.current?.select();
                }, 20);
              }}
              className={`py-2 rounded-lg font-extrabold transition-colors ${
                mode === 'add'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isAr
                ? `إضافة على الموجود (${lookup.currentSectionQty} +)`
                : `Add to existing (${lookup.currentSectionQty} +)`}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('set');
                setQtyStr(String(lookup.currentSectionQty));
                setTimeout(() => {
                  inputRef.current?.focus();
                  inputRef.current?.select();
                }, 20);
              }}
              className={`py-2 rounded-lg font-extrabold transition-colors ${
                mode === 'set'
                  ? 'bg-brand-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isAr ? 'تعيين عدد الرف الجديد (=)' : 'Set shelf qty (=)'}
            </button>
          </div>
        )}

        {/* Quantity Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(true);
          }}
          className="space-y-3"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLockedBlocked}
              onClick={() => adjustQty(-1)}
              className="w-11 h-12 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 font-black flex items-center justify-center disabled:opacity-40"
            >
              <Minus className="w-4 h-4" />
            </button>

            <input
              ref={inputRef}
              type="number"
              step="any"
              min={0}
              disabled={isLockedBlocked}
              value={qtyStr}
              onChange={(e) => setQtyStr(e.target.value)}
              className="flex-1 h-12 px-4 rounded-xl bg-slate-50 dark:bg-slate-900 border-2 border-brand-500 text-center text-2xl font-black text-slate-900 dark:text-white focus:outline-none disabled:opacity-50"
            />

            <button
              type="button"
              disabled={isLockedBlocked}
              onClick={() => adjustQty(1)}
              className="w-11 h-12 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 font-black flex items-center justify-center disabled:opacity-40"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs">
            {[1, 5, 10, 20].map((n) => (
              <button
                key={n}
                type="button"
                disabled={isLockedBlocked}
                onClick={() => adjustQty(n)}
                className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 font-extrabold text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                +{n}
              </button>
            ))}
          </div>

          {/* Multi-Shelf Total & Juleb Comparison */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2 text-xs">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isAr ? 'كمية هذا الرف' : 'This Shelf'}
                </div>
                <div className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                  {projectedShelfQty}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isAr ? 'أرفف أخرى' : 'Other Shelves'}
                </div>
                <div className="text-sm font-black text-brand-600 dark:text-brand-400 mt-0.5">
                  {lookup.otherShelvesQty}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800">
                <div className="text-[10px] text-brand-700 dark:text-brand-300 font-bold">
                  {isAr ? 'الإجمالي بكل الأرفف' : 'All-Shelves Total'}
                </div>
                <div className="text-sm font-black text-brand-700 dark:text-brand-200 mt-0.5">
                  {projectedTotalQty}
                </div>
              </div>
            </div>

            {lookup.otherShelvesSummary && (
              <div className="text-[11px] text-brand-700 dark:text-brand-300 font-bold bg-brand-50/60 dark:bg-brand-950/30 px-2.5 py-1.5 rounded-lg">
                {isAr ? 'تفصيل الأرفف الأخرى:' : 'Other shelves:'} {lookup.otherShelvesSummary}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-700">
              <span>
                {isAr ? 'رصيد جوليب:' : 'Juleb Stock:'}{' '}
                <strong className="text-slate-900 dark:text-white">{lookup.systemStock}</strong>
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-black ${
                  projectedDiff === 0
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                    : projectedDiff > 0
                    ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                }`}
              >
                {projectedDiff === 0
                  ? isAr ? 'مطابق تماماً (0)' : 'Exact (0)'
                  : projectedDiff > 0
                  ? `${isAr ? 'زيادة' : 'Surplus'} +${projectedDiff}`
                  : `${isAr ? 'نقص' : 'Shortage'} ${projectedDiff}`}
              </span>
            </div>

            {projectedDiff !== 0 && lookup.found && (
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {isAr ? 'قيمة الفرق بالشراء:' : 'Diff Cost:'}{' '}
                  <strong>{diffCost > 0 ? `+${fmtMoney(diffCost)}` : fmtMoney(diffCost)}</strong>
                </span>
                <span>
                  {isAr ? 'بالبيع:' : 'Sale:'}{' '}
                  <strong>{diffSale > 0 ? `+${fmtMoney(diffSale)}` : fmtMoney(diffSale)}</strong>
                </span>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={isLockedBlocked}
              className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Lock className="w-4 h-4" />
              <span>{isAr ? 'حفظ وتثبيت الكمية (Enter)' : 'Save & Lock Qty'}</span>
            </button>

            <button
              type="button"
              disabled={isLockedBlocked}
              onClick={() => handleSubmit(false)}
              className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isAr ? 'حفظ بدون تثبيت' : 'Save Only'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-extrabold"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
