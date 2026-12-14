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
} from 'lucide-react';
import {
  BranchAnalyticsSnapshot,
  StocktakeCatalogProduct,
  StocktakeConnectedPhone,
  StocktakeSession,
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
  isSectionLocked,
  lockAllCountedInSession,
  refreshSessionCatalogFromSnapshot,
  renameSectionInSession,
  roundQty,
  setItemSectionQtyInSession,
  toggleItemLockInSession,
} from '../../utils/stocktakeEngine';
import {
  deleteStocktakeSession,
  exportStocktakeSessionJson,
  getActiveStocktakeSessionId,
  loadAllStocktakeSessions,
  saveStocktakeSession,
  setActiveStocktakeSessionId,
  tryRestoreStocktakeFromLocalServer,
} from '../../utils/stocktakeStorage';
import { buildCatalogBarcodeIndex, matchCodeInBarcodeIndex } from '../../utils/gs1Parser';
import { exportStocktakeToExcel } from '../../utils/stocktakeExcelExporter';
import { generateRoomCode, StocktakePeerHost } from '../../utils/stocktakePeerSync';
import {
  disconnectStocktakeLanPhone,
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
  const [loaded, setLoaded] = useState(false);
  const [showArchiveModal, setShowArchiveModal] = useState(false);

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

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId]
  );

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  // Initial load from IndexedDB (+ fallback from Local Server)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let all = await loadAllStocktakeSessions();
      let savedId = await getActiveStocktakeSessionId();

      if (all.length === 0) {
        const restored = await tryRestoreStocktakeFromLocalServer();
        if (restored) {
          all = [restored];
          savedId = restored.id;
          await saveStocktakeSession(restored);
          await setActiveStocktakeSessionId(restored.id);
        }
      }

      if (cancelled) return;
      setSessions(all);
      const chosen =
        (savedId && all.find((s) => s.id === savedId)) ||
        all.find((s) => !s.archivedAt) ||
        all[0] ||
        null;
      setActiveSessionIdState(chosen ? chosen.id : null);
      setLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-create initial stocktake session once liveSnapshot arrives if none exists
  useEffect(() => {
    if (!loaded || sessions.length > 0 || !liveSnapshot || !liveSnapshot.products?.length) return;
    const created = createStocktakeSessionFromSnapshot(liveSnapshot, { isAr });
    setSessions([created]);
    setActiveSessionIdState(created.id);
    saveStocktakeSession(created);
    setActiveStocktakeSessionId(created.id);
  }, [loaded, sessions.length, liveSnapshot, isAr]);

  const updateActiveSession = useCallback(
    (updater: (prev: StocktakeSession) => StocktakeSession): StocktakeSession | null => {
      const current = activeSessionRef.current;
      if (!current) return null;
      const next = updater(current);
      activeSessionRef.current = next;
      saveStocktakeSession(next);
      setSessions((prevList) => prevList.map((s) => (s.id === next.id ? next : s)));
      return next;
    },
    []
  );

  const computedItems = useMemo(() => {
    if (!activeSession) return [];
    return computeAllStocktakeItems(activeSession);
  }, [activeSession]);

  const summary = useMemo(() => {
    if (!activeSession) return null;
    return computeStocktakeSummary(computedItems, activeSession.sections);
  }, [computedItems, activeSession?.sections]);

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
      if (!cur) {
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
      const cur = activeSessionRef.current!;
      if (params.productKey) {
        const prod = cur.products.find((p) => p.key === params.productKey);
        if (prod) {
          let res = {
            session: cur,
            blockedByLock: false,
            newSectionQty: 0,
            newTotalQty: 0,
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
            });
            return res.session;
          });

          if (res.blockedByLock) {
            return {
              ok: false,
              blockedByLock: true,
              isUnknown: Boolean(prod.isUnknown),
              productName: prod.name,
              sectionQty: res.newSectionQty,
              totalCountedQty: res.newTotalQty,
              systemStock: prod.systemStock,
              diffQty: roundQty(res.newTotalQty - prod.systemStock),
              message: isAr
                ? `الصنف «${prod.name}» مثبّت في هذا الرف.`
                : `"${prod.name}" is locked in this shelf.`,
            };
          }

          const diffQty = roundQty(res.newTotalQty - prod.systemStock);
          return {
            ok: true,
            isUnknown: Boolean(prod.isUnknown),
            productName: prod.name,
            sectionQty: res.newSectionQty,
            totalCountedQty: res.newTotalQty,
            systemStock: prod.systemStock,
            diffQty,
            message: isAr
              ? `تم حفظ${params.lock ? ' وتثبيت' : ''} «${prod.name}» (الرف: ${res.newSectionQty} • الإجمالي: ${res.newTotalQty})`
              : `Saved${params.lock ? ' & locked' : ''} "${prod.name}" (Shelf: ${res.newSectionQty}, Total: ${res.newTotalQty})`,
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

  // Start / Restart PeerJS Host
  const startHost = useCallback(
    (codeOverride?: string) => {
      hostRef.current?.destroy();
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
    [roomCode, processBarcodeScan, isAr, updateActiveSession]
  );

  // Initialize PeerJS Host once an active session is ready
  useEffect(() => {
    if (!activeSession || hostRef.current) return;
    startHost(roomCode);
    return () => {
      hostRef.current?.destroy();
      hostRef.current = null;
    };
  }, [Boolean(activeSession)]);

  // Broadcast section/blindCount updates to phones
  useEffect(() => {
    hostRef.current?.broadcastSections();
  }, [activeSession?.sections, activeSession?.blindCountForPhones]);

  const syncSessionToLanHub = useCallback(async (forceCatalog = false) => {
    const s = activeSessionRef.current;
    if (!s) return;
    const sig = `${s.id}|${s.products.length}|${s.products[0]?.key || ''}|${s.products[s.products.length - 1]?.key || ''}`;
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
              st: p.systemStock,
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

  // Push session updates to Local Server LAN Hub (debounced)
  useEffect(() => {
    if (!activeSession || joinRoomCode) return;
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

  // Poll Local Server LAN Hub for phone commits, sections, and Juleb lookup requests
  useEffect(() => {
    if (!activeSession?.id || joinRoomCode) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (cancelled) return;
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
          if (!cur) continue;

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

  const handleStartNewSessionFromJuleb = () => {
    if (!liveSnapshot || !liveSnapshot.products?.length) {
      onTriggerSync();
      return;
    }
    if (
      activeSession &&
      !window.confirm(
        isAr
          ? 'سيتم أرشفة الجرد الحالي والاحتفاظ به في الأرشيف ثم بدء جرد جديد ببيانات جوليب الحالية. متابعة؟'
          : 'Archive the current stocktake and start a fresh one from Juleb?'
      )
    ) {
      return;
    }

    const now = Date.now();
    const updatedPrev = sessions.map((s) =>
      s.id === activeSession?.id ? { ...s, archivedAt: s.archivedAt || now } : s
    );
    updatedPrev.forEach((s) => {
      if (s.id === activeSession?.id) saveStocktakeSession(s);
    });

    const fresh = createStocktakeSessionFromSnapshot(liveSnapshot, { isAr });
    const nextList = [fresh, ...updatedPrev];
    setSessions(nextList);
    setActiveSessionIdState(fresh.id);
    saveStocktakeSession(fresh);
    setActiveStocktakeSessionId(fresh.id);
  };

  const handleRefreshCatalogOnly = () => {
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
        ...sessions.map((s) =>
          s.id === activeSession?.id ? { ...s, archivedAt: s.archivedAt || now } : s
        ),
      ];
      setSessions(nextList);
      setActiveSessionIdState(created.id);
      saveStocktakeSession(created);
      setActiveStocktakeSessionId(created.id);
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
      const restored: StocktakeSession = {
        ...parsed,
        archivedAt: null,
        updatedAt: Date.now(),
      };
      setSessions((prev) => [restored, ...prev.filter((x) => x.id !== restored.id)]);
      setActiveSessionIdState(restored.id);
      saveStocktakeSession(restored);
      setActiveStocktakeSessionId(restored.id);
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

  if (joinRoomCode) {
    return <MobileScannerView roomCode={joinRoomCode} isAr={isAr} />;
  }

  // Empty state (no session & no snapshot yet)
  if (!activeSession || !summary) {
    return (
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
              ? 'اسحب أصناف وأرصدة الفرع مباشرة من جوليب عبر الإضافة، أو ارفع شيت إكسيل لبدء الجرد بالأرفف وقراءة GS1 وربط الهواتف.'
              : 'Sync branch products from Juleb via extension, or upload an Excel catalog to start shelf stocktaking.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={syncingLive}
            onClick={onTriggerSync}
            className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${syncingLive ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'سحب أصناف جوليب وبدء الجرد' : 'Sync Juleb & Start Stocktake'}</span>
          </button>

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
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stocktake Control Header */}
      <div className="rounded-2xl bg-white dark:bg-slate-800/95 border border-slate-200 dark:border-slate-700 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shadow-xs">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                {activeSession.title}
              </h1>
              {activeSession.archivedAt && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-[10px] font-black">
                  {isAr ? 'مؤرشف' : 'Archived'}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeSession.branchName} • {summary.countedCount}/{summary.totalRequiredCount}{' '}
              {isAr ? 'صنف معدود' : 'counted'} ({summary.completionPercent}%) •{' '}
              {isAr ? `مثبّت: ${summary.lockedCount}` : `Locked: ${summary.lockedCount}`}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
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
              activeSession.blindCountForPhones
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                : 'bg-slate-100 dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200'
            }`}
            title={isAr ? 'إخفاء رصيد جوليب عن الهواتف المربوطة' : 'Hide system stock on connected phones'}
          >
            {activeSession.blindCountForPhones ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {activeSession.blindCountForPhones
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
            onClick={() => exportStocktakeToExcel(activeSession, computedItems, summary, isAr)}
            className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isAr ? 'تصدير Excel' : 'Export Excel'}</span>
          </button>

          <button
            type="button"
            onClick={handleRefreshCatalogOnly}
            disabled={syncingLive}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 font-extrabold flex items-center gap-1.5"
            title={isAr ? 'تحديث أصناف وأرصدة جوليب دون مسح المعدود' : 'Refresh Juleb catalog without losing counts'}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingLive ? 'animate-spin' : ''}`} />
            <span className="hidden xl:inline">{isAr ? 'تحديث جوليب' : 'Refresh Juleb'}</span>
          </button>

          <button
            type="button"
            onClick={handleStartNewSessionFromJuleb}
            className="px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold flex items-center gap-1.5 shadow-xs"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>{isAr ? 'جرد جديد' : 'New Stocktake'}</span>
          </button>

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

      {/* Sub-views */}
      {(activeSubTab === 'stocktake_dashboard' || !activeSubTab) && (
        <StocktakeDashboard
          session={activeSession}
          summary={summary}
          isAr={isAr}
          onGoToTab={setActiveSubTab}
          onSelectSection={(secId) =>
            updateActiveSession((s) => ({ ...s, activeSectionId: secId }))
          }
        />
      )}

      {activeSubTab === 'stocktake_count' && (
        <StocktakeSectionsAndScan
          session={activeSession}
          computedItems={computedItems}
          isAr={isAr}
          onSelectSection={(secId) =>
            updateActiveSession((s) => ({ ...s, activeSectionId: secId }))
          }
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
          session={activeSession}
          computedItems={computedItems}
          isAr={isAr}
          onToggleLock={(productKey) =>
            updateActiveSession((s) => toggleItemLockInSession(s, productKey))
          }
          onLockAllCounted={() =>
            updateActiveSession((s) => lockAllCountedInSession(s))
          }
          onSetItemSectionQty={(productKey, sectionId, qty) =>
            updateActiveSession((s) =>
              setItemSectionQtyInSession(s, {
                productKey,
                sectionId,
                qty,
                deviceName: isAr ? 'جدول الأصناف' : 'Items Table',
              }).session
            )
          }
        />
      )}

      {activeSubTab === 'stocktake_phones' && (
        <StocktakePhoneConnectModal
          roomCode={roomCode}
          hostReady={hostReady}
          hostError={hostError}
          lanHubReady={lanHubReady}
          lanIps={lanIps}
          lanPort={lanPort}
          blindCount={activeSession.blindCountForPhones}
          connectedPhones={allConnectedPhones}
          scanLogs={activeSession.scanLogs}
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

      {/* Sessions Archive & Backup Modal */}
      {showArchiveModal && (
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
              <button
                type="button"
                onClick={() => exportStocktakeSessionJson(activeSession)}
                className="px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-extrabold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ نسخة JSON للجلسة الحالية' : 'Export Active JSON'}</span>
              </button>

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
            </div>

            <div className="overflow-y-auto space-y-2.5 flex-1 pe-1">
              {sessions.map((s) => {
                const isCur = s.id === activeSession.id;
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
                      <div className="font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <span>{s.title}</span>
                        {isCur && (
                          <span className="px-2 py-0.5 rounded-full bg-brand-600 text-white text-[10px]">
                            {isAr ? 'مفتوحة الآن' : 'Active'}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {new Date(s.createdAt).toLocaleString(isAr ? 'ar-EG' : 'en-US')} •{' '}
                        {sSum.countedCount}/{sSum.totalRequiredCount} ({sSum.completionPercent}%)
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!isCur && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSessionIdState(s.id);
                            setActiveStocktakeSessionId(s.id);
                            setShowArchiveModal(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-extrabold"
                        >
                          {isAr ? 'فتح' : 'Open'}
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
                      {sessions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm(
                                isAr ? `حذف جلسة «${s.title}» نهائياً؟` : `Delete "${s.title}"?`
                              )
                            ) {
                              deleteStocktakeSession(s.id);
                              setSessions((prev) => {
                                const rem = prev.filter((x) => x.id !== s.id);
                                if (isCur && rem[0]) {
                                  setActiveSessionIdState(rem[0].id);
                                  setActiveStocktakeSessionId(rem[0].id);
                                }
                                return rem;
                              });
                            }
                          }}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title={isAr ? 'حذف' : 'Delete'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
