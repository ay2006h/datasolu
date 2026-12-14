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
} from 'lucide-react';
import { StocktakeConnectedPhone, StocktakeScanEvent } from '../../types';

interface StocktakePhoneConnectModalProps {
  roomCode: string;
  hostReady: boolean;
  hostError?: string;
  blindCount: boolean;
  connectedPhones: StocktakeConnectedPhone[];
  scanLogs: StocktakeScanEvent[];
  isAr: boolean;
  onToggleBlindCount: () => void;
  onDisconnectPhone: (peerId: string) => void;
  onRestartHost: () => void;
}

export const StocktakePhoneConnectModal: React.FC<StocktakePhoneConnectModalProps> = ({
  roomCode,
  hostReady,
  hostError,
  blindCount,
  connectedPhones,
  scanLogs,
  isAr,
  onToggleBlindCount,
  onDisconnectPhone,
  onRestartHost,
}) => {
  const [qrUrl, setQrUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?mode=stocktake&join=${roomCode}`
      : '';

  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => setQrUrl(url))
      .catch(() => {});
  }, [joinUrl]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const activePhones = connectedPhones.filter((p) => p.online);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* QR Code & Join Card */}
        <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-4 flex flex-col items-center text-center">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-brand-600" />
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              {isAr ? 'ربط هاتف أو أكثر بالجرد (QR Code)' : 'Connect One or More Phones (QR)'}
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
                  ? `الغرفة جاهزة للربط (${activePhones.length} هاتف متصل)`
                  : `Room Ready (${activePhones.length} connected)`
                : hostError || (isAr ? 'جاري تهيئة قناة الربط...' : 'Initializing host room...')}
            </span>
          </div>

          {qrUrl ? (
            <div className="p-3 rounded-2xl bg-white border border-slate-200 shadow-sm">
              <img src={qrUrl} alt="PharPlus QR" className="w-48 h-48" />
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
              onClick={copyLink}
              className="flex-1 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isAr ? 'تم النسخ!' : 'Copied!') : (isAr ? 'نسخ رابط الربط' : 'Copy Link')}</span>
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

          {/* Blind Count Toggle */}
          <button
            type="button"
            onClick={onToggleBlindCount}
            className={`w-full p-3 rounded-xl border text-xs font-extrabold flex items-center justify-between transition-colors ${
              blindCount
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {blindCount ? <EyeOff className="w-4 h-4 text-amber-600" /> : <Eye className="w-4 h-4 text-emerald-600" />}
              <span>{isAr ? 'وضع الجرد الأعمى للهواتف' : 'Blind Count on Phones'}</span>
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-slate-800 text-[11px]">
              {blindCount ? (isAr ? 'مفعّل' : 'ON') : (isAr ? 'إظهار الرصيد' : 'OFF')}
            </span>
          </button>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isAr
              ? 'افتح الكاميرا على أي عدد من الهواتف وامسح الـ QR Code (يدعم WiFi و 4G بدون تثبيت تطبيق). كل هاتف يختار الرف الذي يجرده وتُجمع النتائج هنا لحظياً.'
              : 'Scan QR from any number of phones over WiFi or 4G. Each phone picks its shelf and counts sync live here.'}
          </p>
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
                  ? 'لا توجد هواتف متصلة حالياً. امسح الـ QR Code من هاتفك للبدء.'
                  : 'No phones connected yet. Scan the QR code from a phone to begin.'}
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
                          ? isAr ? 'مثبّت (مرفوض)' : 'Locked'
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
