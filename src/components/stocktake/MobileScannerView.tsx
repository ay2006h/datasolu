import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  Wifi,
  WifiOff,
  RotateCcw,
  Plus,
  Send,
  Pill,
  Layers,
  AlertCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { StocktakePeerHostMessage, StocktakeSection } from '../../types';
import { StocktakePeerClient } from '../../utils/stocktakePeerSync';
import { playScanSound } from '../../utils/soundFeedback';
import { extractGtinFromScan } from '../../utils/gs1Parser';

interface MobileScannerViewProps {
  roomCode: string;
  isAr: boolean;
}

interface RecentMobileScan {
  requestId: string;
  productName: string;
  parsedCode: string;
  qty: number;
  sectionId: string;
  sectionName: string;
  ok: boolean;
  blockedByLock?: boolean;
  isUnknown?: boolean;
  sectionQty?: number;
  totalCountedQty?: number;
  systemStock?: number;
  diffQty?: number;
  message: string;
  timestamp: number;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.DATA_MATRIX,
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODE_39,
];

const READER_ELEMENT_ID = 'pharplus-mobile-qr-reader';

export const MobileScannerView: React.FC<MobileScannerViewProps> = ({ roomCode, isAr }) => {
  const [deviceName, setDeviceName] = useState<string>(() => {
    try {
      return localStorage.getItem('pharplus_phone_name_v1') || (isAr ? 'هاتف صيدلي' : 'Pharmacist Phone');
    } catch {
      return isAr ? 'هاتف صيدلي' : 'Pharmacist Phone';
    }
  });
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'disconnected' | 'error'>('connecting');
  const [connError, setConnError] = useState<string>('');
  const [branchName, setBranchName] = useState<string>('');
  const [blindCount, setBlindCount] = useState<boolean>(false);
  const [sections, setSections] = useState<StocktakeSection[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const [newShelfName, setNewShelfName] = useState('');
  const [showAddShelf, setShowAddShelf] = useState(false);

  const [scanQty, setScanQty] = useState<number>(1);
  const [manualCode, setManualCode] = useState<string>('');
  const [pendingQueue, setPendingQueue] = useState<number>(0);

  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [recentScans, setRecentScans] = useState<RecentMobileScan[]>([]);

  const clientRef = useRef<StocktakePeerClient | null>(null);
  const qrRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const activeSectionRef = useRef<string>(activeSectionId);
  const deviceNameRef = useRef<string>(deviceName);
  const scanQtyRef = useRef<number>(scanQty);

  useEffect(() => {
    activeSectionRef.current = activeSectionId;
  }, [activeSectionId]);

  useEffect(() => {
    deviceNameRef.current = deviceName;
    try {
      localStorage.setItem('pharplus_phone_name_v1', deviceName);
    } catch {
      // ignore
    }
  }, [deviceName]);

  useEffect(() => {
    scanQtyRef.current = scanQty;
  }, [scanQty]);

  const connectClient = useCallback(() => {
    clientRef.current?.destroy();
    const client = new StocktakePeerClient(roomCode, {
      onStatusChange: (status, err) => {
        setConnStatus(status);
        setConnError(err || '');
      },
      onWelcome: (msg) => {
        setBranchName(msg.branchName);
        setBlindCount(msg.blindCount);
        setSections(msg.sections);
        setActiveSectionId((prev) =>
          prev && msg.sections.some((s) => s.id === prev) ? prev : msg.sections[0]?.id || ''
        );
      },
      onSectionsSync: (msg) => {
        setSections(msg.sections);
        setBlindCount(msg.blindCount);
        setActiveSectionId((prev) =>
          prev && msg.sections.some((s) => s.id === prev) ? prev : msg.sections[0]?.id || ''
        );
      },
      onScanAck: (ack: Extract<StocktakePeerHostMessage, { type: 'SCAN_ACK' }>) => {
        if (ack.blockedByLock) {
          playScanSound('locked');
        } else if (!ack.ok) {
          playScanSound('error');
        } else if (ack.isUnknown) {
          playScanSound('unknown');
        } else {
          playScanSound('success');
        }

        setRecentScans((prev) => {
          const entry: RecentMobileScan = {
            requestId: ack.requestId,
            productName: ack.productName,
            parsedCode: ack.parsedCode,
            qty: scanQtyRef.current,
            sectionId: ack.sectionId,
            sectionName: ack.sectionName,
            ok: ack.ok,
            blockedByLock: ack.blockedByLock,
            isUnknown: ack.isUnknown,
            sectionQty: ack.sectionQty,
            totalCountedQty: ack.totalCountedQty,
            systemStock: ack.systemStock,
            diffQty: ack.diffQty,
            message: ack.message,
            timestamp: Date.now(),
          };
          return [entry, ...prev].slice(0, 15);
        });
      },
      onQueueChange: setPendingQueue,
    });
    clientRef.current = client;
    client.connect({
      type: 'CLIENT_HELLO',
      deviceName: deviceNameRef.current,
      sectionId: activeSectionRef.current,
    });
  }, [roomCode]);

  useEffect(() => {
    connectClient();
    return () => {
      clientRef.current?.destroy();
    };
  }, [connectClient]);

  const stopCamera = useCallback(async () => {
    const inst = qrRef.current;
    if (inst) {
      try {
        if (inst.isScanning) await inst.stop();
      } catch {
        // ignore
      }
      try {
        inst.clear();
      } catch {
        // ignore
      }
      qrRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const sendScanToHost = useCallback((rawCode: string, qty: number) => {
    const clean = rawCode.trim();
    if (!clean) return;
    const secId = activeSectionRef.current;
    if (!secId) return;
    const reqId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    clientRef.current?.send({
      type: 'CLIENT_SCAN',
      requestId: reqId,
      rawCode: clean,
      qty,
      sectionId: secId,
      deviceName: deviceNameRef.current || 'Phone',
    });
  }, []);

  const startCamera = async () => {
    setCameraError('');
    await stopCamera();
    try {
      const scanner = new Html5Qrcode(READER_ELEMENT_ID, {
        formatsToSupport: SUPPORTED_FORMATS,
        verbose: false,
      });
      qrRef.current = scanner;
      await scanner.start(
        { facingMode: 'environment' },
        {
          fps: 12,
          qrbox: { width: 250, height: 180 },
          aspectRatio: 1.333,
        },
        (decodedText) => {
          const parsed = extractGtinFromScan(decodedText);
          const dedupeKey = parsed.code || decodedText;
          const now = Date.now();
          if (
            lastScanRef.current.text === dedupeKey &&
            now - lastScanRef.current.at < 1300
          ) {
            return;
          }
          lastScanRef.current = { text: dedupeKey, at: now };
          sendScanToHost(decodedText, scanQtyRef.current);
        },
        () => {
          // frame without barcode - ignore
        }
      );
      setCameraActive(true);
    } catch (err: any) {
      setCameraError(
        err?.message ||
          (isAr
            ? 'تعذّر فتح الكاميرا — تأكد من منح صلاحية الكاميرا وفتح الموقع عبر HTTPS.'
            : 'Camera access failed. Ensure HTTPS and camera permissions.')
      );
      setCameraActive(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    sendScanToHost(manualCode, scanQty);
    setManualCode('');
  };

  const handleCreateShelf = () => {
    const clean = newShelfName.trim();
    if (!clean) return;
    clientRef.current?.send({
      type: 'CLIENT_CREATE_SECTION',
      requestId: `sec_${Date.now()}`,
      name: clean,
      deviceName,
    });
    setNewShelfName('');
    setShowAddShelf(false);
  };

  const handleUndo = (scan: RecentMobileScan) => {
    clientRef.current?.send({
      type: 'CLIENT_UNDO_SCAN',
      requestId: `undo_${Date.now()}`,
      parsedCode: scan.parsedCode,
      qty: scan.qty,
      sectionId: scan.sectionId,
      deviceName,
    });
  };

  const latest = recentScans[0];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-3 sm:p-4 space-y-3 max-w-lg mx-auto font-cairo">
      {/* Header */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center flex-shrink-0">
            <Pill className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-black truncate">
              PharPlus • {branchName || (isAr ? 'ماسح الجرد' : 'Stocktake Scanner')}
            </div>
            <div className="text-[11px] text-slate-400">
              {isAr ? `غرفة ${roomCode}` : `Room ${roomCode}`}
              {pendingQueue > 0 ? ` • ${pendingQueue} ${isAr ? 'معلق' : 'queued'}` : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={connectClient}
          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 border ${
            connStatus === 'connected'
              ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
              : 'bg-rose-950/60 border-rose-700 text-rose-300'
          }`}
        >
          {connStatus === 'connected' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span>
            {connStatus === 'connected'
              ? isAr ? 'متصل' : 'Connected'
              : connStatus === 'connecting'
              ? isAr ? 'يتصل...' : 'Connecting'
              : isAr ? 'إعادة ربط' : 'Reconnect'}
          </span>
        </button>
      </div>

      {connError && (
        <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-xs font-bold">
          {connError}
        </div>
      )}

      {/* Device Name & Active Shelf */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">
              {isAr ? 'اسم الجهاز / الصيدلي' : 'Device / Pharmacist'}
            </label>
            <input
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              onBlur={() =>
                clientRef.current?.send({
                  type: 'CLIENT_HELLO',
                  deviceName,
                  sectionId: activeSectionId,
                })
              }
              className="w-full px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 block mb-1">
              {isAr ? 'الكمية لكل مسحة' : 'Qty per scan'}
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setScanQty((q) => Math.max(1, q - 1))}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 font-black text-xs"
              >
                -
              </button>
              <input
                type="number"
                min={0.1}
                step="any"
                value={scanQty}
                onChange={(e) => setScanQty(Math.max(0.1, Number(e.target.value) || 1))}
                className="w-full py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-center text-xs font-black"
              />
              <button
                type="button"
                onClick={() => setScanQty((q) => q + 1)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 font-black text-xs"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
              <Layers className="w-3 h-3 text-brand-400" />
              <span>{isAr ? 'القسم / الرف النشط' : 'Active Shelf / Section'}</span>
            </label>
            <button
              type="button"
              onClick={() => setShowAddShelf((v) => !v)}
              className="text-[11px] font-extrabold text-brand-400"
            >
              {isAr ? '+ رف جديد' : '+ New Shelf'}
            </button>
          </div>
          <select
            value={activeSectionId}
            onChange={(e) => {
              setActiveSectionId(e.target.value);
              clientRef.current?.send({
                type: 'CLIENT_HELLO',
                deviceName,
                sectionId: e.target.value,
              });
            }}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-extrabold"
          >
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {showAddShelf && (
            <div className="flex items-center gap-1.5 mt-2">
              <input
                type="text"
                value={newShelfName}
                onChange={(e) => setNewShelfName(e.target.value)}
                placeholder={isAr ? 'اسم الرف الجديد...' : 'Shelf name...'}
                className="flex-1 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs"
              />
              <button
                type="button"
                onClick={handleCreateShelf}
                className="px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-extrabold"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Camera Scanner */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-black">
            {isAr ? 'كاميرا مسح الباركود (GS1 DataMatrix + EAN)' : 'Camera Barcode Scanner'}
          </span>
          <button
            type="button"
            onClick={cameraActive ? stopCamera : startCamera}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 ${
              cameraActive ? 'bg-rose-600 text-white' : 'bg-brand-600 text-white'
            }`}
          >
            {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            <span>{cameraActive ? (isAr ? 'إيقاف الكاميرا' : 'Stop Camera') : (isAr ? 'تشغيل الكاميرا' : 'Start Camera')}</span>
          </button>
        </div>

        <div
          id={READER_ELEMENT_ID}
          className={`w-full rounded-xl overflow-hidden bg-black ${cameraActive ? 'min-h-[230px]' : 'h-0'}`}
        />

        {cameraError && (
          <div className="p-2 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-xs">
            {cameraError}
          </div>
        )}

        {/* Manual / Bluetooth Input */}
        <form onSubmit={handleManualSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder={isAr ? 'أو امسح بسكانر بلوتوث / اكتب الباركود...' : 'Or Bluetooth scanner / type barcode...'}
            dir="ltr"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono"
          />
          <button
            type="submit"
            disabled={!manualCode.trim()}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* Latest Scan Feedback Card */}
      {latest && (
        <div
          className={`rounded-2xl border p-3.5 space-y-1.5 ${
            latest.blockedByLock
              ? 'bg-amber-950/60 border-amber-700 text-amber-100'
              : !latest.ok
              ? 'bg-rose-950/60 border-rose-700 text-rose-100'
              : latest.isUnknown
              ? 'bg-purple-950/60 border-purple-700 text-purple-100'
              : 'bg-emerald-950/60 border-emerald-700 text-emerald-100'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {latest.blockedByLock ? (
                <Lock className="w-4 h-4 text-amber-400 flex-shrink-0" />
              ) : latest.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              )}
              <span className="font-black text-sm truncate">{latest.productName}</span>
            </div>
            <span className="text-[11px] font-mono opacity-80">{latest.parsedCode}</span>
          </div>

          <div className="text-xs opacity-90">{latest.message}</div>

          {latest.ok && (
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold pt-1">
              <span>
                {isAr ? 'الرف:' : 'Shelf:'} {latest.sectionQty}
              </span>
              <span>
                {isAr ? 'إجمالي الصنف:' : 'Total:'} {latest.totalCountedQty}
              </span>
              {!blindCount && latest.systemStock !== undefined && (
                <span>
                  {isAr ? 'جوليب:' : 'Sys:'} {latest.systemStock} ({isAr ? 'الفرق:' : 'Diff:'}{' '}
                  {(latest.diffQty ?? 0) > 0 ? `+${latest.diffQty}` : latest.diffQty})
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Recent 15 Scans */}
      {recentScans.length > 0 && (
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3 space-y-2">
          <div className="text-xs font-black text-slate-300">
            {isAr ? 'آخر المسحات من هذا الهاتف' : 'Recent Scans from This Phone'}
          </div>
          <div className="divide-y divide-slate-800 max-h-52 overflow-y-auto">
            {recentScans.map((sc) => (
              <div key={sc.requestId} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-bold truncate">{sc.productName}</div>
                  <div className="text-[10px] text-slate-400">
                    {sc.sectionName} • {sc.parsedCode}
                  </div>
                </div>
                {sc.ok && !sc.blockedByLock && (
                  <button
                    type="button"
                    onClick={() => handleUndo(sc)}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold flex items-center gap-1 text-slate-300 flex-shrink-0"
                    title={isAr ? 'تراجع' : 'Undo'}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isAr ? 'تراجع' : 'Undo'}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
