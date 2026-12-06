import React from 'react';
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
} from 'lucide-react';
import { useI18n } from '../locales/i18nContext';
import {
  BranchAnalyticsSnapshot,
  UnifiedServerStatus,
  UnifiedServerUpdateInfo,
} from '../types';
import {
  EXPECTED_EXTENSION_VERSION,
  EXPECTED_SERVER_VERSION,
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
}

export const ServerGuidePage: React.FC<ServerGuidePageProps> = ({
  serverStatus,
  updateInfo,
  liveSnapshot,
  syncPeriodDays,
  setSyncPeriodDays,
  syncingLive,
  onCheckConnection,
  onSyncNow,
}) => {
  const { language } = useI18n();
  const isAr = language === 'ar';

  const syncedDateStr = liveSnapshot?.syncedAt
    ? new Date(liveSnapshot.syncedAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')
    : null;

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
                  ? 'دليل تشغيل السيرفر الموحّد وربط إضافة جوليب'
                  : 'Unified Local Server & Juleb Extension Setup Guide'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {isAr
                  ? 'نفس السيرفر الموحّد (8080 + 9123) لربط برنامج الحسابات (deposit) والملصقات (label) وتحليلات DataSolu مع مزامنة تلقائية لحركة الأصناف اليومية والمبيعات.'
                  : 'Single unified local server (8080 + 9123) shared across deposit, label printer, and DataSolu with automatic branch sales & daily SKU movement sync.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCheckConnection}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 dark:border-slate-600"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isAr ? 'فحص الاتصال بالسيرفر الآن' : 'Check Connection Now'}</span>
            </button>
          </div>
        </div>

        {/* Live Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                    ? 'جسر تحليلات DataSolu مفعّل'
                    : 'DataSolu bridge active'
                  : isAr
                  ? 'إصدار قديم — يرجى تحديث السيرفر'
                  : 'Outdated — update server'
                : isAr
                ? 'قم بتشغيل Pharmacy_Local_Server.bat'
                : 'Run Pharmacy_Local_Server.bat'}
            </p>
          </div>

          {/* Card 2: Print Service 9123 */}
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
              {serverStatus.printerName || (isAr ? 'مشترك مع موقع الملصقات' : 'Shared with Label site')}
            </p>
          </div>

          {/* Card 3: Chrome Extension */}
          <div
            className={`p-4 rounded-2xl border ${
              serverStatus.extensionReady
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                {isAr ? 'إضافة جوجل كروم' : 'Chrome Extension'}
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
                ? 'تسحب حركة الأصناف من جوليب تلقائياً'
                : 'Auto-syncs branch data from Juleb'}
            </p>
          </div>

          {/* Card 4: Active Branch Snapshot */}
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
                ? `${liveSnapshot.products.length} ${isAr ? 'صنف' : 'SKUs'} • ${syncedDateStr}`
                : isAr
                ? 'افتح جوليب أو اضغط سحب الآن'
                : 'Open Juleb or click Sync Now'}
            </p>
          </div>
        </div>

        {/* Manual Sync Bar */}
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              {isAr ? 'فترة السحب التلقائي من جوليب:' : 'Juleb Sync Period:'}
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
                ? 'سحب وتطبيق بيانات الفرع من جوليب الآن'
                : 'Pull & Apply Branch Data from Juleb Now'}
            </span>
          </button>
        </div>
      </div>

      {/* Download Cards Grid (mirrors deposit & label download center) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* 1. Unified Local Server */}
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
                ? 'السيرفر الموحّد (المزامنة + الطباعة + DataSolu)'
                : 'Unified Server (Sync + Print + DataSolu)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'ملف واحد يخدم برنامج الحسابات (deposit) وموقع الملصقات (label) وتحليلات DataSolu على المنافذ 8080 و 9123 مع تشغيل تلقائي مع الويندوز وأيقونة في شريط المهام.'
                : 'One launcher connecting deposit, label printer, and DataSolu on ports 8080 & 9123 with Windows auto-start and system tray.'}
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

        {/* 2. Chrome Extension */}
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
                ? 'إضافة جوجل كروم (جوليب × DataSolu × الملصقات)'
                : 'Chrome Extension (Juleb × DataSolu × Labels)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'تسحب المبيعات، المخزون، حركة الأصناف باليوم، وتواريخ دخول البضاعة من جوليب وتُرسلها تلقائياً إلى DataSolu مع كارت حركة صنف معين وعدّ الكاش وطباعة الملصقات.'
                : 'Extracts branch sales, stock, daily item movement, and stock receipts from Juleb and syncs automatically with DataSolu.'}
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

        {/* 3. Extra Tools & Links */}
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
              {isAr ? 'ملف الشرح والربط مع المواقع الشقيقة' : 'Guide Text & Sibling Apps'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isAr
                ? 'ملف الشرح النصي، نسخة Node.js للسيرفر، وروابط مباشرة لبرنامجي الحسابات والملصقات المرتبطين بنفس السيرفر.'
                : 'Arabic setup guide, Node.js server alternative, and quick links to deposit and label apps.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <a
              href="./downloads/README_Run_Guide.txt"
              download="اقرأني_طريقة_التشغيل.txt"
              className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-extrabold text-center"
            >
              📄 ملف الشرح
            </a>
            <a
              href="./downloads/Pharmacy_Node_Server.js"
              download="Pharmacy_Node_Server.js"
              className="flex-1 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-extrabold text-center"
            >
              ⚙️ Node.js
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
            <strong>{isAr ? 'تشغيل السيرفر الموحّد:' : 'Run Unified Server:'}</strong>{' '}
            {isAr
              ? 'أنشئ مجلداً ثابتاً على جهاز الصيدلية (مثل D:\\PharmacyServer) وضع بداخله ملف Pharmacy_Local_Server.bat ثم افتحه مرتين. (إذا كنت قد شغلته مسبقاً من موقع deposit أو الملصقات، حدّثه للإصدار v3.4.0 ليظهر إشعار التحديث والتكامل مع DataSolu).'
              : 'Create a fixed folder (e.g., D:\\PharmacyServer), place Pharmacy_Local_Server.bat inside, and double-click it.'}
          </li>
          <li>
            <strong>{isAr ? 'تجاوز رسالة حماية ويندوز (SmartScreen):' : 'Windows SmartScreen:'}</strong>{' '}
            {isAr
              ? 'إذا ظهرت نافذة زرقاء اضغط More info ثم Run anyway. سيعمل السيرفر في الخلفية تلقائياً عند كل تشغيل للويندوز وتظهر أيقونة خضراء بجانب الساعة.'
              : 'Click More info -> Run anyway. The server runs silently in the background with Windows Auto-Start and a green tray icon.'}
          </li>
          <li>
            <strong>{isAr ? 'تثبيت إضافة جوجل كروم (v2.4.0):' : 'Install Chrome Extension (v2.4.0):'}</strong>{' '}
            {isAr
              ? 'حمّل Juleb_POS_Extension.zip وفك ضغطه، ثم افتح chrome://extensions (أو edge://extensions)، فعّل Developer mode بالأعلى واضغط Load unpacked واختر مجلد الإضافة (أو اضغط Reload إذا كانت مثبتة مسبقاً).'
              : 'Unzip Juleb_POS_Extension.zip, open chrome://extensions, enable Developer mode, and click Load unpacked (or Reload if updating).'}
          </li>
          <li>
            <strong>{isAr ? 'التحميل التلقائي بمجرد فتح الموقع:' : 'Automatic Branch Sync on Open:'}</strong>{' '}
            {isAr
              ? 'عند فتح جوليب تقوم الإضافة دورياً بسحب بيانات الفرع الفعلية (المبيعات + المخزون + حركة الأصناف باليوم + تواريخ دخول البضاعة) وحفظها في السيرفر المحلي. وبمجرد فتح DataSolu على الجهاز يتم تحميل بيانات الفرع وتطبيقها مباشرة على قسمي المبيعات والمخزون والتوجيهات.'
              : 'When Juleb is open, the extension syncs real branch sales, stock, daily item movements, and receipt dates to the local server. Opening DataSolu automatically loads and applies them.'}
          </li>
          <li>
            <strong>{isAr ? 'متابعة التحديثات وكارت الصنف:' : 'Update Alerts & Item Movement Cards:'}</strong>{' '}
            {isAr
              ? 'عند رفع أي تحديث للسيرفر أو الإضافة على أي من المواقع الثلاثة، يظهر شريط إشعار فوري بأعلى الصفحة للتحميل والتحديث بضغطة واحدة. كما يمكنك من قسم المخزون فتح كارت حركة أي صنف معين وتفعيل استبعاد وفلترة الرواكد والدفعات الكبيرة.'
              : 'Any update published to any of the 3 sites triggers an immediate notification banner. Use the Inventory tab to open individual item movement cards and smart dead-stock exclusions.'}
          </li>
        </ol>

        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          <ShieldCheck className="w-4 h-4 flex-shrink-0" />
          <span>
            {isAr
              ? 'جميع بيانات الفرع وحركة الأصناف تُحفظ محلياً على جهازك داخل مجلد PharmacyData\\analytics_snapshot.json ولا تُرفع لأي خادم خارجي.'
              : 'All branch data stays 100% local on your machine in PharmacyData\\analytics_snapshot.json.'}
          </span>
        </div>
      </div>
    </div>
  );
};
