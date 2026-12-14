import React, { useCallback, useEffect, useState } from 'react';
import {
  Server,
  Download,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Puzzle,
  Sparkles,
  FileText,
  Printer,
  ArrowUpRight,
  Clock,
  ShieldCheck,
  Database,
  Save,
  Settings2,
  ChevronDown,
  ChevronUp,
  FileJson,
  HardDrive,
} from 'lucide-react';
import { useI18n } from '../locales/i18nContext';
import {
  BranchAnalyticsSnapshot,
  EStockBridgeStatus,
  EStockDiscoverResult,
  EStockSchemaMap,
  UnifiedServerStatus,
  UnifiedServerUpdateInfo,
} from '../types';
import {
  discoverEStockDatabase,
  EXPECTED_EXTENSION_VERSION,
  EXPECTED_SERVER_VERSION,
  fetchEStockStatus,
  getEStockSchemaExportUrl,
  restoreEStockBackup,
  saveEStockConfig,
  triggerEStockSync,
} from '../utils/localServerBridge';

interface ServerGuidePageProps {
  serverStatus: UnifiedServerStatus;
  updateInfo: UnifiedServerUpdateInfo | null;
  liveSnapshot: BranchAnalyticsSnapshot | null;
  syncPeriodDays: number;
  setSyncPeriodDays: (days: number) => void;
  syncingLive: boolean;
  onCheckConnection: () => void;
  onSyncNow: () => void;
  onSnapshotSynced?: (snapshot: BranchAnalyticsSnapshot) => void;
}

const ROLE_LABELS: Record<keyof EStockSchemaMap, { ar: string; en: string; cols: string[] }> = {
  items: {
    ar: 'جدول الأصناف (Items)',
    en: 'Items Table',
    cols: ['id', 'name', 'code', 'barcode', 'category', 'salePrice', 'costPrice', 'stock', 'createdDate'],
  },
  stock: {
    ar: 'جدول أرصدة المخزون (إن وجد منفصلاً)',
    en: 'Separate Stock Balances Table',
    cols: ['itemId', 'qty', 'storeId'],
  },
  salesHeader: {
    ar: 'رأس فواتير المبيعات (Sales Header)',
    en: 'Sales Header',
    cols: ['id', 'date', 'total', 'discount', 'cashierId', 'cashierName', 'paymentType', 'isReturn'],
  },
  salesDetails: {
    ar: 'تفاصيل أصناف المبيعات (Sales Details)',
    en: 'Sales Details',
    cols: ['invoiceId', 'itemId', 'qty', 'unitPrice', 'unitCost', 'lineTotal', 'discount'],
  },
  purchasesHeader: {
    ar: 'رأس فواتير الشراء (Purchases Header)',
    en: 'Purchases Header',
    cols: ['id', 'date', 'supplierName', 'total', 'isReturn'],
  },
  purchasesDetails: {
    ar: 'تفاصيل فواتير الشراء (Purchases Details)',
    en: 'Purchases Details',
    cols: ['invoiceId', 'itemId', 'qty', 'unitCost', 'unitSalePrice', 'lineTotal'],
  },
  users: {
    ar: 'جدول الموظفين / الكاشير (Users)',
    en: 'Cashiers / Users Table',
    cols: ['id', 'name'],
  },
  transfers: {
    ar: 'جدول التحويلات المخزنية (Transfers)',
    en: 'Warehouse Transfers Table',
    cols: ['id', 'date', 'itemId', 'qty', 'direction', 'fromStore', 'toStore', 'reference'],
  },
};

export const ServerGuidePage: React.FC<ServerGuidePageProps> = ({
  serverStatus,
  updateInfo,
  liveSnapshot,
  syncPeriodDays,
  setSyncPeriodDays,
  syncingLive,
  onCheckConnection,
  onSyncNow,
  onSnapshotSynced,
}) => {
  const { language } = useI18n();
  const isAr = language === 'ar';

  const syncedDateStr = liveSnapshot?.syncedAt
    ? new Date(liveSnapshot.syncedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')
    : null;

  // E-Stock SQL Bridge Configuration State
  const [estockStatus, setEstockStatus] = useState<(EStockBridgeStatus & { baseUrl?: string }) | null>(null);
  const [esServer, setEsServer] = useState<string>('.\\SQLEXPRESS');
  const [esAuthMode, setEsAuthMode] = useState<'windows' | 'sql'>('windows');
  const [esUsername, setEsUsername] = useState<string>('sa');
  const [esPassword, setEsPassword] = useState<string>('');
  const [esHasSavedPassword, setEsHasSavedPassword] = useState<boolean>(false);
  const [esDatabase, setEsDatabase] = useState<string>('');
  const [esBranchName, setEsBranchName] = useState<string>('فرع E-Stock');
  const [esCurrency, setEsCurrency] = useState<string>('ج.م');
  const [esAutoSyncMins, setEsAutoSyncMins] = useState<number>(15);
  const [esSchemaMap, setEsSchemaMap] = useState<EStockSchemaMap>({});
  const [discoverResult, setDiscoverResult] = useState<EStockDiscoverResult | null>(null);
  const [discovering, setDiscovering] = useState<boolean>(false);
  const [savingCfg, setSavingCfg] = useState<boolean>(false);
  const [syncingEs, setSyncingEs] = useState<boolean>(false);
  const [bakPath, setBakPath] = useState<string>('D:\\e-Stock_Backup.bak');
  const [targetDbName, setTargetDbName] = useState<string>('EStock_Analysis');
  const [restoringBak, setRestoringBak] = useState<boolean>(false);
  const [showAdvancedMapping, setShowAdvancedMapping] = useState<boolean>(false);
  const [esMsg, setEsMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadEStockBridge = useCallback(async () => {
    const st = await fetchEStockStatus();
    setEstockStatus(st);
    if (st) {
      if (st.config?.server) setEsServer(st.config.server);
      else if (st.detectedInstances?.length) setEsServer(st.detectedInstances[0]);
      if (st.config?.authMode) setEsAuthMode(st.config.authMode);
      if (st.config?.username) setEsUsername(st.config.username);
      setEsHasSavedPassword(Boolean(st.config?.hasPassword));
      if (st.config?.database) setEsDatabase(st.config.database);
      if (st.config?.branchName) setEsBranchName(st.config.branchName);
      if (st.config?.currencySymbol) setEsCurrency(st.config.currencySymbol);
      if (st.config?.autoSyncMinutes !== undefined) setEsAutoSyncMins(st.config.autoSyncMinutes);
      if (st.config?.schemaMap) setEsSchemaMap(st.config.schemaMap);
    }
  }, []);

  useEffect(() => {
    loadEStockBridge();
  }, [loadEStockBridge, serverStatus.estockBridge]);

  const handleDiscover = async (overrideDb?: string) => {
    setDiscovering(true);
    setEsMsg(null);
    try {
      const effectivePass = esPassword || (esHasSavedPassword ? '__KEEP__' : '');
      const res = await discoverEStockDatabase({
        server: esServer.trim() || '.\\SQLEXPRESS',
        authMode: esAuthMode,
        username: esAuthMode === 'sql' ? esUsername.trim() : undefined,
        password: esAuthMode === 'sql' ? effectivePass : undefined,
        database: overrideDb || undefined,
      });
      setDiscoverResult(res);
      if (res.ok) {
        if (res.selectedDatabase) setEsDatabase(res.selectedDatabase);
        if (res.suggestedMap) setEsSchemaMap(res.suggestedMap);
        if (res.detectedBranchName && (!esBranchName || esBranchName === 'فرع E-Stock')) {
          setEsBranchName(res.detectedBranchName);
        }
        if (res.detectedCurrency) {
          setEsCurrency(res.detectedCurrency);
        }
        setEsMsg({
          type: 'ok',
          text: isAr
            ? `تم الاتصال بنجاح واكتشاف قاعدة (${res.selectedDatabase})${res.isModernSoftEStock ? ' [Modern-Soft E-Stock]' : ''} — ${res.tables.length} جدول.`
            : `Connected! Selected DB (${res.selectedDatabase}) with ${res.tables.length} tables.`,
        });
      } else {
        setEsMsg({
          type: 'err',
          text: res.error || (isAr ? 'فشل الاتصال بخادم SQL Server.' : 'SQL connection failed.'),
        });
      }
    } finally {
      setDiscovering(false);
    }
  };

  const buildConfigPayload = () => ({
    server: esServer.trim() || '.\\SQLEXPRESS',
    authMode: esAuthMode,
    username: esAuthMode === 'sql' ? esUsername.trim() : '',
    password: esAuthMode === 'sql' ? esPassword || (esHasSavedPassword ? '__KEEP__' : '') : '',
    database: esDatabase.trim(),
    branchName: esBranchName.trim() || (isAr ? 'فرع E-Stock' : 'E-Stock Branch'),
    periodDays: syncPeriodDays,
    autoSyncMinutes: esAutoSyncMins,
    currencySymbol: esCurrency || 'ج.م',
    schemaMap: esSchemaMap,
  });

  const handleRestoreBak = async () => {
    if (!bakPath.trim()) {
      setEsMsg({ type: 'err', text: isAr ? 'أدخل مسار ملف النسخة الاحتياطية .bak' : 'Enter .bak file path' });
      return;
    }
    setRestoringBak(true);
    setEsMsg(null);
    try {
      const effectivePass = esPassword || (esHasSavedPassword ? '__KEEP__' : '');
      const res = await restoreEStockBackup({
        bakPath: bakPath.trim(),
        server: esServer.trim() || '.\\SQLEXPRESS',
        authMode: esAuthMode,
        username: esAuthMode === 'sql' ? esUsername.trim() : undefined,
        password: esAuthMode === 'sql' ? effectivePass : undefined,
        targetDatabase: targetDbName.trim() || 'EStock_Analysis',
        periodDays: syncPeriodDays,
        autoSync: true,
      });
      if (res.ok) {
        if (res.database) setEsDatabase(res.database);
        if (res.branchName) setEsBranchName(res.branchName);
        if (res.currencySymbol) setEsCurrency(res.currencySymbol);
        if (res.discovered) {
          setDiscoverResult(res.discovered);
          if (res.discovered.suggestedMap) setEsSchemaMap(res.discovered.suggestedMap);
        }
        if (res.snapshot && onSnapshotSynced) {
          onSnapshotSynced(res.snapshot);
        }
        await loadEStockBridge();
        setEsMsg({
          type: 'ok',
          text: isAr
            ? `✅ تم استعادة النسخة في (${res.database}) ومزامنة (${res.branchName}): ${res.productsCount ?? 0} صنف، ${res.dailySalesCount ?? 0} سجل مبيعات، ${res.priceChangesCount ?? 0} تغيّر سعر.`
            : `✅ Restored backup to (${res.database}) and synced ${res.productsCount ?? 0} SKUs, ${res.dailySalesCount ?? 0} sales, ${res.priceChangesCount ?? 0} price changes.`,
        });
      } else {
        setEsMsg({ type: 'err', text: res.error || 'Backup restore failed' });
      }
    } finally {
      setRestoringBak(false);
    }
  };

  const handleSaveEStock = async (): Promise<boolean> => {
    if (!esDatabase.trim()) {
      setEsMsg({
        type: 'err',
        text: isAr ? 'اضغط «فحص الاتصال واكتشاف الجداول» أولاً لاختيار قاعدة البيانات.' : 'Discover database first.',
      });
      return false;
    }
    setSavingCfg(true);
    setEsMsg(null);
    try {
      const res = await saveEStockConfig(buildConfigPayload());
      if (res.ok) {
        await loadEStockBridge();
        setEsMsg({
          type: 'ok',
          text: isAr ? 'تم حفظ إعدادات E-Stock بنجاح.' : 'E-Stock settings saved.',
        });
        return true;
      }
      setEsMsg({ type: 'err', text: res.error || 'Failed to save config' });
      return false;
    } finally {
      setSavingCfg(false);
    }
  };

  const handleSaveAndSyncEStock = async () => {
    setSyncingEs(true);
    setEsMsg(null);
    try {
      if (esDatabase.trim()) {
        const saved = await saveEStockConfig(buildConfigPayload());
        if (!saved.ok) {
          setEsMsg({ type: 'err', text: saved.error || 'Save failed' });
          return;
        }
      }
      const syncRes = await triggerEStockSync(syncPeriodDays);
      if (syncRes.ok && syncRes.snapshot) {
        if (onSnapshotSynced) onSnapshotSynced(syncRes.snapshot);
        await loadEStockBridge();
        setEsMsg({
          type: 'ok',
          text: isAr
            ? `✅ تمت المزامنة بنجاح: ${syncRes.productsCount ?? 0} صنف، ${syncRes.dailySalesCount ?? 0} سجل مبيعات يومي، ${syncRes.priceChangesCount ?? 0} تغيّر سعر.`
            : `✅ Synced: ${syncRes.productsCount ?? 0} SKUs, ${syncRes.dailySalesCount ?? 0} daily sales, ${syncRes.priceChangesCount ?? 0} price changes.`,
        });
      } else {
        setEsMsg({
          type: 'err',
          text: syncRes.error || (isAr ? 'فشل سحب البيانات من E-Stock.' : 'E-Stock sync failed.'),
        });
      }
    } finally {
      setSyncingEs(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-brand-600 text-white flex items-center justify-center shadow-md shadow-brand-600/25">
              <Server className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white">
                {isAr
                  ? 'دليل تشغيل السيرفر الموحّد وربط جوليب و E-Stock'
                  : 'Unified Local Server, Juleb Extension & E-Stock SQL Bridge Guide'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'اربط الصيدلية مع PharPlus سواء عبر جوليب السحابي أو برنامج E-Stock (SQL Server) على جهاز الصيدلية.'
                  : 'Connect Juleb POS or E-Stock Pharmacy Desktop (SQL Server) seamlessly to PharPlus.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onCheckConnection();
                loadEStockBridge();
              }}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 dark:border-slate-600"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'فحص الاتصال بالسيرفر الآن' : 'Check Connection Now'}</span>
            </button>
          </div>
        </div>

        {/* Live Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Card 1: Local Sync Server 8080 */}
          <div
            className={`p-4 rounded-2xl border ${
              serverStatus.syncOnline
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                {isAr ? 'سيرفر المزامنة (8080)' : 'Sync Server (8080)'}
              </span>
              {serverStatus.syncOnline ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-500" />
              )}
            </div>
            <div className="mt-1.5 text-sm font-black text-slate-900 dark:text-white">
              {serverStatus.syncOnline
                ? isAr
                  ? `متصل (v${serverStatus.runningVersion || '?'})`
                  : `Online (v${serverStatus.runningVersion || '?'})`
                : isAr
                ? 'غير متصل'
                : 'Offline'}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {serverStatus.syncOnline
                ? serverStatus.analyticsBridge
                  ? isAr
                    ? 'جسر PharPlus مفعّل'
                    : 'PharPlus bridge active'
                  : isAr
                  ? 'يرجى تحديث السيرفر'
                  : 'Update server'
                : isAr
                ? 'شغّل السيرفر أو جسر E-Stock'
                : 'Run Server or E-Stock Bridge'}
            </p>
          </div>

          {/* Card 2: E-Stock SQL Bridge */}
          <div
            className={`p-4 rounded-2xl border ${
              serverStatus.estockBridge
                ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800'
                : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                {isAr ? 'أداة E-Stock SQL' : 'E-Stock SQL Bridge'}
              </span>
              <Database className={`w-4 h-4 ${serverStatus.estockBridge ? 'text-indigo-600' : 'text-slate-400'}`} />
            </div>
            <div className="mt-1.5 text-sm font-black text-slate-900 dark:text-white">
              {serverStatus.estockBridge
                ? serverStatus.estockConfigured
                  ? isAr
                    ? 'متصل ومهيّأ'
                    : 'Connected & Ready'
                  : isAr
                  ? 'يعمل — بحاجة إعداد'
                  : 'Running — Needs Setup'
                : isAr
                ? 'غير مشغّل'
                : 'Not Running'}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {serverStatus.estockDatabase || (isAr ? 'انسخ الأداة لجهاز E-Stock' : 'Run on E-Stock PC')}
            </p>
          </div>

          {/* Card 3: Print Service 9123 */}
          <div
            className={`p-4 rounded-2xl border ${
              serverStatus.printOnline
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                {isAr ? 'خدمة الطباعة (9123)' : 'Print Service (9123)'}
              </span>
              <Printer className={`w-4 h-4 ${serverStatus.printOnline ? 'text-emerald-600' : 'text-slate-400'}`} />
            </div>
            <div className="mt-1.5 text-sm font-black text-slate-900 dark:text-white">
              {serverStatus.printOnline ? (isAr ? 'متصل' : 'Online') : isAr ? 'غير متصل' : 'Offline'}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {serverStatus.printerName || (isAr ? 'مشترك مع الملصقات' : 'Shared with Label site')}
            </p>
          </div>

          {/* Card 4: Chrome Extension */}
          <div
            className={`p-4 rounded-2xl border ${
              serverStatus.extensionReady
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                {isAr ? 'إضافة جوجل كروم (جوليب)' : 'Chrome Extension'}
              </span>
              <Puzzle className={`w-4 h-4 ${serverStatus.extensionReady ? 'text-emerald-600' : 'text-amber-500'}`} />
            </div>
            <div className="mt-1.5 text-sm font-black text-slate-900 dark:text-white">
              {serverStatus.extensionReady
                ? isAr
                  ? `مثبتة (v${serverStatus.extensionVersion || EXPECTED_EXTENSION_VERSION})`
                  : `Installed (v${serverStatus.extensionVersion || EXPECTED_EXTENSION_VERSION})`
                : isAr
                ? 'غير مكتشفة'
                : 'Not Detected'}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {updateInfo?.extensionUpdateAvailable
                ? isAr
                  ? `يتوفر تحديث v${updateInfo.latestExtensionVersion}`
                  : `Update v${updateInfo.latestExtensionVersion} available`
                : isAr
                ? 'تسحب حركة جوليب تلقائياً'
                : 'Auto-syncs Juleb'}
            </p>
          </div>

          {/* Card 5: Active Branch Snapshot */}
          <div className="p-4 rounded-2xl border bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-indigo-800 dark:text-indigo-200">
                {isAr ? 'بيانات الفرع الحالية' : 'Active Branch Data'}
              </span>
              <Clock className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-1.5 text-sm font-black text-slate-900 dark:text-white truncate">
              {liveSnapshot
                ? liveSnapshot.branchName || liveSnapshot.branch?.name || (isAr ? 'الفرع' : 'Branch')
                : isAr
                ? 'لا توجد بيانات مسحوبة بعد'
                : 'No snapshot yet'}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {liveSnapshot
                ? `${liveSnapshot.products.length} ${isAr ? 'صنف' : 'SKUs'} (${liveSnapshot.sourceSystem === 'estock' ? 'E-Stock' : 'Juleb'}) • ${syncedDateStr}`
                : isAr
                ? 'اضغط سحب الآن'
                : 'Click Sync Now'}
            </p>
          </div>
        </div>

        {/* Manual Sync Bar */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              {isAr ? 'فترة التحليل والسحب:' : 'Sync Analysis Period:'}
            </span>
            <select
              value={syncPeriodDays}
              onChange={(e) => setSyncPeriodDays(Number(e.target.value))}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value={30}>{isAr ? 'آخر 30 يوم' : 'Last 30 days'}</option>
              <option value={60}>{isAr ? 'آخر 60 يوم' : 'Last 60 days'}</option>
              <option value={90}>{isAr ? 'آخر 90 يوم (موصى به)' : 'Last 90 days (Recommended)'}</option>
              <option value={180}>{isAr ? 'آخر 180 يوم' : 'Last 180 days'}</option>
              <option value={365}>{isAr ? 'آخر 365 يوم' : 'Last 365 days'}</option>
            </select>
          </div>

          <button
            type="button"
            disabled={syncingLive}
            onClick={onSyncNow}
            className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${syncingLive ? 'animate-spin' : ''}`} />
            <span>
              {syncingLive
                ? isAr
                  ? 'جاري سحب وتطبيق بيانات الفرع...'
                  : 'Syncing & Applying Branch Data...'
                : isAr
                ? 'سحب وتطبيق بيانات الفرع الآن (جوليب / E-Stock)'
                : 'Pull & Apply Branch Data Now (Juleb / E-Stock)'}
            </span>
          </button>
        </div>
      </div>

      {/* Download Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* 1. E-Stock Portable SQL Bridge */}
        <div className="rounded-3xl bg-gradient-to-br from-indigo-50/80 to-white dark:from-indigo-950/40 dark:to-slate-800/90 border-2 border-indigo-300 dark:border-indigo-700 p-5 flex flex-col justify-between space-y-4 shadow-sm">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black">
                <Database className="w-5 h-5" />
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                E-Stock SQL v1.1
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {isAr ? 'أداة ربط برنامج E-Stock (محمولة)' : 'E-Stock Portable SQL Bridge'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isAr
                ? 'ملف واحد خفيف يُنسخ ويعمل على جهاز E-Stock بالصيدلية بدون أي برامج إضافية. يقرأ SQL Server بأمان (Read-Only) ويسحب المخزون والأسعار والمبيعات.'
                : 'Single zero-dependency launcher for the E-Stock pharmacy PC. Read-only SQL access for stock, prices, sales & cashiers.'}
            </p>
          </div>

          <a
            href="./downloads/EStock_DataSolu_Bridge.bat"
            download="EStock_DataSolu_Bridge.bat"
            className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>تحميل EStock_DataSolu_Bridge.bat</span>
          </a>
        </div>

        {/* 2. Unified Local Server */}
        <div className="rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 p-5 flex flex-col justify-between space-y-4 shadow-sm">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black">
                ⬇
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                v{updateInfo?.latestVersion || EXPECTED_SERVER_VERSION}
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {isAr
                ? 'السيرفر الموحّد (المزامنة + الطباعة + PharPlus)'
                : 'Unified Server (Sync + Print + PharPlus)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'ملف واحد يخدم برنامج الحسابات (deposit) وموقع الملصقات (label) ومنصة PharPlus على المنافذ 8080 و 9123 مع تشغيل تلقائي.'
                : 'Unified launcher connecting deposit, label printer, and PharPlus on ports 8080 & 9123.'}
            </p>
          </div>

          <a
            href={updateInfo?.downloadUrl || './downloads/Pharmacy_Local_Server.bat'}
            download="Pharmacy_Local_Server.bat"
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>تحميل Pharmacy_Local_Server.bat</span>
          </a>
        </div>

        {/* 3. Chrome Extension */}
        <div className="rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 p-5 flex flex-col justify-between space-y-4 shadow-sm">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center font-black">
                🧩
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300">
                v{updateInfo?.latestExtensionVersion || EXPECTED_EXTENSION_VERSION}
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {isAr
                ? 'إضافة كروم (جوليب × PharPlus)'
                : 'Chrome Extension (Juleb × PharPlus)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'تسحب المبيعات والمخزون وحقول GTIN للجرد مع البحث اللحظي وتصلح قراءة الباركود باللغة العربية لمستخدمي جوليب.'
                : 'Extracts branch data, GTIN/extra barcodes for stocktaking, and fixes Arabic keyboard barcode scans.'}
            </p>
          </div>

          <a
            href={updateInfo?.extensionDownloadUrl || './downloads/Juleb_POS_Extension.zip'}
            download="Juleb_POS_Extension.zip"
            className="w-full py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>تحميل Juleb_POS_Extension.zip</span>
          </a>
        </div>

        {/* 4. Extra Tools & Links */}
        <div className="rounded-3xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 p-5 flex flex-col justify-between space-y-4 shadow-sm">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="w-9 h-9 rounded-xl bg-slate-700 text-white flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                {isAr ? 'ملفات مساعدة' : 'Extras'}
              </span>
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              {isAr ? 'ملف الشرح والمواقع الشقيقة' : 'Guide Text & Sibling Apps'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'ملف الشرح النصي، نسخة Node.js، وروابط برنامجي الحسابات والملصقات.'
                : 'Arabic text guide, Node.js alternative, and links to deposit & label apps.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href="./downloads/README_Run_Guide.txt"
              download="اقرأني_طريقة_التشغيل.txt"
              className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-extrabold text-center"
            >
              📄 الشرح
            </a>
            <a
              href="./downloads/Pharmacy_Node_Server.js"
              download="Pharmacy_Node_Server.js"
              className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-extrabold text-center"
            >
              ⚙️ Node
            </a>
            <a
              href="https://deposit-rust-three.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-950 text-white text-[11px] font-extrabold flex items-center justify-center gap-1"
            >
              <span>deposit + label.ahesolu.com</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* Interactive E-Stock SQL Bridge Configuration Panel */}
      <div className="rounded-3xl bg-white dark:bg-slate-800/95 border-2 border-indigo-200 dark:border-indigo-800/80 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                {isAr
                  ? 'إعدادات ربط قاعدة بيانات E-Stock (SQL Server — قراءة فقط)'
                  : 'E-Stock SQL Server Connection & Schema Mapping (Read-Only)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {estockStatus
                  ? isAr
                    ? `الأداة متصلة على المنفذ ${estockStatus.port} ${estockStatus.pushToUnifiedServer ? 'وتدفع اللقطات تلقائياً للسيرفر الموحّد 8080' : '(منفذ مباشر 8080)'}`
                    : `Bridge online on port ${estockStatus.port}`
                  : isAr
                  ? 'شغّل EStock_DataSolu_Bridge.bat على جهاز الصيدلية ثم اضغط «فحص الاتصال بالسيرفر الآن» أعلاه لإظهار حقول الربط الحية.'
                  : 'Run EStock_DataSolu_Bridge.bat on the E-Stock PC, then click Refresh to configure SQL.'}
              </p>
            </div>
          </div>

          {estockStatus && estockStatus.configured && (
            <a
              href={getEStockSchemaExportUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center gap-1.5"
            >
              <FileJson className="w-4 h-4 text-indigo-500" />
              <span>{isAr ? 'تصدير أسماء الجداول فقط (JSON)' : 'Export Schema Only (JSON)'}</span>
            </a>
          )}
        </div>

        {estockStatus && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'عنوان سيرفر SQL Server:' : 'SQL Server / Instance:'}
                </label>
                <input
                  list="estock-sql-instances"
                  type="text"
                  value={esServer}
                  onChange={(e) => setEsServer(e.target.value)}
                  placeholder=".\SQLEXPRESS"
                  dir="ltr"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                />
                <datalist id="estock-sql-instances">
                  {(estockStatus.detectedInstances || []).map((inst) => (
                    <option key={inst} value={inst} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'طريقة الدخول (Authentication):' : 'Auth Mode:'}
                </label>
                <select
                  value={esAuthMode}
                  onChange={(e) => setEsAuthMode(e.target.value as 'windows' | 'sql')}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="windows">{isAr ? 'مصادقة ويندوز (Windows Auth)' : 'Windows Authentication'}</option>
                  <option value="sql">{isAr ? 'اسم مستخدم وكلمة مرور SQL' : 'SQL Server Login'}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'اسم الصيدلية / الفرع:' : 'Branch Name:'}
                </label>
                <input
                  type="text"
                  value={esBranchName}
                  onChange={(e) => setEsBranchName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                  {isAr ? 'العملة والمزامنة التلقائية:' : 'Currency & Auto-Sync:'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={esCurrency}
                    onChange={(e) => setEsCurrency(e.target.value)}
                    className="w-20 px-2 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-black text-slate-900 dark:text-white"
                  >
                    <option value="ج.م">ج.م</option>
                    <option value="ر.س">ر.س</option>
                  </select>
                  <select
                    value={esAutoSyncMins}
                    onChange={(e) => setEsAutoSyncMins(Number(e.target.value))}
                    className="flex-1 px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value={10}>{isAr ? 'كل 10 د' : '10m'}</option>
                    <option value={15}>{isAr ? 'كل 15 د' : '15m'}</option>
                    <option value={30}>{isAr ? 'كل 30 د' : '30m'}</option>
                    <option value={60}>{isAr ? 'كل ساعة' : '1h'}</option>
                    <option value={0}>{isAr ? 'يدوي فقط' : 'Manual'}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 1-Click .bak Backup Restore Sub-Panel */}
            <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-black text-indigo-800 dark:text-indigo-200">
                <HardDrive className="w-4 h-4" />
                <span>
                  {isAr
                    ? 'استعادة نسخة E-Stock الاحتياطية (.bak) وتحليلها فوراً (بدون كلمة سر SQL)'
                    : '1-Click E-Stock .bak Backup Restore & Instant Sync (No Production SQL Password Needed)'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'مسار ملف النسخة الاحتياطية (.bak):' : 'Backup File Path (.bak):'}
                  </label>
                  <input
                    type="text"
                    value={bakPath}
                    onChange={(e) => setBakPath(e.target.value)}
                    placeholder="D:\e-Stock_Backup.bak"
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex gap-2 items-end">
                  <div className="flex-1">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isAr ? 'اسم القاعدة المحلية:' : 'Target DB:'}
                    </label>
                    <input
                      type="text"
                      value={targetDbName}
                      onChange={(e) => setTargetDbName(e.target.value)}
                      dir="ltr"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={restoringBak}
                onClick={handleRestoreBak}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${restoringBak ? 'animate-spin' : ''}`} />
                <span>
                  {restoringBak
                    ? isAr
                      ? 'جاري استعادة النسخة الاحتياطية واستخراج البيانات...'
                      : 'Restoring .bak & extracting branch data...'
                    : isAr
                    ? 'استعادة النسخة الاحتياطية ومزامنة PharPlus الآن'
                    : 'Restore .bak Backup & Sync PharPlus Now'}
                </span>
              </button>
            </div>

            {esAuthMode === 'sql' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700">
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr ? 'اسم المستخدم (SQL User):' : 'SQL Username:'}
                  </label>
                  <input
                    type="text"
                    value={esUsername}
                    onChange={(e) => setEsUsername(e.target.value)}
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300 mb-1">
                    {isAr
                      ? `كلمة المرور${esHasSavedPassword && !esPassword ? ' (محفوظة — اتركها فارغة للإبقاء عليها)' : ''}:`
                      : 'SQL Password:'}
                  </label>
                  <input
                    type="password"
                    value={esPassword}
                    onChange={(e) => setEsPassword(e.target.value)}
                    placeholder={esHasSavedPassword ? '••••••••' : ''}
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={discovering}
                onClick={() => handleDiscover()}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${discovering ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'فحص الاتصال واكتشاف الجداول تلقائياً' : 'Test & Auto-Discover Tables'}</span>
              </button>

              <button
                type="button"
                disabled={savingCfg || !esDatabase}
                onClick={handleSaveEStock}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ الإعدادات' : 'Save Settings'}</span>
              </button>

              <button
                type="button"
                disabled={syncingEs || !esDatabase}
                onClick={handleSaveAndSyncEStock}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingEs ? 'animate-spin' : ''}`} />
                <span>
                  {syncingEs
                    ? isAr
                      ? 'جاري السحب من E-Stock...'
                      : 'Syncing E-Stock...'
                    : isAr
                    ? 'حفظ وسحب بيانات E-Stock الآن'
                    : 'Save & Sync E-Stock Now'}
                </span>
              </button>
            </div>

            {esMsg && (
              <div
                className={`p-3 rounded-2xl text-xs font-bold border ${
                  esMsg.type === 'ok'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                }`}
              >
                {esMsg.text}
              </div>
            )}

            {(discoverResult?.ok || estockStatus.configured) && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      {isAr ? 'قاعدة البيانات المختارة:' : 'Selected Database:'}
                    </span>
                    {discoverResult?.databases && discoverResult.databases.length > 0 ? (
                      <select
                        value={esDatabase}
                        onChange={(e) => {
                          setEsDatabase(e.target.value);
                          handleDiscover(e.target.value);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-black text-slate-900 dark:text-white"
                      >
                        {discoverResult.databases.map((db) => (
                          <option key={db} value={db}>
                            {db}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-xs font-black">
                        {esDatabase}
                      </span>
                    )}
                  </div>

                  {discoverResult?.tables && (
                    <button
                      type="button"
                      onClick={() => setShowAdvancedMapping((s) => !s)}
                      className="text-xs font-extrabold text-indigo-600 dark:text-indigo-400 flex items-center gap-1"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تخصيص الجداول والأعمدة يدوياً' : 'Customize Table & Column Mapping'}</span>
                      {showAdvancedMapping ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  )}
                </div>

                {/* Detected Tables Summary Pills */}
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(ROLE_LABELS) as (keyof EStockSchemaMap)[]).map((role) => {
                    const mappedTable = esSchemaMap[role]?.table;
                    const cnt = discoverResult?.tableCounts?.[role];
                    return (
                      <span
                        key={role}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border ${
                          mappedTable
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                        }`}
                      >
                        {isAr ? ROLE_LABELS[role].ar.split('(')[0].trim() : ROLE_LABELS[role].en}:{' '}
                        <strong>{mappedTable || (isAr ? 'غير مرتبط' : 'Unmapped')}</strong>
                        {cnt !== undefined ? ` (${cnt.toLocaleString()})` : ''}
                      </span>
                    );
                  })}
                </div>

                {/* Collapsible Manual Table/Column Mapping Editor */}
                {showAdvancedMapping && discoverResult?.tables && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(Object.keys(ROLE_LABELS) as (keyof EStockSchemaMap)[]).map((role) => {
                      const cur = esSchemaMap[role];
                      const tableObj = discoverResult.tables.find((t) => t.name === cur?.table);
                      const cols = tableObj?.columns || [];
                      return (
                        <div
                          key={role}
                          className="p-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black text-slate-800 dark:text-white">
                              {isAr ? ROLE_LABELS[role].ar : ROLE_LABELS[role].en}
                            </span>
                            <select
                              value={cur?.table || ''}
                              onChange={(e) => {
                                const tbl = e.target.value;
                                setEsSchemaMap((prev) => ({
                                  ...prev,
                                  [role]: tbl
                                    ? { table: tbl, columns: prev[role]?.columns || {} }
                                    : null,
                                }));
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-bold max-w-[180px]"
                            >
                              <option value="">{isAr ? '— غير مستخدم —' : '— None —'}</option>
                              {discoverResult.tables.map((t) => (
                                <option key={t.name} value={t.name}>
                                  {t.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          {cur?.table && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                              {ROLE_LABELS[role].cols.map((colRole) => (
                                <div key={colRole}>
                                  <span className="block text-[10px] font-bold text-slate-400">{colRole}</span>
                                  <select
                                    value={cur.columns?.[colRole] || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setEsSchemaMap((prev) => ({
                                        ...prev,
                                        [role]: {
                                          table: cur.table,
                                          columns: {
                                            ...(prev[role]?.columns || {}),
                                            [colRole]: val,
                                          },
                                        },
                                      }));
                                    }}
                                    className="w-full px-1.5 py-1 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-bold"
                                  >
                                    <option value="">—</option>
                                    {cols.map((cn) => (
                                      <option key={cn} value={cn}>
                                        {cn}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step-by-step Instructions */}
      <div className="rounded-3xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-brand-500" />
          <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
            {isAr ? 'خطوات التشغيل والربط خطوة بخطوة' : 'Step-by-Step Setup Instructions'}
          </h2>
        </div>

        <ol className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed list-decimal list-inside">
          <li>
            <strong>{isAr ? 'لربط برنامج E-Stock (جهاز آخر بالصيدلية):' : 'Connecting E-Stock PC:'}</strong>{' '}
            {isAr
              ? 'حمّل ملف EStock_DataSolu_Bridge.bat وانسخه لمجلد ثابت على الجهاز المثبت عليه E-Stock ثم شغّله (اضغط More info ثم Run anyway إذا ظهرت شاشة حماية ويندوز). افتح هذا الموقع على نفس الجهاز أو من نفس المتصفح واختر قاعدة البيانات من لوحة «إعدادات ربط E-Stock» أعلاه ثم اضغط «حفظ وسحب بيانات E-Stock الآن».'
              : 'Copy EStock_DataSolu_Bridge.bat to the E-Stock PC and run it. Open this setup page, click Test & Auto-Discover Tables, then Save & Sync E-Stock Now.'}
          </li>
          <li>
            <strong>{isAr ? 'لربط جوليب السحابي مع deposit والملصقات:' : 'Unified Server for Juleb:'}</strong>{' '}
            {isAr
              ? 'أنشئ مجلداً ثابتاً مثل D:\\PharmacyServer وضع بداخله Pharmacy_Local_Server.bat ثم افتحه مرتين، وثبّت إضافة الجوجل كروم Juleb_POS_Extension.zip من chrome://extensions.'
              : 'Place Pharmacy_Local_Server.bat in D:\\PharmacyServer, launch it, and load Juleb_POS_Extension.zip via chrome://extensions.'}
          </li>
          <li>
            <strong>{isAr ? 'التحميل التلقائي بمجرد فتح الموقع:' : 'Automatic Branch Sync on Open:'}</strong>{' '}
            {isAr
              ? 'بمجرد فتح PharPlus يتم سحب بيانات المخزون والجرد والأسعار والهوامش والمبيعات والكاشير وحركة الأصناف من جوليب أو E-Stock تلقائياً دون أي رفع يدوي.'
              : 'Opening PharPlus automatically loads live inventory, stocktake catalog, pricing margins, sales, cashiers, and SKU movement from Juleb or E-Stock.'}
          </li>
          <li>
            <strong>{isAr ? 'تحليل الأسعار وكارت الصنف:' : 'Pricing Audit & Movement Cards:'}</strong>{' '}
            {isAr
              ? 'انتقل إلى قسم المخزون ← «تحليل الأسعار والهوامش» لكشف البيع بخسارة والهوامش الضعيفة وسجل تغيّرات الأسعار، واضغط أيقونة الحركة لأي صنف لفتح كارته المباشر من SQL أو جوليب.'
              : 'Open Inventory -> Prices & Margins to audit below-cost items, simulate target margins, review price change logs, and view live item cards.'}
          </li>
        </ol>

        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <ShieldCheck className="w-4 h-4 flex-shrink-0" />
          <span>
            {isAr
              ? 'أداة E-Stock تعمل بصلاحية قراءة فقط (Read-Only SQL / WITH NOLOCK) ولا تُعدّل أي سجل في برنامج الصيدلية، وتبقى جميع البيانات محلية 100% على جهازك.'
              : 'The E-Stock SQL Bridge runs strictly Read-Only with NOLOCK and keeps 100% of branch data local on your machine.'}
          </span>
        </div>
      </div>
    </div>
  );
};
