import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Smartphone,
  Copy,
  Check,
  EyeOff,
  Eye,
  Wifi,
  WifiOff,
  UserX,
  RefreshCw,
  Download,
  Globe,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { StocktakeConnectedPhone, StocktakeScanEvent } from '../../types';

interface StocktakePhoneConnectModalProps {
  roomCode: string;
  hostReady: boolean;
  hostError?: string;
  lanHubReady: boolean;
  lanIps: string[];
  lanPort: number;
  blindCount: boolean;
  connectedPhones: StocktakeConnectedPhone[];
  scanLogs: StocktakeScanEvent[];
  isAr: boolean;
  onToggleBlindCount: () => void;
  onDisconnectPhone: (peerId: string) => void;
  onRestartHost: () => void;
  onRetryLanHub: () => void;
}

export const StocktakePhoneConnectModal: React.FC<StocktakePhoneConnectModalProps> = ({
  roomCode,
  hostReady,
  hostError,
  lanHubReady,
  lanIps,
  lanPort,
  blindCount,
  connectedPhones,
  scanLogs,
  isAr,
  onToggleBlindCount,
  onDisconnectPhone,
  onRestartHost,
  onRetryLanHub,
}) => {
  const [connectMode, setConnectMode] = useState<'android_lan' | 'browser'>('android_lan');
  const [selectedIp, setSelectedIp] = useState<string>('');
  const [browserQrUrl, setBrowserQrUrl] = useState<string>('');
  const [lanQrUrl, setLanQrUrl] = useState<string>('');
  const [apkQrUrl, setApkQrUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (lanIps.length > 0 && (!selectedIp || !lanIps.includes(selectedIp))) {
      setSelectedIp(lanIps[0]);
    }
  }, [lanIps, selectedIp]);

  const activeLanIp = selectedIp || lanIps[0] || '192.168.1.x';

  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?mode=stocktake&join=${roomCode}`
      : '';

  const apkUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/downloads/PharPlus_Scanner.apk`
      : '/downloads/PharPlus_Scanner.apk';

  const lanPayload = JSON.stringify({
    app: 'pharplus',
    v: 1,
    host: activeLanIp,
    port: lanPort || 8085,
    token: roomCode,
  });

  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setBrowserQrUrl)
      .catch(() => {});
  }, [joinUrl]);

  useEffect(() => {
    if (!lanPayload) return;
    QRCode.toDataURL(lanPayload, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setLanQrUrl)
      .catch(() => {});
  }, [lanPayload]);

  useEffect(() => {
    if (!apkUrl) return;
    QRCode.toDataURL(apkUrl, {
      width: 140,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setApkQrUrl)
      .catch(() => {});
  }, [apkUrl]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const activePhones = connectedPhones.filter((p) => p.online);

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConnectMode('android_lan')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              connectMode === 'android_lan'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Zap className="w-4 h-4" />
            <span>
              {isAr
                ? 'تطبيق أندرويد على الواي فاي (الأسرع — بدون إنترنت)'
                : 'Android Wi-Fi App (Fastest — Offline LAN)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setConnectMode('browser')}
            className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition-all ${
              connectMode === 'browser'
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-slate-100 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Globe className="w-4 h-4" />
            <span>
              {isAr ? 'رابط المتصفح (بديل عن بُعد)' : 'Browser WebRTC (Remote Fallback)'}
            </span>
          </button>
        </div>

        {/* Blind Count Toggle */}
        <button
          type="button"
          onClick={onToggleBlindCount}
          className={`px-3.5 py-2 rounded-xl border text-xs font-extrabold flex items-center gap-2 transition-colors ${
            blindCount
              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
              : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
          }`}
        >
          {blindCount ? (
            <EyeOff className="w-4 h-4 text-amber-600" />
          ) : (
            <Eye className="w-4 h-4 text-emerald-600" />
          )}
          <span>{isAr ? 'وضع الجرد الأعمى للهواتف' : 'Blind Count on Phones'}</span>
          <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-[11px]">
            {blindCount ? (isAr ? 'مفعّل' : 'ON') : isAr ? 'إظهار الرصيد' : 'OFF'}
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left Card: Selected Pairing Method */}
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-4 flex flex-col items-center text-center">
          {connectMode === 'android_lan' ? (
            <>
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-brand-600" />
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  {isAr ? 'ربط تطبيق PharPlus Scanner (Wi-Fi)' : 'Connect PharPlus Android App'}
                </h2>
              </div>

              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                  lanHubReady && lanIps.length > 0
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                }`}
              >
                {lanHubReady && lanIps.length > 0 ? (
                  <Wifi className="w-3.5 h-3.5" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5" />
                )}
                <span>
                  {lanHubReady && lanIps.length > 0
                    ? isAr
                      ? `الواي فاي جاهز • ${activeLanIp}:${lanPort} (${activePhones.length} متصل)`
                      : `LAN Ready • ${activeLanIp}:${lanPort} (${activePhones.length} online)`
                    : isAr
                    ? 'شغّل السيرفر المحلي v3.6.0 على هذا الكمبيوتر'
                    : 'Start Local Server v3.6.0 on this PC'}
                </span>
              </div>

              {!lanHubReady && (
                <div className="w-full rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                  <div className="font-bold">
                    {isAr
                      ? 'تحتاج إلى تشغيل/تحديث السيرفر المحلي (v3.6.0) لتفعيل الربط الفوري عبر الواي فاي.'
                      : 'Please run or update Local Server v3.6.0 to enable instant LAN Wi-Fi sync.'}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <a
                      href="./downloads/Pharmacy_Local_Server.bat"
                      download="Pharmacy_Local_Server.bat"
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحميل السيرفر v3.6.0' : 'Download Server v3.6.0'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={onRetryLanHub}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 font-extrabold inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{isAr ? 'إعادة الفحص' : 'Retry'}</span>
                    </button>
                  </div>
                </div>
              )}

              {lanIps.length > 1 && (
                <div className="w-full text-start space-y-1">
                  <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {isAr ? 'عنوان شبكة الكمبيوتر (IP):' : 'PC Network IP:'}
                  </label>
                  <select
                    value={activeLanIp}
                    onChange={(e) => setSelectedIp(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold"
                  >
                    {lanIps.map((ip) => (
                      <option key={ip} value={ip}>
                        {ip}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {lanQrUrl ? (
                <div className="p-3 rounded-2xl bg-white border border-slate-200 shadow-sm">
                  <img src={lanQrUrl} alt="PharPlus LAN Pairing QR" className="w-48 h-48" />
                </div>
              ) : (
                <div className="w-48 h-48 rounded-2xl bg-slate-100 dark:bg-slate-900 animate-pulse" />
              )}

              <div className="w-full rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">IP : Port</span>
                  <span className="font-mono font-black text-slate-900 dark:text-white" dir="ltr">
                    {activeLanIp}:{lanPort}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'كود الجلسة:' : 'Token:'}
                  </span>
                  <span className="font-mono font-black text-brand-600 dark:text-brand-400">
                    {roomCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('lan', `${activeLanIp}:${lanPort} | ${roomCode}`)}
                  className="w-full mt-1 px-3 py-1.5 rounded-lg bg-slate-200/70 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 font-bold flex items-center justify-center gap-1.5"
                >
                  {copiedKey === 'lan' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === 'lan'
                      ? isAr
                        ? 'تم النسخ!'
                        : 'Copied!'
                      : isAr
                      ? 'نسخ بيانات الربط اليدوي'
                      : 'Copy Manual Pairing Info'}
                  </span>
                </button>
              </div>

              {/* APK Download Box */}
              <div className="w-full rounded-xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200 dark:border-brand-800 p-3 space-y-2.5">
                <div className="text-xs font-black text-brand-900 dark:text-brand-200">
                  {isAr
                    ? 'تثبيت تطبيق PharPlus Scanner للأندرويد (مرة واحدة)'
                    : 'Install PharPlus Scanner Android APK (One-time)'}
                </div>
                <div className="flex items-center gap-3">
                  {apkQrUrl && (
                    <img
                      src={apkQrUrl}
                      alt="Download APK QR"
                      className="w-20 h-20 rounded-lg bg-white p-1 border border-brand-200 flex-shrink-0"
                    />
                  )}
                  <div className="flex-1 text-start space-y-2">
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {isAr
                        ? 'امسح الـ QR بكاميرا الهاتف لتحميل التطبيق، أو حمّله مباشرة:'
                        : 'Scan QR on Android phone or download directly:'}
                    </p>
                    <a
                      href="./downloads/PharPlus_Scanner.apk"
                      download="PharPlus_Scanner.apk"
                      className="w-full px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isAr ? 'تحميل تطبيق الأندرويد APK' : 'Download Android APK'}</span>
                    </a>
                  </div>
                </div>
              </div>

              <div className="w-full rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 p-2.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-2 text-start">
                <ShieldAlert className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
                <span>
                  {isAr
                    ? `تأكد أن الهاتف على نفس شبكة الواي فاي. إذا منع جدار حماية ويندوز الاتصال، اضغط كليك يمين على أيقونة السيرفر بجانب الساعة ← Allow LAN Phones in Firewall (Port ${lanPort}).`
                    : `Ensure phone is on the same Wi-Fi. If Windows Firewall blocks access, right-click the Server Tray icon -> Allow LAN Phones in Firewall (Port ${lanPort}).`}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-brand-600" />
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  {isAr ? 'ربط الهاتف عبر المتصفح (بديل)' : 'Connect via Browser (Fallback)'}
                </h2>
              </div>

              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                  hostReady
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                }`}
              >
                {hostReady ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                <span>
                  {hostReady
                    ? isAr
                      ? `قناة المتصفح جاهزة (${activePhones.length} متصل)`
                      : `Room Ready (${activePhones.length} connected)`
                    : hostError || (isAr ? 'جاري تهيئة قناة الربط...' : 'Initializing host room...')}
                </span>
              </div>

              {browserQrUrl ? (
                <div className="p-3 rounded-2xl bg-white border border-slate-200 shadow-sm">
                  <img src={browserQrUrl} alt="PharPlus Browser QR" className="w-48 h-48" />
                </div>
              ) : (
                <div className="w-48 h-48 rounded-2xl bg-slate-100 dark:bg-slate-900 animate-pulse" />
              )}

              <div className="space-y-1">
                <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {isAr ? 'كود الربط اليدوي:' : 'Room Code:'}
                </div>
                <div className="text-2xl font-mono font-black tracking-widest text-brand-600 dark:text-brand-400">
                  {roomCode}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => copyText('browser', joinUrl)}
                  className="flex-1 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  {copiedKey === 'browser' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedKey === 'browser'
                      ? isAr
                        ? 'تم النسخ!'
                        : 'Copied!'
                      : isAr
                      ? 'نسخ رابط الربط'
                      : 'Copy Link'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onRestartHost}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1"
                  title={isAr ? 'إعادة تنشيط الاتصال' : 'Reconnect Host'}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {isAr
                  ? 'خيار احتياطي عبر الإنترنت في حال تعذر استخدام تطبيق الأندرويد على الشبكة المحلية.'
                  : 'Internet fallback option when local LAN Android app cannot be used.'}
              </p>
            </>
          )}
        </div>

        {/* Connected Phones + Live Log */}
        <div className="lg:col-span-2 space-y-5">
          {/* Connected Phones List */}
          <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {isAr
                ? `الهواتف المتصلة حالياً (${connectedPhones.length})`
                : `Connected Phones (${connectedPhones.length})`}
            </h3>

            {connectedPhones.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {isAr
                  ? 'لا توجد هواتف متصلة حالياً. افتح تطبيق PharPlus Scanner على هاتفك وامسح الـ QR Code للبدء.'
                  : 'No phones connected yet. Open PharPlus Scanner on your phone and scan the QR code.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {connectedPhones.map((ph) => (
                  <div
                    key={ph.peerId}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      ph.online
                        ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 opacity-70'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-extrabold text-slate-900 dark:text-white">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            ph.online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                          }`}
                        />
                        <span className="truncate">{ph.deviceName}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                            ph.transport === 'lan_app'
                              ? 'bg-brand-100 dark:bg-brand-950 text-brand-700 dark:text-brand-300'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {ph.transport === 'lan_app'
                            ? isAr
                              ? 'تطبيق Wi-Fi'
                              : 'Wi-Fi App'
                            : isAr
                            ? 'متصفح'
                            : 'Browser'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {isAr ? 'الرف:' : 'Shelf:'} <strong>{ph.sectionName || '-'}</strong> •{' '}
                        {isAr ? 'مسحات:' : 'Scans:'} <strong>{ph.scanCount}</strong>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDisconnectPhone(ph.peerId)}
                      className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title={isAr ? 'فصل الهاتف' : 'Disconnect'}
                    >
                      <UserX className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Scan Feed */}
          <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {isAr ? 'سجل المسح اللحظي (كل الأجهزة)' : 'Live Scan Feed (All Devices)'}
            </h3>

            {scanLogs.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                {isAr ? 'لم يتم تسجيل عمليات مسح بعد.' : 'No scans logged yet.'}
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/70">
                {scanLogs.slice(0, 40).map((ev) => (
                  <div key={ev.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {ev.productName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {ev.deviceName} • {ev.sectionName} •{' '}
                        <span className="font-mono">{ev.parsedCode || ev.rawCode}</span>
                      </div>
                    </div>
                    <div className="text-end flex-shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-black ${
                          ev.status === 'locked_blocked'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                            : ev.status === 'unknown_added'
                            ? 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-200'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-200'
                        }`}
                      >
                        {ev.status === 'locked_blocked'
                          ? isAr
                            ? 'مثبّت (مرفوض)'
                            : 'Locked'
                          : ev.qtyDelta > 0
                          ? `+${ev.qtyDelta}`
                          : ev.qtyDelta}
                      </span>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(ev.timestamp).toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
