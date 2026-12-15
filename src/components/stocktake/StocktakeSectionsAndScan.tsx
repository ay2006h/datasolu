import React, { useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Plus,
  Minus,
  Lock,
  Unlock,
  Search,
  Trash2,
  Edit3,
  Check,
  X,
  FolderPlus,
  Layers,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  StocktakeCatalogProduct,
  StocktakeComputedItem,
  StocktakeSession,
} from '../../types';
import { extractGtinFromScan } from '../../utils/gs1Parser';
import { formatCurrency } from '../../utils/currencyManager';
import { isSectionLocked } from '../../utils/stocktakeEngine';
import { ScanLookupPayload, ScanQuantityModal } from './ScanQuantityModal';

interface StocktakeSectionsAndScanProps {
  session: StocktakeSession;
  computedItems: StocktakeComputedItem[];
  isAr: boolean;
  readOnly?: boolean;
  onSelectSection: (sectionId: string) => void;
  onAddSection: (name: string) => void;
  onBatchAddSections: (prefix: string, start: number, count: number) => void;
  onRenameSection: (sectionId: string, newName: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onLockSection: (sectionId: string) => void;
  onLookupForModal: (
    rawCode: string,
    sectionId: string,
    knownProductKey?: string
  ) => Promise<ScanLookupPayload>;
  onCommitModalCount: (params: {
    productKey?: string;
    rawCode: string;
    parsedCode: string;
    sectionId: string;
    mode: 'set' | 'add';
    qty: number;
    lock: boolean;
    unlockFirst?: boolean;
    customName?: string;
  }) => {
    ok: boolean;
    message: string;
    blockedByLock?: boolean;
  };
  onScanBarcode: (rawCode: string, qty: number, sectionId: string) => Promise<{
    ok: boolean;
    message: string;
    blockedByLock?: boolean;
    notFound?: boolean;
    parsedCode?: string;
  }>;
  onRegisterUnknown: (parsedCode: string, qty: number, sectionId: string, customName?: string) => void;
  onCountCatalogProduct: (product: StocktakeCatalogProduct, qty: number, sectionId: string) => void;
  onSetItemSectionQty: (productKey: string, sectionId: string, qty: number) => void;
  onToggleLock: (productKey: string, sectionId?: string) => void;
}

export const StocktakeSectionsAndScan: React.FC<StocktakeSectionsAndScanProps> = ({
  session,
  computedItems,
  isAr,
  readOnly = false,
  onSelectSection,
  onAddSection,
  onBatchAddSections,
  onRenameSection,
  onDeleteSection,
  onLockSection,
  onLookupForModal,
  onCommitModalCount,
  onScanBarcode,
  onRegisterUnknown,
  onCountCatalogProduct,
  onSetItemSectionQty,
  onToggleLock,
}) => {
  const activeSec =
    session.sections.find((s) => s.id === session.activeSectionId) || session.sections[0];

  const [scanInput, setScanInput] = useState('');
  const [scanQty, setScanQty] = useState<number>(1);
  const [popupMode, setPopupMode] = useState<boolean>(true);
  const [modalLookup, setModalLookup] = useState<ScanLookupPayload | null>(null);
  const [scanningBusy, setScanningBusy] = useState<boolean>(false);
  const [lastFeedback, setLastFeedback] = useState<{
    type: 'ok' | 'warn' | 'unknown';
    text: string;
    unknownCode?: string;
  } | null>(null);

  const [manualSearch, setManualSearch] = useState('');
  const [newSectionName, setNewSectionName] = useState('');
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchPrefix, setBatchPrefix] = useState(isAr ? 'رف' : 'Shelf');
  const [batchStart, setBatchStart] = useState(1);
  const [batchCount, setBatchCount] = useState(5);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const scanInputRef = useRef<HTMLInputElement>(null);

  const fmtMoney = (v: number) => formatCurrency(v, session.currencyCode, isAr ? 'ar' : 'en');

  const sectionItems = useMemo(() => {
    if (!activeSec) return [];
    return computedItems
      .filter((it) => (Number(it.sectionCounts[activeSec.id]) || 0) > 0)
      .sort((a, b) => (b.lastCountedAt || 0) - (a.lastCountedAt || 0));
  }, [computedItems, activeSec]);

  const manualMatches = useMemo(() => {
    const q = manualSearch.trim();
    if (q.length < 2) return [];
    const parsed = extractGtinFromScan(q);
    const qLower = q.toLowerCase();
    const codeLower = parsed.code.toLowerCase();
    return session.products
      .filter((p) => {
        if (p.name.toLowerCase().includes(qLower)) return true;
        if (p.code.toLowerCase().includes(qLower)) return true;
        if (p.barcode.toLowerCase().includes(codeLower)) return true;
        if (p.gtin && p.gtin.toLowerCase().includes(codeLower)) return true;
        if (p.extraBarcodes?.some((eb) => eb.toLowerCase().includes(codeLower))) return true;
        return false;
      })
      .slice(0, 12);
  }, [manualSearch, session.products]);

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim() || !activeSec || scanningBusy) return;
    const raw = scanInput.trim();
    setScanInput('');
    setScanningBusy(true);
    try {
      if (popupMode) {
        const lookup = await onLookupForModal(raw, activeSec.id);
        setModalLookup(lookup);
      } else {
        const qtyToUse = Math.max(0.001, Number(scanQty) || 1);
        const res = await onScanBarcode(raw, qtyToUse, activeSec.id);
        if (res.ok) {
          setLastFeedback({ type: 'ok', text: res.message });
        } else if (res.blockedByLock) {
          setLastFeedback({ type: 'warn', text: res.message });
        } else if (res.notFound) {
          setLastFeedback({
            type: 'unknown',
            text: res.message,
            unknownCode: res.parsedCode || raw,
          });
        } else {
          setLastFeedback({ type: 'warn', text: res.message });
        }
      }
    } finally {
      setScanningBusy(false);
      if (!popupMode) {
        setTimeout(() => scanInputRef.current?.focus(), 30);
      }
    }
  };

  return (
    <div className="space-y-5">
      {/* Sections / Shelves Selector */}
      <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-brand-600" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              {isAr ? 'أقسام وأرفف الجرد' : 'Stocktake Shelves & Sections'}
            </h2>
          </div>

          {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newSectionName}
                onChange={(e) => setNewSectionName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newSectionName.trim()) {
                    onAddSection(newSectionName);
                    setNewSectionName('');
                  }
                }}
                placeholder={isAr ? 'اسم الرف / القسم الجديد...' : 'New shelf name...'}
                className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newSectionName.trim()) return;
                  onAddSection(newSectionName);
                  setNewSectionName('');
                }}
                className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة رف' : 'Add Shelf'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowBatchModal((v) => !v)}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1"
            >
              <FolderPlus className="w-3.5 h-3.5 text-brand-500" />
              <span>{isAr ? 'إنشاء أرفف سريعة' : 'Batch Shelves'}</span>
            </button>

            {activeSec && (
              <button
                type="button"
                onClick={() => onLockSection(activeSec.id)}
                className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/50 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-extrabold flex items-center gap-1"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isAr ? 'تثبيت أصناف هذا الرف' : 'Lock This Shelf'}</span>
              </button>
            )}
          </div>
          )}
        </div>

        {showBatchModal && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {isAr ? 'الاسم:' : 'Prefix:'}
            </span>
            <input
              type="text"
              value={batchPrefix}
              onChange={(e) => setBatchPrefix(e.target.value)}
              className="w-24 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-bold"
            />
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {isAr ? 'من رقم:' : 'From:'}
            </span>
            <input
              type="number"
              min={1}
              value={batchStart}
              onChange={(e) => setBatchStart(Math.max(1, Number(e.target.value) || 1))}
              className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-bold"
            />
            <span className="font-bold text-slate-700 dark:text-slate-200">
              {isAr ? 'العدد:' : 'Count:'}
            </span>
            <input
              type="number"
              min={1}
              max={50}
              value={batchCount}
              onChange={(e) => setBatchCount(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
              className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-bold"
            />
            <button
              type="button"
              onClick={() => {
                onBatchAddSections(batchPrefix, batchStart, batchCount);
                setShowBatchModal(false);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
            >
              {isAr ? 'إنشاء' : 'Create'}
            </button>
          </div>
        )}

        {/* Section pills */}
        <div className="flex flex-wrap items-center gap-2">
          {session.sections.map((sec) => {
            const isSelected = activeSec?.id === sec.id;
            const secCount = computedItems.filter((it) => (Number(it.sectionCounts[sec.id]) || 0) > 0).length;
            return (
              <div
                key={sec.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold transition-all ${
                  isSelected
                    ? 'bg-brand-600 text-white border-brand-600 shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-brand-400'
                }`}
              >
                {renamingId === sec.id ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="w-28 px-1.5 py-0.5 rounded bg-white text-slate-900 text-xs"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onRenameSection(sec.id, renameDraft);
                        setRenamingId(null);
                      }}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => setRenamingId(null)}>
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button type="button" onClick={() => onSelectSection(sec.id)} className="flex items-center gap-1.5">
                      <span>{sec.name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {secCount}
                      </span>
                    </button>
                    {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(sec.id);
                        setRenameDraft(sec.name);
                      }}
                      title={isAr ? 'تعديل الاسم' : 'Rename'}
                      className="opacity-70 hover:opacity-100"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    )}
                    {!readOnly && session.sections.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              isAr
                                ? `حذف قسم «${sec.name}» وإزالة كمياته؟`
                                : `Delete section "${sec.name}" and its counts?`
                            )
                          ) {
                            onDeleteSection(sec.id);
                          }
                        }}
                        title={isAr ? 'حذف القسم' : 'Delete'}
                        className="opacity-70 hover:opacity-100"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Scanner Bar + Manual Search */}
      {!readOnly && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* GS1 Barcode Scanner Input */}
        <form
          onSubmit={handleScanSubmit}
          className="rounded-2xl bg-white dark:bg-slate-800/95 border-2 border-brand-500/40 dark:border-brand-500/50 p-4 shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Barcode className="w-4 h-4 text-brand-600" />
              <span className="text-xs font-black text-slate-900 dark:text-white">
                {isAr
                  ? `فحص بالسكانر (GS1 / GTIN / EAN) ← ${activeSec?.name || ''}`
                  : `Barcode Scanner (GS1 / GTIN / EAN) -> ${activeSec?.name || ''}`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPopupMode((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
                popupMode
                  ? 'bg-brand-50 dark:bg-brand-950/60 border-brand-300 dark:border-brand-700 text-brand-700 dark:text-brand-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {popupMode
                ? isAr
                  ? 'نافذة إدخال العدد والتثبيت'
                  : 'Quantity & Lock Popup'
                : isAr
                ? 'وضع المسح السريع (+1)'
                : 'Fast Scan (+1)'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={scanInputRef}
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder={
                isAr
                  ? 'امسح باركود GS1 أو عادي أو اكتب الكود واضغط Enter...'
                  : 'Scan GS1 / barcode or type code & press Enter...'
              }
              dir="ltr"
              autoFocus
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
            {!popupMode && (
              <input
                type="number"
                step="any"
                min={0.01}
                value={scanQty}
                onChange={(e) => setScanQty(Math.max(0.01, Number(e.target.value) || 1))}
                className="w-20 px-2.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm font-black text-center"
                title={isAr ? 'الكمية' : 'Qty'}
              />
            )}
            <button
              type="submit"
              disabled={scanningBusy || !scanInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5"
            >
              {scanningBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{popupMode ? (isAr ? 'فحص' : 'Scan') : (isAr ? 'إضافة' : 'Add')}</span>
            </button>
          </div>

          {lastFeedback && (
            <div
              className={`p-2.5 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-2 border ${
                lastFeedback.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : lastFeedback.type === 'unknown'
                  ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{lastFeedback.text}</span>
              </span>
              {lastFeedback.type === 'unknown' && lastFeedback.unknownCode && activeSec && (
                <button
                  type="button"
                  onClick={() => {
                    onRegisterUnknown(lastFeedback.unknownCode!, popupMode ? 1 : scanQty, activeSec.id);
                    setLastFeedback({
                      type: 'ok',
                      text: isAr
                        ? `تم تسجيل الباركود (${lastFeedback.unknownCode}) كصنف غير معرّف في ${activeSec.name}`
                        : `Registered (${lastFeedback.unknownCode}) as unknown item in ${activeSec.name}`,
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-extrabold"
                >
                  {isAr ? '+ تسجيل كصنف غير معرّف' : '+ Register Unknown Item'}
                </button>
              )}
            </div>
          )}
        </form>

        {/* Manual Search by Name / Code / GS1 */}
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 shadow-xs space-y-2.5 relative">
          <div className="flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-500" />
            <span className="text-xs font-black text-slate-900 dark:text-white">
              {isAr ? 'بحث يدوي لإضافة صنف للرف (بالاسم أو GS1 أو الكود)' : 'Manual Item Search (Name, Code, or GS1)'}
            </span>
          </div>
          <input
            type="text"
            value={manualSearch}
            onChange={(e) => setManualSearch(e.target.value)}
            placeholder={isAr ? 'اكتب جزء من اسم الدواء أو الباركود...' : 'Type item name, code, or GTIN...'}
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500"
          />

          {manualMatches.length > 0 && activeSec && (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/60 dark:bg-slate-900/60">
              {manualMatches.map((p) => {
                const rec = session.records[p.key];
                const isLocked = isSectionLocked(rec, activeSec.id);
                return (
                  <div
                    key={p.key}
                    className="p-2.5 flex items-center justify-between gap-2 text-xs hover:bg-white dark:hover:bg-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-slate-900 dark:text-white truncate">{p.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {p.gtin || p.barcode || p.code || '-'} • {isAr ? 'جوليب:' : 'Sys:'} {p.systemStock}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (popupMode) {
                          const lookup = await onLookupForModal(
                            p.gtin || p.barcode || p.code || p.name,
                            activeSec.id,
                            p.key
                          );
                          setModalLookup(lookup);
                          setManualSearch('');
                        } else if (!isLocked) {
                          onCountCatalogProduct(p, 1, activeSec.id);
                          setManualSearch('');
                        }
                      }}
                      disabled={!popupMode && isLocked}
                      className="px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white font-extrabold flex-shrink-0"
                    >
                      {popupMode ? (isAr ? 'إدخال العدد' : 'Count') : isLocked ? (isAr ? 'مثبّت' : 'Locked') : '+1'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Items in Active Shelf */}
      <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-black text-slate-900 dark:text-white">
            {isAr
              ? `الأصناف المعدودة في «${activeSec?.name || ''}» (${sectionItems.length} صنف)`
              : `Items in "${activeSec?.name || ''}" (${sectionItems.length} SKUs)`}
          </h3>
        </div>

        {sectionItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-400">
            {isAr
              ? 'لم يتم عد أي صنف في هذا الرف بعد. ابدأ بمسح الباركود أو البحث اليدوي أعلاه أو عبر الهاتف المربوط.'
              : 'No items counted in this shelf yet. Start scanning above or via connected phone.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-2 text-start font-extrabold">{isAr ? 'الصنف' : 'Item'}</th>
                  <th className="py-2.5 px-2 text-start font-extrabold">{isAr ? 'الباركود / GTIN' : 'Barcode'}</th>
                  <th className="py-2.5 px-2 text-center font-extrabold">{isAr ? 'رصيد جوليب' : 'Juleb'}</th>
                  <th className="py-2.5 px-2 text-center font-extrabold">{isAr ? 'كمية الرف' : 'Shelf Qty'}</th>
                  <th className="py-2.5 px-2 text-center font-extrabold">{isAr ? 'إجمالي المعدود' : 'Total'}</th>
                  <th className="py-2.5 px-2 text-center font-extrabold">{isAr ? 'الفرق (شراء / بيع)' : 'Diff (Cost / Sale)'}</th>
                  <th className="py-2.5 px-2 text-center font-extrabold">{isAr ? 'تثبيت' : 'Lock'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                {sectionItems.map((it) => {
                  const secQty = activeSec ? Number(it.sectionCounts[activeSec.id]) || 0 : 0;
                  const secLocked = activeSec ? isSectionLocked(session.records[it.key], activeSec.id) : false;
                  const otherShelvesQty = Math.round((it.countedQty - secQty) * 1000) / 1000;
                  return (
                    <tr
                      key={it.key}
                      className={
                        secLocked
                          ? 'bg-amber-50/40 dark:bg-amber-950/10'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-900/40'
                      }
                    >
                      <td className="py-2.5 px-2 font-bold text-slate-900 dark:text-white max-w-[240px]">
                        <div className="truncate">{it.name}</div>
                        <div className="text-[10px] text-slate-400">{it.category}</div>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 dark:text-slate-300" dir="ltr">
                        {it.gtin || it.barcode || it.code || '-'}
                      </td>
                      <td className="py-2.5 px-2 text-center font-bold">{it.systemStock}</td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            disabled={readOnly || secLocked || !activeSec}
                            onClick={() => activeSec && onSetItemSectionQty(it.key, activeSec.id, Math.max(0, secQty - 1))}
                            className="p-1 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 disabled:opacity-40"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min={0}
                            disabled={readOnly || secLocked || !activeSec}
                            value={secQty}
                            onChange={(e) =>
                              activeSec && onSetItemSectionQty(it.key, activeSec.id, Math.max(0, Number(e.target.value) || 0))
                            }
                            className="w-16 px-1.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-center font-black disabled:opacity-60"
                          />
                          <button
                            type="button"
                            disabled={readOnly || secLocked || !activeSec}
                            onClick={() => activeSec && onSetItemSectionQty(it.key, activeSec.id, secQty + 1)}
                            className="p-1 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 disabled:opacity-40"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span className="font-black text-brand-700 dark:text-brand-300">{it.countedQty}</span>
                        {otherShelvesQty > 0 && (
                          <div className="text-[10px] text-slate-400">
                            (+{otherShelvesQty} {isAr ? 'أرفف أخرى' : 'other'})
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full font-black text-[11px] ${
                            it.diffQty === 0
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : it.diffQty > 0
                              ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {it.diffQty > 0 ? `+${it.diffQty}` : it.diffQty}
                        </span>
                        {it.diffQty !== 0 && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {fmtMoney(it.diffCostValue)} / {fmtMoney(it.diffSaleValue)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <button
                          type="button"
                          disabled={readOnly}
                          onClick={() => activeSec && onToggleLock(it.key, activeSec.id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-extrabold border disabled:opacity-50 ${
                            secLocked
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-600'
                          }`}
                        >
                          {secLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          <span>{secLocked ? (isAr ? 'مثبّت' : 'Locked') : (isAr ? 'تثبيت' : 'Lock')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalLookup && (
        <ScanQuantityModal
          lookup={modalLookup}
          isAr={isAr}
          onCommit={(commitParams) => {
            const res = onCommitModalCount({
              productKey: modalLookup.productKey,
              rawCode: modalLookup.rawCode,
              parsedCode: modalLookup.parsedCode,
              sectionId: modalLookup.sectionId,
              mode: commitParams.mode,
              qty: commitParams.qty,
              lock: commitParams.lock,
              unlockFirst: commitParams.unlockFirst,
              customName: commitParams.customName,
            });
            setLastFeedback({
              type: res.ok ? 'ok' : 'warn',
              text: res.message,
            });
            setModalLookup(null);
            setTimeout(() => scanInputRef.current?.focus(), 40);
          }}
          onClose={() => {
            setModalLookup(null);
            setTimeout(() => scanInputRef.current?.focus(), 40);
          }}
        />
      )}
    </div>
  );
};
