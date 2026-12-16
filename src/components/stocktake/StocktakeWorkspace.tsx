import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardCheck,
  RefreshCw,
  FileSpreadsheet,
  Smartphone,
  Lock,
  Archive,
  PlusCircle,
  Upload,
  EyeOff,
  Eye,
  Trash2,
  FolderOpen,
  Download,
  X,
  StopCircle,
  Play,
  Clock,
  Server,
  ArrowLeft,
  RotateCcw,
  ArchiveRestore,
  GitMerge,
} from 'lucide-react';
import {
  BranchAnalyticsSnapshot,
  StocktakeCatalogProduct,
  StocktakeConnectedPhone,
  StocktakeSession,
  StocktakeSyncStore,
} from '../../types';
import {
  addCatalogProductAndCount,
  addSectionToSession,
  addUnknownBarcodeAndCount,
  applyProductCountDelta,
  commitProductSectionCount,
  computeAllStocktakeItems,
  computeStocktakeSummary,
  createStocktakeSessionFromSnapshot,
  createStocktakeSessionFromWorkbook,
  deleteSectionFromSession,
  getStocktakeSessionStatus,
  isSectionLocked,
  isSessionActive,
  isSessionReadOnly,
  lockAllCountedInSession,
  mergeStocktakeSessions,
  refreshSessionCatalogFromSnapshot,
  renameSectionInSession,
  roundQty,
  setItemSectionQtyInSession,
  setItemTotalQtyInSession,
  StocktakeMergeMode,
  toggleItemLockInSession,
} from '../../utils/stocktakeEngine';
import {
  checkLocalStocktakeStoreMeta,
  exportStocktakeSessionJson,
  loadLocalStocktakeStore,
  normalizeSessionLifecycle,
  pushStocktakeStoreToLocalServer,
  syncStocktakeStoreWithLocalServer,
} from '../../utils/stocktakeStorage';
import { buildCatalogBarcodeIndex, matchCodeInBarcodeIndex } from '../../utils/gs1Parser';
import { exportStocktakeToExcel } from '../../utils/stocktakeExcelExporter';
import { generateRoomCode, StocktakePeerHost } from '../../utils/stocktakePeerSync';
import {
  clearStocktakeLanHub,
  disconnectStocktakeLanPhone,
  fetchFullStocktakeCatalogFromJuleb,
  lookupBarcodeInJuleb,
  pollStocktakeLanEvents,
  pushStocktakeHostSync,
  respondStocktakeLookup,
} from '../../utils/localServerBridge';
import { parseExcelFile } from '../../utils/excelParser';
import { playScanSound } from '../../utils/soundFeedback';
import { StocktakeDashboard } from './StocktakeDashboard';
import { StocktakeSectionsAndScan } from './StocktakeSectionsAndScan';
import { StocktakeItemsTable } from './StocktakeItemsTable';
import { StocktakePhoneConnectModal } from './StocktakePhoneConnectModal';
import { MobileScannerView } from './MobileScannerView';
import { ScanLookupPayload } from './ScanQuantityModal';

interface StocktakeWorkspaceProps {
  activeSubTab: string;
  setActiveSubTab: (tab: string) => void;
  liveSnapshot: BranchAnalyticsSnapshot | null;
  extensionReady: boolean;
  syncingLive: boolean;
  onTriggerSync: () => void;
  isAr: boolean;
}

export const StocktakeWorkspace: React.FC<StocktakeWorkspaceProps> = ({
  activeSubTab,
  setActiveSubTab,
  liveSnapshot,
  extensionReady,
  syncingLive,
  onTriggerSync,
  isAr,
}) => {
  const joinRoomCode = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const j = params.get('join');
    return j && j.trim() ? j.trim() : null;
  }, []);

  const [sessions, setSessions] = useState<StocktakeSession[]>([]);
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(null);
  const [viewingSessionId, setViewingSessionId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeFirstId, setMergeFirstId] = useState<string>('');
  const [mergeSecondId, setMergeSecondId] = useState<string>('');
  const [mergeMode, setMergeMode] = useState<StocktakeMergeMode>('sum');
  const [mergeTitle, setMergeTitle] = useState<string>('');
  const [localServerOnline, setLocalServerOnline] = useState(false);
  const [manualSyncingServer, setManualSyncingServer] = useState(false);
  const [fetchingFullCatalog, setFetchingFullCatalog] = useState(false);
  const [catalogNotice, setCatalogNotice] = useState<{
    type: 'ok' | 'warn';
    text: string;
  } | null>(null);

  // PeerJS Host State
  const [roomCode, setRoomCode] = useState<string>(() => generateRoomCode());
  const [hostReady, setHostReady] = useState(false);
  const [hostError, setHostError] = useState<string | undefined>(undefined);
  const [connectedPhones, setConnectedPhones] = useState<StocktakeConnectedPhone[]>([]);

  // Local Wi-Fi LAN Hub State (Port 8085)
  const [lanHubReady, setLanHubReady] = useState(false);
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [lanPort, setLanPort] = useState<number>(8085);
  const [lanPhones, setLanPhones] = useState<StocktakeConnectedPhone[]>([]);

  const hostRef = useRef<StocktakePeerHost | null>(null);
  const activeSessionRef = useRef<StocktakeSession | null>(null);
  const sessionsRef = useRef<StocktakeSession[]>([]);
  const activeSessionIdRef = useRef<string | null>(null);
  const deletedIdsRef = useRef<Record<string, number>>({});
  const storeUpdatedAtRef = useRef<number>(0);
  const lastServerMetaAtRef = useRef<number>(0);
  const extensionReadyRef = useRef<boolean>(extensionReady);
  const lastPushedCatalogSigRef = useRef<string>('');
  const lastLanSeqRef = useRef<number>(0);
  const processedLanEventIdsRef = useRef<Set<string>>(new Set());
  const handledLookupIdsRef = useRef<Set<string>>(new Set());
  const roomCodeRef = useRef<string>(roomCode);

  useEffect(() => {
    extensionReadyRef.current = extensionReady;
  }, [extensionReady]);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  const activeSession = useMemo(() => {
    if (!activeSessionId) return null;
    const found = sessions.find((s) => s.id === activeSessionId) || null;
    return found && isSessionActive(found) ? found : null;
  }, [sessions, activeSessionId]);

  const displayedSession = useMemo(() => {
    if (activeSession) return activeSession;
    if (viewingSessionId) return sessions.find((s) => s.id === viewingSessionId) || null;
    return null;
  }, [activeSession, viewingSessionId, sessions]);

  const isReadOnly = displayedSession ? isSessionReadOnly(displayedSession) : true;

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  const applyStoreState = useCallback((store: StocktakeSyncStore) => {
    const normalized = (store.sessions || [])
      .filter((s) => !store.deletedIds?.[s.id])
      .map(normalizeSessionLifecycle);
    const validActive = store.activeSessionId
      ? normalized.find((s) => s.id === store.activeSessionId && isSessionActive(s))
      : null;

    sessionsRef.current = normalized;
    activeSessionIdRef.current = validActive ? validActive.id : null;
    activeSessionRef.current = validActive || null;
    deletedIdsRef.current = store.deletedIds || {};
    storeUpdatedAtRef.current = store.updatedAt || Date.now();

    setSessions(normalized);
    setActiveSessionIdState(validActive ? validActive.id : null);
    setViewingSessionId((prev) =>
      prev && normalized.some((s) => s.id === prev) ? prev : null
    );
  }, []);

  const persistStore = useCallback(
    (
      nextSessions: StocktakeSession[],
      nextActiveId: string | null,
      nextDeletedIds: Record<string, number>,
      immediate = false
    ) => {
      const now = Date.now();
      const validActive = nextActiveId
        ? nextSessions.find((s) => s.id === nextActiveId && isSessionActive(s))?.id || null
        : null;
      const store: StocktakeSyncStore = {
        sessions: nextSessions,
        activeSessionId: validActive,
        deletedIds: nextDeletedIds,
        updatedAt: now,
      };
      sessionsRef.current = nextSessions;
      activeSessionIdRef.current = validActive;
      deletedIdsRef.current = nextDeletedIds;
      storeUpdatedAtRef.current = now;
      if (immediate) {
        lastServerMetaAtRef.current = now;
      }
      pushStocktakeStoreToLocalServer(store, { immediate }).then((ok) => {
        if (ok && immediate) setLocalServerOnline(true);
      });
    },
    []
  );

  // Initial load from IndexedDB + ALWAYS sync with Local Server so any browser sees all sessions
  useEffect(() => {
    if (joinRoomCode) {
      setLoaded(true);
      return;
    }
    let cancelled = false;
    (async () => {
      const localStore = await loadLocalStocktakeStore();
      if (cancelled) return;
      applyStoreState(localStore);

      const syncRes = await syncStocktakeStoreWithLocalServer(localStore);
      if (cancelled) return;
      setLocalServerOnline(syncRes.serverOnline);
      if (syncRes.serverOnline) {
        lastServerMetaAtRef.current = syncRes.store.updatedAt || Date.now();
        applyStoreState(syncRes.store);
      }
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [joinRoomCode, applyStoreState]);

  // Background cross-browser sync poll (every 4s)
  useEffect(() => {
    if (!loaded || joinRoomCode) return;
    let cancelled = false;
    const interval = setInterval(async () => {
      if (cancelled) return;
      const meta = await checkLocalStocktakeStoreMeta();
      if (cancelled) return;
      setLocalServerOnline(meta.ok);
      if (!meta.ok) return;
      if (meta.updatedAt > lastServerMetaAtRef.current && meta.updatedAt > storeUpdatedAtRef.current) {
        lastServerMetaAtRef.current = meta.updatedAt;
        const syncRes = await syncStocktakeStoreWithLocalServer({
          sessions: sessionsRef.current,
          activeSessionId: activeSessionIdRef.current,
          deletedIds: deletedIdsRef.current,
          updatedAt: storeUpdatedAtRef.current,
        });
        if (!cancelled && syncRes.changed) {
          applyStoreState(syncRes.store);
        }
      }
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [loaded, joinRoomCode, applyStoreState]);

  const handleManualServerSync = async () => {
    setManualSyncingServer(true);
    try {
      const syncRes = await syncStocktakeStoreWithLocalServer({
        sessions: sessionsRef.current,
        activeSessionId: activeSessionIdRef.current,
        deletedIds: deletedIdsRef.current,
        updatedAt: storeUpdatedAtRef.current,
      });
      setLocalServerOnline(syncRes.serverOnline);
      if (syncRes.serverOnline) {
        lastServerMetaAtRef.current = syncRes.store.updatedAt || Date.now();
        applyStoreState(syncRes.store);
      }
    } finally {
      setManualSyncingServer(false);
    }
  };

  const updateActiveSession = useCallback(
    (updater: (prev: StocktakeSession) => StocktakeSession): StocktakeSession | null => {
      const current = activeSessionRef.current;
      if (!current || isSessionReadOnly(current)) return null;
      const next = normalizeSessionLifecycle(updater(current));
      if (isSessionReadOnly(next)) return null;
      activeSessionRef.current = next;
      const nextList = sessionsRef.current.map((s) => (s.id === next.id ? next : s));
      setSessions(nextList);
      persistStore(nextList, next.id, deletedIdsRef.current, false);
      return next;
    },
    [persistStore]
  );

  const computedItems = useMemo(() => {
    if (!displayedSession) return [];
    return computeAllStocktakeItems(displayedSession);
  }, [displayedSession]);

  const summary = useMemo(() => {
    if (!displayedSession) return null;
    return computeStocktakeSummary(computedItems, displayedSession.sections);
  }, [computedItems, displayedSession?.sections]);

  // Core scan handler shared by PC scanner and connected phones
  const processBarcodeScan = useCallback(
    async (params: {
      rawCode: string;
      qty: number;
      sectionId: string;
      deviceName: string;
      source: 'pc_scanner' | 'phone_camera';
      autoRegisterUnknown: boolean;
    }): Promise<{
      ok: boolean;
      blockedByLock?: boolean;
      isUnknown?: boolean;
      notFound?: boolean;
      productName: string;
      parsedCode: string;
      sectionQty: number;
      totalCountedQty: number;
      systemStock?: number;
      diffQty?: number;
      message: string;
    }> => {
      const cur = activeSessionRef.current;
      if (!cur || isSessionReadOnly(cur)) {
        return {
          ok: false,
          productName: '',
          parsedCode: params.rawCode,
          sectionQty: 0,
          totalCountedQty: 0,
          message: isAr ? 'لا توجد جلسة جرد نشطة.' : 'No active stocktake session.',
        };
      }

      const idx = buildCatalogBarcodeIndex(cur.products);
      const match = matchCodeInBarcodeIndex(params.rawCode, idx);

      if (match.productKey) {
        const prod = cur.products.find((p) => p.key === match.productKey)!;
        let res = {
          session: cur,
          blockedByLock: false,
          newSectionQty: 0,
          newTotalQty: 0,
        };

        updateActiveSession((latest) => {
          res = applyProductCountDelta(latest, {
            productKey: prod.key,
            sectionId: params.sectionId,
            delta: params.qty,
            rawCode: params.rawCode,
            parsedCode: match.parsed.code,
            deviceName: params.deviceName,
            source: params.source,
          });
          return res.session;
        });

        if (res.blockedByLock) {
          if (params.source === 'pc_scanner') playScanSound('locked');
          return {
            ok: false,
            blockedByLock: true,
            productName: prod.name,
            parsedCode: match.parsed.code,
            sectionQty: res.newSectionQty,
            totalCountedQty: res.newTotalQty,
            systemStock: prod.systemStock,
            diffQty: res.newTotalQty - prod.systemStock,
            message: isAr
              ? `الصنف «${prod.name}» مثبّت (مقفل) ولا يمكن تعديله.`
              : `"${prod.name}" is locked and cannot be modified.`,
          };
        }

        if (params.source === 'pc_scanner') playScanSound(prod.isUnknown ? 'unknown' : 'success');
        const diffQty = Math.round((res.newTotalQty - prod.systemStock) * 1000) / 1000;
        return {
          ok: true,
          isUnknown: Boolean(prod.isUnknown),
          productName: prod.name,
          parsedCode: match.parsed.code,
          sectionQty: res.newSectionQty,
          totalCountedQty: res.newTotalQty,
          systemStock: prod.systemStock,
          diffQty,
          message: isAr
            ? `تم احتساب +${params.qty} لـ «${prod.name}» (المعدود بالرف: ${res.newSectionQty} • الإجمالي: ${res.newTotalQty})`
            : `Counted +${params.qty} for "${prod.name}" (Shelf: ${res.newSectionQty}, Total: ${res.newTotalQty})`,
        };
      }

      // Live lookup in Juleb catalog (finds 0-stock items not in 90d sales snapshot)
      if (extensionReadyRef.current) {
        const lookup = await lookupBarcodeInJuleb(match.parsed.code || params.rawCode);
        if (lookup.ok && !lookup.notFound && lookup.product) {
          const jp = lookup.product;
          const catalogProd: StocktakeCatalogProduct = {
            key: `p_${jp.id}`,
            productId: jp.id,
            name: jp.name,
            code: jp.code || '',
            barcode: jp.barcode || match.parsed.code,
            gtin: jp.gtin || undefined,
            extraBarcodes: jp.extraBarcodes,
            category: jp.category || 'عام',
            salePrice: Number(jp.salePrice) || 0,
            costPrice: Number(jp.costPrice) || 0,
            systemStock: Number(jp.onHand) || 0,
            isUnknown: false,
          };

          let outSecQty = params.qty;
          let outTotalQty = params.qty;
          updateActiveSession((latest) => {
            const added = addCatalogProductAndCount(latest, catalogProd, {
              sectionId: params.sectionId,
              qty: params.qty,
              rawCode: params.rawCode,
              parsedCode: match.parsed.code,
              deviceName: params.deviceName,
              source: params.source,
            });
            outSecQty = added.newSectionQty;
            outTotalQty = added.newTotalQty;
            return added.session;
          });

          if (params.source === 'pc_scanner') playScanSound('success');
          const diffQty = Math.round((outTotalQty - catalogProd.systemStock) * 1000) / 1000;
          return {
            ok: true,
            productName: catalogProd.name,
            parsedCode: match.parsed.code,
            sectionQty: outSecQty,
            totalCountedQty: outTotalQty,
            systemStock: catalogProd.systemStock,
            diffQty,
            message: isAr
              ? `تم سحب الصنف من جوليب وعدّه: «${catalogProd.name}» (رصيد جوليب: ${catalogProd.systemStock} ← المعدود: ${outTotalQty})`
              : `Fetched from Juleb & counted "${catalogProd.name}" (Total: ${outTotalQty})`,
          };
        }
      }

      // Not found anywhere
      if (params.autoRegisterUnknown) {
        let addedName = '';
        let addedSecQty = params.qty;
        let addedTotalQty = params.qty;
        updateActiveSession((latest) => {
          const unk = addUnknownBarcodeAndCount(latest, {
            parsedCode: match.parsed.code,
            rawCode: params.rawCode,
            qty: params.qty,
            sectionId: params.sectionId,
            deviceName: params.deviceName,
            source: params.source,
          });
          addedName = unk.product.name;
          addedSecQty = unk.newSectionQty;
          addedTotalQty = unk.newTotalQty;
          return unk.session;
        });
        return {
          ok: true,
          isUnknown: true,
          productName: addedName,
          parsedCode: match.parsed.code,
          sectionQty: addedSecQty,
          totalCountedQty: addedTotalQty,
          systemStock: 0,
          diffQty: addedTotalQty,
          message: isAr
            ? `غير موجود في جوليب — تم تسجيله كـ «صنف غير معرّف» (${match.parsed.code})`
            : `Not in Juleb — registered as unknown item (${match.parsed.code})`,
        };
      }

      if (params.source === 'pc_scanner') playScanSound('error');
      return {
        ok: false,
        notFound: true,
        productName: match.parsed.code,
        parsedCode: match.parsed.code,
        sectionQty: 0,
        totalCountedQty: 0,
        message: isAr
          ? `الباركود (${match.parsed.code}) غير موجود في جوليب. يمكنك تسجيله كصنف غير معرّف.`
          : `Barcode (${match.parsed.code}) not found in Juleb. You can register it as unknown.`,
      };
    },
    [isAr, updateActiveSession]
  );

  const buildLookupPayload = useCallback(
    async (
      rawCode: string,
      sectionId: string,
      knownProductKey?: string
    ): Promise<ScanLookupPayload> => {
      const cur = activeSessionRef.current!;
      const sec = cur.sections.find((s) => s.id === sectionId) || cur.sections[0];
      const secId = sec?.id || sectionId;
      const secMap = new Map(cur.sections.map((s) => [s.id, s.name]));

      let product = knownProductKey
        ? cur.products.find((p) => p.key === knownProductKey) || null
        : null;

      let parsedCode = rawCode.trim();
      if (!product) {
        const idx = buildCatalogBarcodeIndex(cur.products);
        const match = matchCodeInBarcodeIndex(rawCode, idx);
        parsedCode = match.parsed.code || rawCode.trim();
        if (match.productKey) {
          product = cur.products.find((p) => p.key === match.productKey) || null;
        }
      }

      if (!product && parsedCode && extensionReadyRef.current) {
        const lookup = await lookupBarcodeInJuleb(parsedCode);
        if (lookup.ok && !lookup.notFound && lookup.product) {
          const jp = lookup.product;
          const fetched: StocktakeCatalogProduct = {
            key: `p_${jp.id}`,
            productId: jp.id,
            name: jp.name,
            code: jp.code || '',
            barcode: jp.barcode || parsedCode,
            gtin: jp.gtin || undefined,
            extraBarcodes: jp.extraBarcodes,
            category: jp.category || 'عام',
            salePrice: Number(jp.salePrice) || 0,
            costPrice: Number(jp.costPrice) || 0,
            systemStock: Number(jp.onHand) || 0,
            isUnknown: false,
          };
          updateActiveSession((latest) => {
            if (latest.products.some((x) => x.key === fetched.key)) return latest;
            return { ...latest, products: [fetched, ...latest.products] };
          });
          product = fetched;
        }
      }

      const latestSession = activeSessionRef.current || cur;
      const rec = product ? latestSession.records[product.key] : undefined;
      const currentSectionQty = rec ? roundQty(rec.sectionCounts[secId] || 0) : 0;
      let otherShelvesQty = 0;
      const otherParts: string[] = [];
      if (rec) {
        for (const [sid, qty] of Object.entries(rec.sectionCounts)) {
          if (sid === secId) continue;
          const q = roundQty(Number(qty) || 0);
          if (q > 0) {
            otherShelvesQty = roundQty(otherShelvesQty + q);
            otherParts.push(`${secMap.get(sid) || sid}: ${q}`);
          }
        }
      }

      return {
        found: Boolean(product),
        isUnknown: Boolean(product?.isUnknown),
        productKey: product?.key,
        productName: product ? product.name : parsedCode,
        rawCode,
        parsedCode,
        category: product?.category || (isAr ? 'غير معرّف' : 'Unknown'),
        salePrice: product?.salePrice || 0,
        costPrice: product?.costPrice || 0,
        systemStock: product?.systemStock || 0,
        sectionId: secId,
        sectionName: sec?.name || '',
        currentSectionQty,
        otherShelvesQty,
        otherShelvesSummary: otherParts.join(' • '),
        sectionLocked: isSectionLocked(rec, secId),
        currencyCode: latestSession.currencyCode,
      };
    },
    [isAr, updateActiveSession]
  );

  const commitModalCount = useCallback(
    (params: {
      productKey?: string;
      rawCode: string;
      parsedCode: string;
      sectionId: string;
      mode: 'set' | 'add';
      qty: number;
      lock: boolean;
      unlockFirst?: boolean;
      customName?: string;
      deviceName: string;
      source: 'pc_scanner' | 'pc_manual' | 'phone_camera' | 'phone_manual';
    }): {
      ok: boolean;
      blockedByLock?: boolean;
      isUnknown?: boolean;
      productName: string;
      sectionQty: number;
      totalCountedQty: number;
      systemStock: number;
      diffQty: number;
      message: string;
    } => {
      const cur = activeSessionRef.current;
      if (!cur || isSessionReadOnly(cur)) {
        return {
          ok: false,
          productName: params.parsedCode,
          sectionQty: 0,
          totalCountedQty: 0,
          systemStock: 0,
          diffQty: 0,
          message: isAr ? 'الجرد منتهٍ أو مؤرشف (للقراءة فقط).' : 'Stocktake is ended/archived (read-only).',
        };
      }
      if (params.productKey) {
        const prod = cur.products.find((p) => p.key === params.productKey);
        if (prod) {
          let res = {
            session: cur,
            blockedByLock: false,
            newSectionQty: 0,
            newTotalQty: 0,
            productName: prod.name,
          };
          updateActiveSession((latest) => {
            res = commitProductSectionCount(latest, {
              productKey: prod.key,
              sectionId: params.sectionId,
              mode: params.mode,
              qty: params.qty,
              lock: params.lock,
              unlockFirst: params.unlockFirst,
              rawCode: params.rawCode,
              parsedCode: params.parsedCode,
              deviceName: params.deviceName,
              source: params.source,
              customName: params.customName,
            });
            return res.session;
          });

          const effectiveName = res.productName || prod.name;

          if (res.blockedByLock) {
            return {
              ok: false,
              blockedByLock: true,
              isUnknown: Boolean(prod.isUnknown),
              productName: effectiveName,
              sectionQty: res.newSectionQty,
              totalCountedQty: res.newTotalQty,
              systemStock: prod.systemStock,
              diffQty: roundQty(res.newTotalQty - prod.systemStock),
              message: isAr
                ? `الصنف «${effectiveName}» مثبّت في هذا الرف.`
                : `"${effectiveName}" is locked in this shelf.`,
            };
          }

          const diffQty = roundQty(res.newTotalQty - prod.systemStock);
          return {
            ok: true,
            isUnknown: Boolean(prod.isUnknown),
            productName: effectiveName,
            sectionQty: res.newSectionQty,
            totalCountedQty: res.newTotalQty,
            systemStock: prod.systemStock,
            diffQty,
            message: isAr
              ? `تم حفظ${params.lock ? ' وتثبيت' : ''} «${effectiveName}» (الرف: ${res.newSectionQty} • الإجمالي: ${res.newTotalQty})`
              : `Saved${params.lock ? ' & locked' : ''} "${effectiveName}" (Shelf: ${res.newSectionQty}, Total: ${res.newTotalQty})`,
          };
        }
      }

      // Register unknown item and optionally lock this section
      let unkName = params.customName || params.parsedCode;
      let secQty = params.qty;
      let totalQty = params.qty;
      updateActiveSession((latest) => {
        const added = addUnknownBarcodeAndCount(latest, {
          parsedCode: params.parsedCode,
          rawCode: params.rawCode,
          qty: params.qty,
          sectionId: params.sectionId,
          deviceName: params.deviceName,
          source: params.source,
          customName: params.customName,
        });
        unkName = added.product.name;
        secQty = added.newSectionQty;
        totalQty = added.newTotalQty;
        if (params.lock) {
          return toggleItemLockInSession(added.session, added.product.key, true, params.sectionId);
        }
        return added.session;
      });

      return {
        ok: true,
        isUnknown: true,
        productName: unkName,
        sectionQty: secQty,
        totalCountedQty: totalQty,
        systemStock: 0,
        diffQty: totalQty,
        message: isAr
          ? `تم تسجيل وتثبيت صنف غير معرّف «${unkName}» (${secQty})`
          : `Registered unknown "${unkName}" (${secQty})`,
      };
    },
    [isAr, updateActiveSession]
  );

  // Start / Restart PeerJS Host (only when an ACTIVE session exists)
  const startHost = useCallback(
    (codeOverride?: string) => {
      hostRef.current?.destroy();
      const sCur = activeSessionRef.current;
      if (!sCur || !isSessionActive(sCur)) {
        hostRef.current = null;
        setHostReady(false);
        return;
      }
      const targetCode = codeOverride || roomCode;
      setHostReady(false);
      setHostError(undefined);
      const host = new StocktakePeerHost(targetCode, {
        getSessionMeta: () => {
          const s = activeSessionRef.current;
          return {
            title: s?.title || 'PharPlus Stocktake',
            branchName: s?.branchName || '',
            blindCount: Boolean(s?.blindCountForPhones),
            sections: s?.sections || [],
            currencyCode: s?.currencyCode || 'SAR',
          };
        },
        onClientLookup: async (_peerId, msg) => {
          const payload = await buildLookupPayload(msg.rawCode, msg.sectionId);
          const blind = Boolean(activeSessionRef.current?.blindCountForPhones);
          return {
            type: 'LOOKUP_RESULT',
            requestId: msg.requestId,
            found: payload.found,
            isUnknown: payload.isUnknown,
            productKey: payload.productKey,
            productName: payload.productName,
            parsedCode: payload.parsedCode,
            category: payload.category,
            salePrice: payload.salePrice,
            costPrice: payload.costPrice,
            sectionId: payload.sectionId,
            sectionName: payload.sectionName,
            currentSectionQty: payload.currentSectionQty,
            otherShelvesQty: payload.otherShelvesQty,
            otherShelvesSummary: payload.otherShelvesSummary,
            totalCountedQty: roundQty(payload.currentSectionQty + payload.otherShelvesQty),
            sectionLocked: payload.sectionLocked,
            systemStock: blind ? undefined : payload.systemStock,
            currencyCode: payload.currencyCode,
          };
        },
        onClientCommitCount: async (_peerId, msg) => {
          const cur = activeSessionRef.current;
          const sec = cur?.sections.find((s) => s.id === msg.sectionId) || cur?.sections[0];
          const secId = sec?.id || msg.sectionId;
          const res = commitModalCount({
            productKey: msg.productKey,
            rawCode: msg.rawCode,
            parsedCode: msg.parsedCode,
            sectionId: secId,
            mode: msg.mode,
            qty: msg.qty,
            lock: msg.lock,
            unlockFirst: msg.unlockFirst,
            customName: msg.customName,
            deviceName: msg.deviceName || 'Phone',
            source: 'phone_camera',
          });
          const blind = Boolean(activeSessionRef.current?.blindCountForPhones);
          return {
            type: 'SCAN_ACK',
            requestId: msg.requestId,
            ok: res.ok,
            blockedByLock: res.blockedByLock,
            isUnknown: res.isUnknown,
            productName: res.productName,
            parsedCode: msg.parsedCode,
            sectionId: secId,
            sectionName: sec?.name || '',
            sectionQty: res.sectionQty,
            totalCountedQty: res.totalCountedQty,
            systemStock: blind ? undefined : res.systemStock,
            diffQty: blind ? undefined : res.diffQty,
            locked: msg.lock,
            message: res.message,
          };
        },
        onClientScan: async (_peerId, msg) => {
          const cur = activeSessionRef.current;
          const sec = cur?.sections.find((s) => s.id === msg.sectionId) || cur?.sections[0];
          const secId = sec?.id || msg.sectionId;
          const res = await processBarcodeScan({
            rawCode: msg.rawCode,
            qty: msg.qty || 1,
            sectionId: secId,
            deviceName: msg.deviceName || 'Phone',
            source: 'phone_camera',
            autoRegisterUnknown: true,
          });
          const blind = Boolean(activeSessionRef.current?.blindCountForPhones);
          return {
            type: 'SCAN_ACK',
            requestId: msg.requestId,
            ok: res.ok,
            blockedByLock: res.blockedByLock,
            isUnknown: res.isUnknown,
            notFound: res.notFound,
            productName: res.productName,
            parsedCode: res.parsedCode,
            sectionId: secId,
            sectionName: sec?.name || '',
            sectionQty: res.sectionQty,
            totalCountedQty: res.totalCountedQty,
            systemStock: blind ? undefined : res.systemStock,
            diffQty: blind ? undefined : res.diffQty,
            locked: res.blockedByLock,
            message: res.message,
          };
        },
        onClientUndoScan: async (_peerId, msg) => {
          const cur = activeSessionRef.current;
          const sec = cur?.sections.find((s) => s.id === msg.sectionId) || cur?.sections[0];
          const secId = sec?.id || msg.sectionId;
          const res = await processBarcodeScan({
            rawCode: msg.parsedCode,
            qty: -Math.abs(msg.qty || 1),
            sectionId: secId,
            deviceName: msg.deviceName || 'Phone',
            source: 'phone_camera',
            autoRegisterUnknown: false,
          });
          return {
            type: 'SCAN_ACK',
            requestId: msg.requestId,
            ok: res.ok,
            blockedByLock: res.blockedByLock,
            productName: res.productName,
            parsedCode: res.parsedCode,
            sectionId: secId,
            sectionName: sec?.name || '',
            sectionQty: res.sectionQty,
            totalCountedQty: res.totalCountedQty,
            message: isAr ? `تم التراجع عن -${msg.qty}` : `Undone -${msg.qty}`,
          };
        },
        onClientCreateSection: (name) => {
          let created: any = null;
          updateActiveSession((latest) => {
            const added = addSectionToSession(latest, name);
            created = added.section;
            return added.session;
          });
          return created;
        },
        onPhonesChanged: setConnectedPhones,
        onHostStatusChange: (st) => {
          setHostReady(st.ready);
          setHostError(st.error);
          if (st.roomCode !== targetCode) setRoomCode(st.roomCode);
        },
      });
      hostRef.current = host;
      host.start();
    },
    [roomCode, processBarcodeScan, isAr, updateActiveSession, buildLookupPayload, commitModalCount]
  );

  // Initialize PeerJS Host ONLY when an active session is running; destroy immediately if ended/archived
  useEffect(() => {
    if (!activeSession || !isSessionActive(activeSession)) {
      hostRef.current?.destroy();
      hostRef.current = null;
      setHostReady(false);
      setConnectedPhones([]);
      return;
    }
    if (!hostRef.current) {
      startHost(roomCode);
    }
    return () => {
      hostRef.current?.destroy();
      hostRef.current = null;
    };
  }, [activeSession?.id]);

  // Broadcast section/blindCount updates to phones
  useEffect(() => {
    hostRef.current?.broadcastSections();
  }, [activeSession?.sections, activeSession?.blindCountForPhones]);

  const syncSessionToLanHub = useCallback(async (forceCatalog = false) => {
    const s = activeSessionRef.current;
    if (!s || !isSessionActive(s)) return;
    const unknownSig = s.products
      .filter((p) => p.isUnknown)
      .map((p) => `${p.key}:${p.name}`)
      .join(',');
    const sig = `${s.id}|${s.products.length}|${s.products[0]?.key || ''}|${s.products[s.products.length - 1]?.key || ''}|${unknownSig}`;
    const sendCatalog = forceCatalog || lastPushedCatalogSigRef.current !== sig;

    const compactRecords: Record<
      string,
      { sc: Record<string, number>; ls?: Record<string, boolean>; lk?: boolean }
    > = {};
    for (const [k, rec] of Object.entries(s.records)) {
      compactRecords[k] = {
        sc: rec.sectionCounts,
        ...(rec.lockedSections ? { ls: rec.lockedSections } : {}),
        ...(rec.locked ? { lk: true } : {}),
      };
    }

    const res = await pushStocktakeHostSync({
      sessionId: s.id,
      roomCode: roomCodeRef.current,
      title: s.title,
      branchName: s.branchName,
      currencyCode: s.currencyCode,
      blindCount: Boolean(s.blindCountForPhones),
      sections: s.sections.map((sec) => ({
        id: sec.id,
        name: sec.name,
        createdAt: sec.createdAt,
        order: sec.order,
      })),
      catalogSig: sig,
      ackSeq: lastLanSeqRef.current,
      ...(sendCatalog
        ? {
            products: s.products.map((p) => ({
              k: p.key,
              n: p.name,
              c: p.code,
              b: p.barcode,
              ...(p.gtin ? { g: p.gtin } : {}),
              ...(p.extraBarcodes?.length ? { e: p.extraBarcodes } : {}),
              cat: p.category,
              sp: p.salePrice,
              cp: p.costPrice,
              st:
                s.records[p.key]?.locked && s.records[p.key]?.frozenSystemStock !== undefined
                  ? s.records[p.key].frozenSystemStock!
                  : p.systemStock,
              ...(p.isUnknown ? { u: true } : {}),
            })),
          }
        : {}),
      records: compactRecords,
    });

    if (!res || !res.ok) {
      setLanHubReady(false);
      return;
    }

    setLanHubReady(true);
    if (Array.isArray(res.lanIps) && res.lanIps.length > 0) setLanIps(res.lanIps);
    if (res.lanPort) setLanPort(res.lanPort);
    if (sendCatalog) {
      lastPushedCatalogSigRef.current = sig;
    } else if (res.needCatalog) {
      await syncSessionToLanHub(true);
    }
  }, []);

  // Push session updates to Local Server LAN Hub (debounced, ONLY for active session)
  useEffect(() => {
    if (!activeSession || !isSessionActive(activeSession) || joinRoomCode) return;
    const t = setTimeout(() => {
      syncSessionToLanHub(false);
    }, 250);
    return () => clearTimeout(t);
  }, [
    activeSession?.id,
    activeSession?.updatedAt,
    activeSession?.blindCountForPhones,
    activeSession?.sections.length,
    activeSession?.products.length,
    roomCode,
    joinRoomCode,
    syncSessionToLanHub,
  ]);

  // Poll Local Server LAN Hub for phone commits, sections, and Juleb lookup requests (ONLY when active)
  useEffect(() => {
    if (!activeSession?.id || !isSessionActive(activeSession) || joinRoomCode) {
      setLanPhones([]);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (cancelled) return;
      const curCheck = activeSessionRef.current;
      if (!curCheck || !isSessionActive(curCheck)) return;

      const pollRes = await pollStocktakeLanEvents(lastLanSeqRef.current);
      if (cancelled) return;

      if (!pollRes || !pollRes.ok) {
        setLanHubReady(false);
        timer = setTimeout(tick, 2500);
        return;
      }

      setLanHubReady(true);
      if (Array.isArray(pollRes.lanIps) && pollRes.lanIps.length > 0) {
        setLanIps(pollRes.lanIps);
      }
      if (pollRes.lanPort) setLanPort(pollRes.lanPort);

      if (Array.isArray(pollRes.phones)) {
        setLanPhones(
          pollRes.phones.map((ph) => ({
            peerId: ph.deviceId,
            deviceName: ph.deviceName || 'Android Scanner',
            sectionId: ph.sectionId || '',
            sectionName: ph.sectionName || '',
            scanCount: Number(ph.scanCount) || 0,
            connectedAt: Number(ph.connectedAt) || Date.now(),
            lastSeenAt: Number(ph.lastSeenAt) || Date.now(),
            online: Boolean(ph.online),
            transport: 'lan_app',
          }))
        );
      }

      if (Array.isArray(pollRes.events) && pollRes.events.length > 0) {
        for (const ev of pollRes.events) {
          lastLanSeqRef.current = Math.max(lastLanSeqRef.current, Number(ev.seq) || 0);
          const eid = String(ev.eventId || `seq_${ev.seq}`);
          if (processedLanEventIdsRef.current.has(eid)) continue;
          processedLanEventIdsRef.current.add(eid);
          if (processedLanEventIdsRef.current.size > 5000) {
            processedLanEventIdsRef.current.clear();
          }

          const cur = activeSessionRef.current;
          if (!cur || !isSessionActive(cur)) continue;

          if (ev.type === 'CREATE_SECTION' && ev.name) {
            const newId = ev.sectionId || `sec_${Date.now()}`;
            const newName = ev.name.trim();
            updateActiveSession((latest) => {
              if (
                latest.sections.some(
                  (s) => s.id === newId || s.name.toLowerCase() === newName.toLowerCase()
                )
              ) {
                return latest;
              }
              return {
                ...latest,
                updatedAt: Date.now(),
                sections: [
                  ...latest.sections,
                  {
                    id: newId,
                    name: newName,
                    createdAt: Date.now(),
                    order: latest.sections.length + 1,
                  },
                ],
              };
            });
          } else if (ev.type === 'COMMIT_COUNT') {
            const sec =
              cur.sections.find((s) => s.id === ev.sectionId) || cur.sections[0];
            const secId = sec?.id || ev.sectionId || 'sec_1';
            const commitOut = commitModalCount({
              productKey: ev.productKey || undefined,
              rawCode: ev.rawCode || ev.parsedCode || '',
              parsedCode: ev.parsedCode || ev.rawCode || '',
              sectionId: secId,
              mode: ev.mode === 'add' ? 'add' : 'set',
              qty: Number(ev.qty) || 0,
              lock: Boolean(ev.lock),
              unlockFirst: Boolean(ev.unlockFirst),
              customName: ev.customName || undefined,
              deviceName: ev.deviceName || 'Android App',
              source: 'phone_camera',
            });
            playScanSound(
              commitOut.blockedByLock
                ? 'locked'
                : commitOut.isUnknown
                ? 'unknown'
                : 'success'
            );
          }
        }
      }

      if (Array.isArray(pollRes.pendingLookups)) {
        for (const lk of pollRes.pendingLookups) {
          if (!lk?.requestId || handledLookupIdsRef.current.has(lk.requestId)) continue;
          handledLookupIdsRef.current.add(lk.requestId);
          (async () => {
            const payload = await buildLookupPayload(lk.rawCode, lk.sectionId);
            await respondStocktakeLookup(lk.requestId, payload);
            if (payload.found) {
              await syncSessionToLanHub(true);
            }
          })();
        }
      }

      if (!cancelled) {
        timer = setTimeout(tick, 600);
      }
    };

    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activeSession?.id, joinRoomCode, commitModalCount, buildLookupPayload, syncSessionToLanHub, updateActiveSession]);

  // ============================================================================
  // EXPLICIT STOCKTAKE LIFECYCLE HANDLERS (START / END / ARCHIVE / DELETE)
  // ============================================================================

  const handleStartNewSessionFromJuleb = async () => {
    if (fetchingFullCatalog) return;
    if (
      activeSession &&
      !window.confirm(
        isAr
          ? 'سيتم إنهاء وأرشفة الجرد الحالي نهائياً ثم بدء جرد جديد ببيانات جوليب الكاملة (شاملة الأصناف ذات الرصيد 0). متابعة؟'
          : 'End & archive the current stocktake and start a fresh one with all Juleb items (including 0-stock)?'
      )
    ) {
      return;
    }

    let snapshotToUse: BranchAnalyticsSnapshot | null = null;

    if (extensionReadyRef.current) {
      setFetchingFullCatalog(true);
      setCatalogNotice(null);
      try {
        const fullRes = await fetchFullStocktakeCatalogFromJuleb();
        if (fullRes.ok && fullRes.snapshot?.products?.length) {
          snapshotToUse = fullRes.snapshot;
          const total = fullRes.totalProducts ?? fullRes.snapshot.products.length;
          const zeroCnt = fullRes.zeroStockCount ?? 0;
          setCatalogNotice({
            type: 'ok',
            text: isAr
              ? `تم سحب ${total.toLocaleString()} صنف من جوليب لبدء الجرد (شاملة ${zeroCnt.toLocaleString()} صنف رصيد 0).`
              : `Pulled ${total.toLocaleString()} Juleb items for stocktake (including ${zeroCnt.toLocaleString()} zero-stock items).`,
          });
        } else if (liveSnapshot && liveSnapshot.products?.length) {
          snapshotToUse = liveSnapshot;
          setCatalogNotice({
            type: 'warn',
            text: fullRes.unsupportedExtension
              ? isAr
                ? 'تم البدء بآخر لقطة متاحة — حدّث إضافة جوليب إلى v2.8.0 لسحب أصناف الرصيد الصفر أيضاً.'
                : 'Started from cached snapshot — update Juleb extension to v2.8.0 to include 0-stock items.'
              : fullRes.error ||
                (isAr
                  ? 'تعذّر سحب الكتالوج الكامل من الإضافة، تم البدء بآخر لقطة متاحة.'
                  : 'Full catalog pull failed; started from cached snapshot.'),
          });
        } else {
          setCatalogNotice({
            type: 'warn',
            text:
              fullRes.error ||
              (isAr
                ? 'افتح تبويب جوليب (juleb.com) وسجّل الدخول أولاً ثم أعد المحاولة.'
                : 'Open a Juleb tab (juleb.com) and sign in first, then try again.'),
          });
          return;
        }
      } finally {
        setFetchingFullCatalog(false);
      }
    } else {
      if (!liveSnapshot || !liveSnapshot.products?.length) {
        onTriggerSync();
        return;
      }
      snapshotToUse = liveSnapshot;
    }

    const now = Date.now();
    const updatedPrev = sessionsRef.current.map((s) =>
      s.id === activeSession?.id
        ? {
            ...s,
            status: 'archived' as const,
            lifecycleVersion: (s.lifecycleVersion || 1) + 1,
            statusUpdatedAt: now,
            endedAt: s.endedAt || now,
            archivedAt: s.archivedAt || now,
            updatedAt: now,
          }
        : s
    );

    const fresh = createStocktakeSessionFromSnapshot(snapshotToUse, { isAr });
    const nextList = [fresh, ...updatedPrev];
    lastPushedCatalogSigRef.current = '';
    lastLanSeqRef.current = 0;
    setSessions(nextList);
    setActiveSessionIdState(fresh.id);
    setViewingSessionId(null);
    persistStore(nextList, fresh.id, deletedIdsRef.current, true);
  };

  const handleEndStocktake = () => {
    const cur = activeSessionRef.current;
    if (!cur) return;
    if (
      !window.confirm(
        isAr
          ? `إنهاء جرد «${cur.title}»؟ بعد الإنهاء يصبح الجرد للقراءة والتصدير فقط ولن يقبل أي تعديلات أو مسح باركود.`
          : `End "${cur.title}"? Once ended, it becomes read-only and cannot accept new counts.`
      )
    ) {
      return;
    }
    const now = Date.now();
    const ended: StocktakeSession = {
      ...cur,
      status: 'ended',
      lifecycleVersion: (cur.lifecycleVersion || 1) + 1,
      statusUpdatedAt: now,
      endedAt: now,
      updatedAt: now,
    };
    const nextList = sessionsRef.current.map((s) => (s.id === ended.id ? ended : s));
    hostRef.current?.destroy();
    hostRef.current = null;
    setHostReady(false);
    setConnectedPhones([]);
    setLanPhones([]);
    lastPushedCatalogSigRef.current = '';
    clearStocktakeLanHub().catch(() => {});

    setSessions(nextList);
    setActiveSessionIdState(null);
    setViewingSessionId(ended.id);
    setActiveSubTab('stocktake_dashboard');
    persistStore(nextList, null, deletedIdsRef.current, true);
  };

  const handleArchiveSession = (sessionId: string) => {
    const target = sessionsRef.current.find((s) => s.id === sessionId);
    if (!target) return;
    const isAct = target.id === activeSessionIdRef.current;
    if (
      !window.confirm(
        isAr
          ? `أرشفة جرد «${target.title}»؟ لن يعمل هذا الجرد مرة أخرى وسيُحفظ في الأرشيف للقراءة والتصدير فقط.`
          : `Archive "${target.title}"? It will remain read-only in the archive and will never reactivate.`
      )
    ) {
      return;
    }
    const now = Date.now();
    const nextList = sessionsRef.current.map((s) =>
      s.id === sessionId
        ? {
            ...s,
            status: 'archived' as const,
            lifecycleVersion: (s.lifecycleVersion || 1) + 1,
            statusUpdatedAt: now,
            endedAt: s.endedAt || now,
            archivedAt: s.archivedAt || now,
            updatedAt: now,
          }
        : s
    );

    if (isAct) {
      hostRef.current?.destroy();
      hostRef.current = null;
      setHostReady(false);
      setConnectedPhones([]);
      setLanPhones([]);
      lastPushedCatalogSigRef.current = '';
      clearStocktakeLanHub().catch(() => {});
    }

    const nextActiveId = isAct ? null : activeSessionIdRef.current;
    setSessions(nextList);
    if (isAct) {
      setActiveSessionIdState(null);
      setActiveSubTab('stocktake_dashboard');
    }
    setViewingSessionId((prev) => (prev === sessionId ? null : prev));
    persistStore(nextList, nextActiveId, deletedIdsRef.current, true);
  };

  const handleDeleteSession = (sessionId: string) => {
    const target = sessionsRef.current.find((s) => s.id === sessionId);
    if (!target) return;
    if (
      !window.confirm(
        isAr
          ? `حذف جرد «${target.title}» نهائياً من هذا الجهاز والسيرفر؟ لا يمكن التراجع.`
          : `Permanently delete "${target.title}" from this browser and the local server?`
      )
    ) {
      return;
    }

    const now = Date.now();
    const isAct = target.id === activeSessionIdRef.current;
    const nextDeleted = { ...deletedIdsRef.current, [sessionId]: now };
    const nextList = sessionsRef.current.filter((x) => x.id !== sessionId);

    if (isAct) {
      hostRef.current?.destroy();
      hostRef.current = null;
      setHostReady(false);
      setConnectedPhones([]);
      setLanPhones([]);
      lastPushedCatalogSigRef.current = '';
      clearStocktakeLanHub().catch(() => {});
    }

    const nextActiveId = isAct ? null : activeSessionIdRef.current;
    setSessions(nextList);
    if (isAct) {
      setActiveSessionIdState(null);
      setActiveSubTab('stocktake_dashboard');
    }
    setViewingSessionId((prev) => (prev === sessionId ? null : prev));
    persistStore(nextList, nextActiveId, nextDeleted, true);
  };

  const handleUnarchiveSession = (sessionId: string) => {
    const target = sessionsRef.current.find((s) => s.id === sessionId);
    if (!target || getStocktakeSessionStatus(target) !== 'archived') return;
    const now = Date.now();
    const nextList = sessionsRef.current.map((s) =>
      s.id === sessionId
        ? {
            ...s,
            status: 'ended' as const,
            archivedAt: null,
            endedAt: s.endedAt || s.archivedAt || now,
            lifecycleVersion: (s.lifecycleVersion || 1) + 1,
            statusUpdatedAt: now,
            updatedAt: now,
          }
        : s
    );
    setSessions(nextList);
    persistStore(nextList, activeSessionIdRef.current, deletedIdsRef.current, true);
  };

  const handleReopenSession = (sessionId: string) => {
    const target = sessionsRef.current.find((s) => s.id === sessionId);
    if (!target) return;
    const targetStatus = getStocktakeSessionStatus(target);
    if (targetStatus === 'active') {
      setActiveSessionIdState(target.id);
      setViewingSessionId(null);
      setShowArchiveModal(false);
      return;
    }

    const currentActive = activeSessionRef.current;
    const hasOtherActive = Boolean(currentActive && currentActive.id !== target.id);
    const confirmMsg = hasOtherActive
      ? isAr
        ? `يوجد جرد نشط حالياً («${currentActive!.title}»). سيتم إيقافه مؤقتاً (إنهاء) وإعادة فتح «${target.title}» لتكملة الجرد عليه. متابعة؟`
        : `"${currentActive!.title}" is currently active. It will be paused (ended) and "${target.title}" will reopen to resume counting. Continue?`
      : targetStatus === 'archived'
      ? isAr
        ? `إلغاء أرشفة وإعادة فتح جرد «${target.title}» لتكملة الجرد عليه؟`
        : `Unarchive and reopen "${target.title}" to resume counting?`
      : isAr
      ? `إعادة فتح جرد «${target.title}» لتكملة الجرد عليه؟`
      : `Reopen "${target.title}" to resume counting?`;

    if (!window.confirm(confirmMsg)) return;

    const now = Date.now();
    if (hasOtherActive) {
      hostRef.current?.destroy();
      hostRef.current = null;
      setHostReady(false);
      setConnectedPhones([]);
      setLanPhones([]);
      clearStocktakeLanHub().catch(() => {});
    }

    const nextList = sessionsRef.current.map((s) => {
      if (s.id === target.id) {
        return {
          ...s,
          status: 'active' as const,
          endedAt: null,
          archivedAt: null,
          lifecycleVersion: (s.lifecycleVersion || 1) + 1,
          statusUpdatedAt: now,
          updatedAt: now,
        };
      }
      if (currentActive && s.id === currentActive.id) {
        return {
          ...s,
          status: 'ended' as const,
          endedAt: now,
          lifecycleVersion: (s.lifecycleVersion || 1) + 1,
          statusUpdatedAt: now,
          updatedAt: now,
        };
      }
      return s;
    });

    lastPushedCatalogSigRef.current = '';
    lastLanSeqRef.current = 0;
    setSessions(nextList);
    setActiveSessionIdState(target.id);
    setViewingSessionId(null);
    setShowArchiveModal(false);
    setActiveSubTab('stocktake_dashboard');
    persistStore(nextList, target.id, deletedIdsRef.current, true);
  };

  const openMergeModal = (preselectId?: string) => {
    const list = sessionsRef.current;
    if (list.length < 2) return;
    const first =
      (preselectId && list.find((s) => s.id === preselectId)) ||
      displayedSession ||
      list[0];
    const second = list.find((s) => s.id !== first.id) || list[1];
    setMergeFirstId(first.id);
    setMergeSecondId(second.id);
    setMergeMode('sum');
    setMergeTitle(
      isAr
        ? `دمج: ${first.title} + ${second.title}`
        : `Merged: ${first.title} + ${second.title}`
    );
    setShowMergeModal(true);
  };

  const handleExecuteMerge = () => {
    const list = sessionsRef.current;
    const sessionA = list.find((s) => s.id === mergeFirstId);
    const sessionB = list.find((s) => s.id === mergeSecondId);
    if (!sessionA || !sessionB || sessionA.id === sessionB.id) return;

    const currentActive = activeSessionRef.current;
    if (
      currentActive &&
      currentActive.id !== sessionA.id &&
      currentActive.id !== sessionB.id &&
      !window.confirm(
        isAr
          ? `سيتم إيقاف الجرد النشط الحالي («${currentActive.title}») مؤقتاً، وأرشفة الجردين المدموجين كنسخة احتياطية، وفتح الجرد المدمج الجديد. متابعة؟`
          : `Pause "${currentActive.title}", archive both source stocktakes as backups, and open the merged stocktake?`
      )
    ) {
      return;
    }

    const now = Date.now();
    const merged = mergeStocktakeSessions(sessionA, sessionB, {
      mode: mergeMode,
      title: mergeTitle,
      isAr,
    });

    hostRef.current?.destroy();
    hostRef.current = null;
    setHostReady(false);
    setConnectedPhones([]);
    setLanPhones([]);
    clearStocktakeLanHub().catch(() => {});

    const updatedOriginals = list.map((s) => {
      if (s.id === sessionA.id || s.id === sessionB.id) {
        return {
          ...s,
          status: 'archived' as const,
          endedAt: s.endedAt || now,
          archivedAt: s.archivedAt || now,
          lifecycleVersion: (s.lifecycleVersion || 1) + 1,
          statusUpdatedAt: now,
          updatedAt: now,
        };
      }
      if (currentActive && s.id === currentActive.id) {
        return {
          ...s,
          status: 'ended' as const,
          endedAt: now,
          lifecycleVersion: (s.lifecycleVersion || 1) + 1,
          statusUpdatedAt: now,
          updatedAt: now,
        };
      }
      return s;
    });

    const nextList = [merged, ...updatedOriginals];
    lastPushedCatalogSigRef.current = '';
    lastLanSeqRef.current = 0;
    setSessions(nextList);
    setActiveSessionIdState(merged.id);
    setViewingSessionId(null);
    setShowMergeModal(false);
    setShowArchiveModal(false);
    setActiveSubTab('stocktake_dashboard');
    persistStore(nextList, merged.id, deletedIdsRef.current, true);
  };

  const handleRefreshCatalogOnly = async () => {
    if (
      !activeSessionRef.current ||
      isSessionReadOnly(activeSessionRef.current) ||
      fetchingFullCatalog
    ) {
      return;
    }

    if (extensionReadyRef.current) {
      setFetchingFullCatalog(true);
      setCatalogNotice(null);
      try {
        const fullRes = await fetchFullStocktakeCatalogFromJuleb();
        if (fullRes.ok && fullRes.snapshot?.products?.length) {
          updateActiveSession((prev) => refreshSessionCatalogFromSnapshot(prev, fullRes.snapshot!));
          lastPushedCatalogSigRef.current = '';
          const total = fullRes.totalProducts ?? fullRes.snapshot.products.length;
          const zeroCnt = fullRes.zeroStockCount ?? 0;
          setCatalogNotice({
            type: 'ok',
            text: isAr
              ? `تم تحديث كتالوج الجرد من جوليب: ${total.toLocaleString()} صنف (شاملة ${zeroCnt.toLocaleString()} صنف رصيد 0) مع بقاء الأصناف المثبّتة محفوظة.`
              : `Updated stocktake catalog from Juleb: ${total.toLocaleString()} items (including ${zeroCnt.toLocaleString()} zero-stock) while keeping locked items frozen.`,
          });
          return;
        }

        if (liveSnapshot && liveSnapshot.products?.length) {
          updateActiveSession((prev) => refreshSessionCatalogFromSnapshot(prev, liveSnapshot));
          setCatalogNotice({
            type: 'warn',
            text: fullRes.unsupportedExtension
              ? isAr
                ? 'تم التحديث بآخر لقطة متاحة — حدّث إضافة جوليب إلى v2.8.0 لسحب أصناف الرصيد الصفر أيضاً.'
                : 'Refreshed from cached snapshot — update Juleb extension to v2.8.0 to include 0-stock items.'
              : fullRes.error ||
                (isAr
                  ? 'تعذّر سحب الكتالوج الكامل من الإضافة، تم التحديث من آخر لقطة متاحة.'
                  : 'Full catalog pull failed; refreshed from cached snapshot.'),
          });
          return;
        }

        setCatalogNotice({
          type: 'warn',
          text:
            fullRes.error ||
            (isAr
              ? 'افتح تبويب جوليب (juleb.com) وسجّل الدخول أولاً ثم أعد المحاولة.'
              : 'Open a Juleb tab (juleb.com) and sign in first, then try again.'),
        });
        return;
      } finally {
        setFetchingFullCatalog(false);
      }
    }

    if (!liveSnapshot || !liveSnapshot.products?.length) {
      onTriggerSync();
      return;
    }
    updateActiveSession((prev) => refreshSessionCatalogFromSnapshot(prev, liveSnapshot));
  };

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const wb = await parseExcelFile(file);
      const created = createStocktakeSessionFromWorkbook(wb, { isAr });
      if (!created || !created.products.length) return;
      const now = Date.now();
      const nextList = [
        created,
        ...sessionsRef.current.map((s) =>
          s.id === activeSession?.id
            ? {
                ...s,
                status: 'archived' as const,
                lifecycleVersion: (s.lifecycleVersion || 1) + 1,
                statusUpdatedAt: now,
                endedAt: s.endedAt || now,
                archivedAt: s.archivedAt || now,
                updatedAt: now,
              }
            : s
        ),
      ];
      lastPushedCatalogSigRef.current = '';
      setSessions(nextList);
      setActiveSessionIdState(created.id);
      setViewingSessionId(null);
      persistStore(nextList, created.id, deletedIdsRef.current, true);
    } catch {
      // ignore invalid file
    }
  };

  const handleImportJsonBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as StocktakeSession;
      if (!parsed || !parsed.id || !Array.isArray(parsed.products)) return;
      const now = Date.now();
      const isFinalized = Boolean(parsed.archivedAt || parsed.endedAt || parsed.status === 'archived' || parsed.status === 'ended');
      const restored: StocktakeSession = normalizeSessionLifecycle({
        ...parsed,
        status: isFinalized ? (parsed.status || (parsed.archivedAt ? 'archived' : 'ended')) : 'active',
        updatedAt: now,
      });
      const nextDeleted = { ...deletedIdsRef.current };
      delete nextDeleted[restored.id];

      const nextList = [restored, ...sessionsRef.current.filter((x) => x.id !== restored.id)];
      setSessions(nextList);
      if (isSessionActive(restored)) {
        setActiveSessionIdState(restored.id);
        setViewingSessionId(null);
        persistStore(nextList, restored.id, nextDeleted, true);
      } else {
        setViewingSessionId(restored.id);
        persistStore(nextList, activeSessionIdRef.current, nextDeleted, true);
      }
    } catch {
      // ignore invalid JSON
    }
  };

  const allConnectedPhones = useMemo(() => {
    const peerMarked = connectedPhones.map((p) => ({
      ...p,
      transport: p.transport || ('peerjs' as const),
    }));
    return [...lanPhones, ...peerMarked];
  }, [lanPhones, connectedPhones]);

  const onlinePhonesCount = allConnectedPhones.filter((p) => p.online).length;

  const fmtDateTime = (ts?: number | null) => {
    if (!ts) return '';
    return new Date(ts).toLocaleString(isAr ? 'ar-EG' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (joinRoomCode) {
    return <MobileScannerView roomCode={joinRoomCode} isAr={isAr} />;
  }

  // Merge Two Stocktakes Modal
  const renderMergeModal = () => {
    if (!showMergeModal || sessions.length < 2) return null;
    const sessA = sessions.find((s) => s.id === mergeFirstId) || null;
    const sessB = sessions.find((s) => s.id === mergeSecondId) || null;
    const validPair = Boolean(sessA && sessB && sessA.id !== sessB.id);

    return (
      <div
        className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={() => setShowMergeModal(false)}
      >
        <div
          className="bg-white dark:bg-slate-800 rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
            <div className="flex items-center gap-2">
              <GitMerge className="w-5 h-5 text-brand-600" />
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {isAr ? 'دمج جردين معاً' : 'Merge Two Stocktakes'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowMergeModal(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                {isAr ? 'الجرد الأول' : 'First Stocktake'}
              </label>
              <select
                value={mergeFirstId}
                onChange={(e) => setMergeFirstId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({Object.keys(s.records || {}).length} {isAr ? 'صنف معدود' : 'counted'})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                {isAr ? 'الجرد الثاني' : 'Second Stocktake'}
              </label>
              <select
                value={mergeSecondId}
                onChange={(e) => setMergeSecondId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({Object.keys(s.records || {}).length} {isAr ? 'صنف معدود' : 'counted'})
                  </option>
                ))}
              </select>
            </div>

            {!validPair && (
              <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold">
                {isAr ? 'اختر جردين مختلفين لإتمام الدمج.' : 'Please choose two different stocktakes.'}
              </div>
            )}

            <div>
              <label className="block font-extrabold text-slate-700 dark:text-slate-200 mb-1.5">
                {isAr ? 'طريقة دمج الأصناف المتكررة في نفس الرف' : 'Duplicate Item Strategy (Same Shelf)'}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMergeMode('sum')}
                  className={`p-3 rounded-xl border text-start transition-all ${
                    mergeMode === 'sum'
                      ? 'bg-brand-50 dark:bg-brand-950/50 border-brand-500 text-brand-900 dark:text-brand-200'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="font-black">
                    {isAr ? 'جمع الكميات (+)' : 'Sum Quantities (+)'}
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    {isAr
                      ? 'مثلاً 3 + 2 = 5 لنفس الصنف في نفس الرف'
                      : 'e.g. 3 + 2 = 5 for the same SKU & shelf'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMergeMode('latest')}
                  className={`p-3 rounded-xl border text-start transition-all ${
                    mergeMode === 'latest'
                      ? 'bg-brand-50 dark:bg-brand-950/50 border-brand-500 text-brand-900 dark:text-brand-200'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="font-black">
                    {isAr ? 'أخذ الأحدث وقتاً' : 'Keep Latest Count'}
                  </div>
                  <div className="text-[11px] opacity-80 mt-0.5">
                    {isAr
                      ? 'الأحدث يستبدل الأقدم لنفس الصنف والرف'
                      : 'Newer count replaces older for same SKU & shelf'}
                  </div>
                </button>
              </div>
            </div>

            <div>
              <label className="block font-extrabold text-slate-700 dark:text-slate-200 mb-1">
                {isAr ? 'اسم الجرد المدمج الجديد' : 'Merged Stocktake Title'}
              </label>
              <input
                type="text"
                value={mergeTitle}
                onChange={(e) => setMergeTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold"
              />
            </div>

            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200 font-bold">
              {isAr
                ? 'سيتم إنشاء جرد مدمج جديد (نشط) مع الإبقاء على الجردين الأصليين في الأرشيف كنسخة احتياطية.'
                : 'A new active merged stocktake will be created; both original stocktakes will be kept archived as backups.'}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => setShowMergeModal(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 font-extrabold"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={!validPair}
              onClick={handleExecuteMerge}
              className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-40 text-white font-extrabold flex items-center gap-1.5"
            >
              <GitMerge className="w-4 h-4" />
              <span>{isAr ? 'تنفيذ الدمج وفتح الجرد الجديد' : 'Merge & Open New Stocktake'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Archive / History list renderer used both in landing view and modal
  const renderArchiveModal = () =>
    showArchiveModal && (
      <div
        className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={() => setShowArchiveModal(false)}
      >
        <div
          className="bg-white dark:bg-slate-800 rounded-2xl max-w-2xl w-full p-5 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4 max-h-[85vh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-3">
            <div className="flex items-center gap-2">
              <Archive className="w-5 h-5 text-brand-600" />
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {isAr ? 'أرشيف جلسات الجرد والنسخ الاحتياطي' : 'Stocktake Archive & Backups'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowArchiveModal(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {displayedSession && (
              <button
                type="button"
                onClick={() => exportStocktakeSessionJson(displayedSession)}
                className="px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ نسخة JSON للجلسة المعروضة' : 'Export Current JSON'}</span>
              </button>
            )}

            <label className="cursor-pointer px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 font-extrabold flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-brand-500" />
              <span>{isAr ? 'استيراد نسخة JSON' : 'Import JSON'}</span>
              <input type="file" accept=".json" onChange={handleImportJsonBackup} className="hidden" />
            </label>

            <label className="cursor-pointer px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 font-extrabold flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
              <span>{isAr ? 'جلسة جديدة من Excel' : 'New from Excel'}</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} className="hidden" />
            </label>

            {sessions.length >= 2 && (
              <button
                type="button"
                onClick={() => openMergeModal()}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold flex items-center gap-1.5"
              >
                <GitMerge className="w-3.5 h-3.5" />
                <span>{isAr ? 'دمج جردين' : 'Merge Two'}</span>
              </button>
            )}
          </div>

          <div className="overflow-y-auto space-y-2.5 flex-1 pe-1">
            {sessions.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {isAr ? 'لا توجد جلسات جرد محفوظة.' : 'No saved stocktake sessions.'}
              </div>
            ) : (
              sessions.map((s) => {
                const st = getStocktakeSessionStatus(s);
                const isCur = displayedSession?.id === s.id;
                const sItems = computeAllStocktakeItems(s);
                const sSum = computeStocktakeSummary(sItems, s.sections);
                return (
                  <div
                    key={s.id}
                    className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                      isCur
                        ? 'bg-brand-50/70 dark:bg-brand-950/30 border-brand-400'
                        : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <span>{s.title}</span>
                        {st === 'active' && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px]">
                            {isAr ? 'نشط الآن' : 'Active'}
                          </span>
                        )}
                        {st === 'ended' && (
                          <span className="px-2 py-0.5 rounded-full bg-sky-600 text-white text-[10px]">
                            {isAr ? 'منتهي (للقراءة فقط)' : 'Ended (Read-Only)'}
                          </span>
                        )}
                        {st === 'archived' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px]">
                            {isAr ? 'مؤرشف (للقراءة فقط)' : 'Archived (Read-Only)'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>
                          {isAr ? 'البداية:' : 'Started:'} {fmtDateTime(s.startedAt || s.createdAt)}
                        </span>
                        {s.endedAt && (
                          <span>
                            • {isAr ? 'النهاية:' : 'Ended:'} {fmtDateTime(s.endedAt)}
                          </span>
                        )}
                        <span>
                          • {sSum.countedCount}/{sSum.totalRequiredCount} ({sSum.completionPercent}%)
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isCur && (
                        <button
                          type="button"
                          onClick={() => {
                            if (st === 'active') {
                              setActiveSessionIdState(s.id);
                              setViewingSessionId(null);
                            } else {
                              setViewingSessionId(s.id);
                            }
                            setShowArchiveModal(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-extrabold"
                        >
                          {st === 'active'
                            ? isAr ? 'فتح' : 'Open'
                            : isAr ? 'معاينة' : 'View'}
                        </button>
                      )}
                      {st !== 'active' && (
                        <button
                          type="button"
                          onClick={() => handleReopenSession(s.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-extrabold flex items-center gap-1"
                          title={
                            st === 'archived'
                              ? isAr ? 'إلغاء الأرشفة وتكملة الجرد' : 'Unarchive & Resume'
                              : isAr ? 'إعادة فتح وتكملة الجرد' : 'Reopen & Resume'
                          }
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {st === 'archived'
                              ? isAr ? 'إلغاء الأرشفة وتكملة' : 'Unarchive & Resume'
                              : isAr ? 'إعادة فتح' : 'Reopen'}
                          </span>
                        </button>
                      )}
                      {st === 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleUnarchiveSession(s.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-extrabold flex items-center gap-1"
                          title={isAr ? 'إلغاء الأرشفة فقط' : 'Unarchive Only'}
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                          <span>{isAr ? 'إلغاء الأرشفة' : 'Unarchive'}</span>
                        </button>
                      )}
                      {st !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleArchiveSession(s.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-extrabold"
                          title={isAr ? 'أرشفة الجرد' : 'Archive'}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => exportStocktakeToExcel(s, sItems, sSum, isAr)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
                        title={isAr ? 'تصدير Excel' : 'Export Excel'}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(s.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title={isAr ? 'حذف نهائي' : 'Delete Permanently'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );

  // Landing screen: no active session running and not previewing an archived/ended session
  if (!displayedSession || !summary) {
    return (
      <div className="space-y-6">
        <div className="rounded-3xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-8 text-center max-w-2xl mx-auto space-y-5 shadow-sm">
          <div className="w-16 h-16 rounded-2xl bg-brand-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-brand-600/25">
            <ClipboardCheck className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              {isAr ? 'نظام جرد الصيدلية الذكي (PharPlus)' : 'PharPlus Smart Pharmacy Stocktake'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {isAr
                ? 'ابدأ جرداً جديداً بسحب أصناف جوليب أو رفع ملف إكسيل، مع مزامنة تلقائية عبر السيرفر الداخلي بين كل المتصفحات.'
                : 'Start a new stocktake from Juleb or Excel, automatically synced across browsers via the local server.'}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  localServerOnline
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Server className="w-3 h-3" />
                <span>
                  {localServerOnline
                    ? isAr ? 'السيرفر الداخلي متصل (مزامنة تلقائية)' : 'Local Server Connected'
                    : isAr ? 'السيرفر الداخلي غير متصل (حفظ محلي)' : 'Local Server Offline (Browser Only)'}
                </span>
              </span>
              <button
                type="button"
                onClick={handleManualServerSync}
                disabled={manualSyncingServer}
                className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-[11px] font-extrabold flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${manualSyncingServer ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'تحديث من السيرفر' : 'Sync Server'}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {extensionReady || (liveSnapshot && liveSnapshot.products?.length > 0) ? (
              <button
                type="button"
                disabled={fetchingFullCatalog}
                onClick={handleStartNewSessionFromJuleb}
                className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm"
              >
                {fetchingFullCatalog ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>
                  {fetchingFullCatalog
                    ? isAr
                      ? 'جاري سحب كل أصناف جوليب (شاملة رصيد 0)...'
                      : 'Pulling all Juleb items (incl. 0-stock)...'
                    : extensionReady
                    ? isAr
                      ? 'بدء جرد جديد (كل أصناف جوليب شاملة رصيد 0)'
                      : 'Start Stocktake (All Juleb incl. 0-Stock)'
                    : isAr
                    ? `بدء جرد جديد الآن (${liveSnapshot!.products.length.toLocaleString()} صنف)`
                    : `Start New Stocktake (${liveSnapshot!.products.length.toLocaleString()} SKUs)`}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={syncingLive}
                onClick={onTriggerSync}
                className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm"
              >
                <RefreshCw className={`w-4 h-4 ${syncingLive ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'سحب أصناف جوليب لبدء الجرد' : 'Sync Juleb & Start Stocktake'}</span>
              </button>
            )}

            <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center gap-2">
              <Upload className="w-4 h-4 text-brand-500" />
              <span>{isAr ? 'بدء جرد من ملف Excel' : 'Start from Excel File'}</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleExcelUpload} className="hidden" />
            </label>

            <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-xs font-extrabold flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-emerald-500" />
              <span>{isAr ? 'استعادة نسخة JSON' : 'Restore JSON Backup'}</span>
              <input type="file" accept=".json" onChange={handleImportJsonBackup} className="hidden" />
            </label>
          </div>

          {catalogNotice && (
            <div
              className={`max-w-xl mx-auto p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 text-start ${
                catalogNotice.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span>{catalogNotice.text}</span>
              <button
                type="button"
                onClick={() => setCatalogNotice(null)}
                className="p-1 rounded-lg opacity-70 hover:opacity-100 flex-shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Previous Ended / Archived Stocktakes */}
        {sessions.length > 0 && (
          <div className="max-w-3xl mx-auto rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Archive className="w-4 h-4 text-brand-600" />
                <h3 className="text-sm font-black text-slate-900 dark:text-white">
                  {isAr ? `سجل الجرود السابقة والأرشيف (${sessions.length})` : `Previous & Archived Stocktakes (${sessions.length})`}
                </h3>
              </div>
              {sessions.length >= 2 && (
                <button
                  type="button"
                  onClick={() => openMergeModal()}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold flex items-center gap-1.5"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>{isAr ? 'دمج جردين' : 'Merge Two'}</span>
                </button>
              )}
            </div>
            <div className="space-y-2.5">
              {sessions.map((s) => {
                const st = getStocktakeSessionStatus(s);
                const sItems = computeAllStocktakeItems(s);
                const sSum = computeStocktakeSummary(sItems, s.sections);
                return (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-xl border bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                        <span>{s.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] ${
                            st === 'archived'
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                              : 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300'
                          }`}
                        >
                          {st === 'archived'
                            ? isAr ? 'مؤرشف (مغلق)' : 'Archived'
                            : isAr ? 'منتهي (مغلق)' : 'Ended'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {isAr ? 'البداية:' : 'Start:'} {fmtDateTime(s.startedAt || s.createdAt)}
                        {s.endedAt ? ` • ${isAr ? 'النهاية:' : 'End:'} ${fmtDateTime(s.endedAt)}` : ''} •{' '}
                        {sSum.countedCount}/{sSum.totalRequiredCount} ({sSum.completionPercent}%)
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleReopenSession(s.id)}
                        className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-extrabold flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>
                          {st === 'archived'
                            ? isAr ? 'إلغاء الأرشفة وتكملة' : 'Unarchive & Resume'
                            : isAr ? 'إعادة فتح وتكملة' : 'Reopen & Resume'}
                        </span>
                      </button>
                      {st === 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleUnarchiveSession(s.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-extrabold flex items-center gap-1"
                          title={isAr ? 'إلغاء الأرشفة فقط' : 'Unarchive Only'}
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                          <span>{isAr ? 'إلغاء الأرشفة' : 'Unarchive'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setViewingSessionId(s.id);
                          setActiveSubTab('stocktake_dashboard');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-extrabold"
                      >
                        {isAr ? 'معاينة' : 'View'}
                      </button>
                      {st !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => handleArchiveSession(s.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-extrabold"
                          title={isAr ? 'أرشفة' : 'Archive'}
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => exportStocktakeToExcel(s, sItems, sSum, isAr)}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold"
                        title={isAr ? 'تصدير Excel' : 'Export Excel'}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => exportStocktakeSessionJson(s)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-extrabold"
                        title={isAr ? 'حفظ JSON' : 'Export JSON'}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(s.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        title={isAr ? 'حذف نهائي' : 'Delete Permanently'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {renderArchiveModal()}
        {renderMergeModal()}
      </div>
    );
  }

  const displayedStatus = getStocktakeSessionStatus(displayedSession);

  return (
    <div className="space-y-6">
      {/* Read-Only Banner for Ended / Archived Sessions */}
      {isReadOnly && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-black text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <Lock className="w-4 h-4" />
              <span>
                {displayedStatus === 'archived'
                  ? isAr
                    ? 'هذا الجرد مؤرشف (للقراءة والتصدير فقط — لا يمكن التعديل أو المسح عليه)'
                    : 'This stocktake is archived (Read-Only — cannot be modified or reactivated)'
                  : isAr
                  ? 'تم إنهاء هذا الجرد (للقراءة والتصدير فقط — يمكنك أرشفته أو حذفه أو بدء جرد جديد)'
                  : 'This stocktake has ended (Read-Only — you can archive, delete, or start a new one)'}
              </span>
            </div>
            <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
              {isAr ? 'البداية:' : 'Started:'} {fmtDateTime(displayedSession.startedAt || displayedSession.createdAt)}
              {displayedSession.endedAt
                ? ` • ${isAr ? 'النهاية:' : 'Ended:'} ${fmtDateTime(displayedSession.endedAt)}`
                : ''}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleReopenSession(displayedSession.id)}
              className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {displayedStatus === 'archived'
                  ? isAr ? 'إلغاء الأرشفة وتكملة الجرد' : 'Unarchive & Resume'
                  : isAr ? 'إعادة فتح وتكملة الجرد' : 'Reopen & Resume'}
              </span>
            </button>
            {displayedStatus === 'archived' && (
              <button
                type="button"
                onClick={() => handleUnarchiveSession(displayedSession.id)}
                className="px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-extrabold flex items-center gap-1.5"
              >
                <ArchiveRestore className="w-3.5 h-3.5" />
                <span>{isAr ? 'إلغاء الأرشفة فقط' : 'Unarchive Only'}</span>
              </button>
            )}
            {displayedStatus !== 'archived' && (
              <button
                type="button"
                onClick={() => handleArchiveSession(displayedSession.id)}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold flex items-center gap-1.5"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{isAr ? 'أرشفة الجرد' : 'Archive'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleDeleteSession(displayedSession.id)}
              className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isAr ? 'حذف الجرد نهائياً' : 'Delete Permanently'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewingSessionId(null)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-extrabold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isAr ? 'العودة لبدء جرد جديد' : 'Back to Start'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Stocktake Control Header */}
      <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shadow-xs">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                {displayedSession.title}
              </h1>
              {displayedStatus === 'active' ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                  {isAr ? 'جرد نشط' : 'Active'}
                </span>
              ) : displayedStatus === 'ended' ? (
                <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-[10px] font-black">
                  {isAr ? 'منتهي' : 'Ended'}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[10px] font-black">
                  {isAr ? 'مؤرشف' : 'Archived'}
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                  localServerOnline
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                }`}
              >
                <Server className="w-2.5 h-2.5" />
                <span>{localServerOnline ? (isAr ? 'مزامن' : 'Synced') : isAr ? 'محلي' : 'Local'}</span>
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
              <span>{displayedSession.branchName}</span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {isAr ? 'البداية:' : 'Started:'} {fmtDateTime(displayedSession.startedAt || displayedSession.createdAt)}
              </span>
              {displayedSession.endedAt && (
                <>
                  <span>•</span>
                  <span>
                    {isAr ? 'النهاية:' : 'Ended:'} {fmtDateTime(displayedSession.endedAt)}
                  </span>
                </>
              )}
              <span>•</span>
              <span>
                {summary.countedCount}/{summary.totalRequiredCount}{' '}
                {isAr ? 'صنف معدود' : 'counted'} ({summary.completionPercent}%) •{' '}
                {isAr ? `مثبّت: ${summary.lockedCount}` : `Locked: ${summary.lockedCount}`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {!isReadOnly && (
            <>
              <button
                type="button"
                onClick={() => setActiveSubTab('stocktake_phones')}
                className={`px-3 py-2 rounded-xl font-extrabold flex items-center gap-1.5 border transition-colors ${
                  onlinePhonesCount > 0
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-100 dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? `ربط الهاتف (${onlinePhonesCount})`
                    : `Phones (${onlinePhonesCount})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateActiveSession((s) => ({ ...s, blindCountForPhones: !s.blindCountForPhones }))
                }
                className={`px-3 py-2 rounded-xl font-extrabold flex items-center gap-1.5 border ${
                  displayedSession.blindCountForPhones
                    ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                    : 'bg-slate-100 dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                }`}
                title={isAr ? 'إخفاء رصيد جوليب عن الهواتف المربوطة' : 'Hide system stock on connected phones'}
              >
                {displayedSession.blindCountForPhones ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">
                  {displayedSession.blindCountForPhones
                    ? isAr ? 'جرد أعمى' : 'Blind ON'
                    : isAr ? 'إظهار الرصيد' : 'Blind OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => updateActiveSession((s) => lockAllCountedInSession(s))}
                className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isAr ? 'تثبيت المعدود' : 'Lock Counted'}</span>
              </button>

              <button
                type="button"
                onClick={handleRefreshCatalogOnly}
                disabled={syncingLive || fetchingFullCatalog}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-50 text-slate-800 dark:text-slate-100 font-extrabold flex items-center gap-1.5"
                title={
                  isAr
                    ? 'سحب وتحديث كل أصناف وأرصدة جوليب (شاملة رصيد 0) للأصناف غير المثبّتة فقط — الأصناف المثبّتة تحتفظ برصيدها وقت التثبيت'
                    : 'Pull all Juleb items (incl. 0-stock) for unlocked items only — locked items keep their frozen stock'
                }
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingLive || fetchingFullCatalog ? 'animate-spin' : ''}`} />
                <span className="hidden xl:inline">
                  {fetchingFullCatalog
                    ? isAr
                      ? 'جاري السحب...'
                      : 'Pulling...'
                    : isAr
                    ? 'تحديث جوليب'
                    : 'Refresh Juleb'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleEndStocktake}
                className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>{isAr ? 'إنهاء الجرد' : 'End Stocktake'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleArchiveSession(displayedSession.id)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{isAr ? 'أرشفة' : 'Archive'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => exportStocktakeToExcel(displayedSession, computedItems, summary, isAr)}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isAr ? 'تصدير Excel' : 'Export Excel'}</span>
          </button>

          <button
            type="button"
            onClick={handleManualServerSync}
            disabled={manualSyncingServer}
            className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-extrabold flex items-center gap-1.5"
            title={isAr ? 'مزامنة الجرد عبر السيرفر الداخلي' : 'Sync stocktake with local server'}
          >
            <Server className={`w-3.5 h-3.5 ${manualSyncingServer ? 'animate-pulse text-brand-500' : ''}`} />
          </button>

          <button
            type="button"
            disabled={fetchingFullCatalog || syncingLive}
            onClick={handleStartNewSessionFromJuleb}
            className="px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>{isAr ? 'جرد جديد' : 'New Stocktake'}</span>
          </button>

          {sessions.length >= 2 && (
            <button
              type="button"
              onClick={() => openMergeModal(displayedSession.id)}
              className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
            >
              <GitMerge className="w-3.5 h-3.5" />
              <span>{isAr ? 'دمج جردين' : 'Merge'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowArchiveModal(true)}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 font-extrabold flex items-center gap-1.5"
          >
            <Archive className="w-3.5 h-3.5 text-brand-500" />
            <span>
              {isAr ? `الأرشيف (${sessions.length})` : `Archive (${sessions.length})`}
            </span>
          </button>
        </div>
      </div>

      {catalogNotice && (
        <div
          className={`rounded-2xl border px-4 py-3 text-xs font-bold flex items-center justify-between gap-2 ${
            catalogNotice.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
          }`}
        >
          <span>{catalogNotice.text}</span>
          <button
            type="button"
            onClick={() => setCatalogNotice(null)}
            className="p-1 rounded-lg opacity-70 hover:opacity-100 flex-shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-views */}
      {(activeSubTab === 'stocktake_dashboard' || !activeSubTab) && (
        <StocktakeDashboard
          session={displayedSession}
          summary={summary}
          isAr={isAr}
          onGoToTab={setActiveSubTab}
          onSelectSection={(secId) =>
            !isReadOnly && updateActiveSession((s) => ({ ...s, activeSectionId: secId }))
          }
        />
      )}

      {activeSubTab === 'stocktake_count' && (
        <StocktakeSectionsAndScan
          session={displayedSession}
          computedItems={computedItems}
          isAr={isAr}
          readOnly={isReadOnly}
          onSelectSection={(secId) => {
            if (isReadOnly) {
              setSessions((prev) =>
                prev.map((s) => (s.id === displayedSession.id ? { ...s, activeSectionId: secId } : s))
              );
            } else {
              updateActiveSession((s) => ({ ...s, activeSectionId: secId }));
            }
          }}
          onAddSection={(name) =>
            updateActiveSession((s) => addSectionToSession(s, name).session)
          }
          onBatchAddSections={(prefix, start, count) =>
            updateActiveSession((s) => {
              let next = s;
              for (let i = 0; i < count; i++) {
                next = addSectionToSession(next, `${prefix} ${start + i}`).session;
              }
              return next;
            })
          }
          onRenameSection={(secId, newName) =>
            updateActiveSession((s) => renameSectionInSession(s, secId, newName))
          }
          onDeleteSection={(secId) =>
            updateActiveSession((s) => deleteSectionFromSession(s, secId))
          }
          onLockSection={(secId) =>
            updateActiveSession((s) => lockAllCountedInSession(s, secId))
          }
          onLookupForModal={(rawCode, sectionId, knownProductKey) =>
            buildLookupPayload(rawCode, sectionId, knownProductKey)
          }
          onCommitModalCount={(params) => {
            const res = commitModalCount({
              ...params,
              deviceName: isAr ? 'الكمبيوتر' : 'PC',
              source: 'pc_scanner',
            });
            if (res.blockedByLock) playScanSound('locked');
            else if (res.isUnknown) playScanSound('unknown');
            else playScanSound('success');
            return res;
          }}
          onScanBarcode={(rawCode, qty, sectionId) =>
            processBarcodeScan({
              rawCode,
              qty,
              sectionId,
              deviceName: isAr ? 'الكمبيوتر (سكانر)' : 'PC Scanner',
              source: 'pc_scanner',
              autoRegisterUnknown: false,
            })
          }
          onRegisterUnknown={(parsedCode, qty, sectionId, customName) => {
            updateActiveSession((s) =>
              addUnknownBarcodeAndCount(s, {
                parsedCode,
                rawCode: parsedCode,
                qty,
                sectionId,
                deviceName: isAr ? 'الكمبيوتر' : 'PC',
                source: 'pc_manual',
                customName,
              }).session
            );
            playScanSound('unknown');
          }}
          onCountCatalogProduct={(product, qty, sectionId) => {
            updateActiveSession((s) =>
              applyProductCountDelta(s, {
                productKey: product.key,
                sectionId,
                delta: qty,
                rawCode: product.gtin || product.barcode || product.code,
                parsedCode: product.gtin || product.barcode || product.code,
                deviceName: isAr ? 'بحث يدوي (كمبيوتر)' : 'PC Manual Search',
                source: 'pc_manual',
              }).session
            );
            playScanSound('success');
          }}
          onSetItemSectionQty={(productKey, sectionId, qty) =>
            updateActiveSession((s) =>
              setItemSectionQtyInSession(s, {
                productKey,
                sectionId,
                qty,
                deviceName: isAr ? 'تعديل يدوي' : 'Manual Edit',
              }).session
            )
          }
          onToggleLock={(productKey, sectionId) =>
            updateActiveSession((s) => toggleItemLockInSession(s, productKey, undefined, sectionId))
          }
        />
      )}

      {activeSubTab === 'stocktake_items' && (
        <StocktakeItemsTable
          session={displayedSession}
          computedItems={computedItems}
          isAr={isAr}
          readOnly={isReadOnly}
          onToggleLock={(productKey) =>
            updateActiveSession((s) => toggleItemLockInSession(s, productKey))
          }
          onLockAllCounted={() =>
            updateActiveSession((s) => lockAllCountedInSession(s))
          }
          onSetItemTotalQty={(productKey, totalQty) =>
            updateActiveSession((s) =>
              setItemTotalQtyInSession(s, {
                productKey,
                totalQty,
                deviceName: isAr ? 'تعديل إجمالي الجدول' : 'Items Table Total Edit',
                fallbackSectionId: s.activeSectionId || s.sections[0]?.id,
              }).session
            )
          }
        />
      )}

      {activeSubTab === 'stocktake_phones' && !isReadOnly && (
        <StocktakePhoneConnectModal
          roomCode={roomCode}
          hostReady={hostReady}
          hostError={hostError}
          lanHubReady={lanHubReady}
          lanIps={lanIps}
          lanPort={lanPort}
          blindCount={displayedSession.blindCountForPhones}
          connectedPhones={allConnectedPhones}
          scanLogs={displayedSession.scanLogs}
          isAr={isAr}
          onToggleBlindCount={() =>
            updateActiveSession((s) => ({ ...s, blindCountForPhones: !s.blindCountForPhones }))
          }
          onDisconnectPhone={async (pid) => {
            const isLan = lanPhones.some((lp) => lp.peerId === pid);
            if (isLan) {
              await disconnectStocktakeLanPhone(pid);
              setLanPhones((prev) => prev.filter((lp) => lp.peerId !== pid));
            } else {
              hostRef.current?.disconnectPhone(pid);
            }
          }}
          onRestartHost={() => startHost(roomCode)}
          onRetryLanHub={() => syncSessionToLanHub(true)}
        />
      )}

      {renderArchiveModal()}
      {renderMergeModal()}
    </div>
  );
};
