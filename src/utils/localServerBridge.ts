import {
  BranchAnalyticsSnapshot,
  EStockBridgeStatus,
  EStockConfigPayload,
  EStockDiscoverResult,
  ItemMovementCardData,
  Language,
  ProductAnalyticsItem,
  SheetData,
  StocktakeSession,
  StocktakeSyncStore,
  UnifiedServerStatus,
  UnifiedServerUpdateInfo,
  WorkbookData,
} from '../types';
import { analyzeColumns } from './excelParser';

export const EXPECTED_SERVER_VERSION = '3.7.0';
export const EXPECTED_EXTENSION_VERSION = '2.8.0';

const LOCAL_SYNC_ENDPOINTS = ['http://127.0.0.1:8080', 'http://localhost:8080'];
const LOCAL_PRINT_ENDPOINTS = ['http://127.0.0.1:9123', 'http://localhost:9123'];
const LOCAL_ESTOCK_ENDPOINTS = [
  'http://127.0.0.1:8080',
  'http://localhost:8080',
  'http://127.0.0.1:8081',
  'http://localhost:8081',
];
const MANIFEST_URLS = [
  './downloads/server_version.json',
  'https://deposit-rust-three.vercel.app/downloads/server_version.json',
  'https://label.ahesolu.com/downloads/server_version.json',
];

let lastDiscoveredSyncBase = LOCAL_SYNC_ENDPOINTS[0];
let lastDiscoveredEStockBase = LOCAL_ESTOCK_ENDPOINTS[0];

export function compareSemver(a: string | null | undefined, b: string | null | undefined): number {
  const pa = String(a || '0')
    .replace(/[^0-9.]/g, '')
    .split('.');
  const pb = String(b || '0')
    .replace(/[^0-9.]/g, '')
    .split('.');
  for (let i = 0; i < 3; i++) {
    const va = parseInt(pa[i] || '0', 10) || 0;
    const vb = parseInt(pb[i] || '0', 10) || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 2500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timer);
  }
}

export function getInstalledExtensionVersionFromDom(): string | null {
  if (typeof document === 'undefined' || !document.documentElement) return null;
  return document.documentElement.dataset.datasoluExtVersion || null;
}

export function sendExtensionMessage<T = any>(
  type: string,
  payload: Record<string, any> = {},
  timeoutMs = 15000
): Promise<T | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const requestId = `ds_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    let done = false;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || !event.data) return;
      if (event.data.source === 'datasolu-ext' && event.data.requestId === requestId) {
        done = true;
        cleanup();
        resolve((event.data.response as T) ?? null);
      }
    };

    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        cleanup();
        resolve(null);
      }
    }, timeoutMs);

    window.addEventListener('message', onMessage);
    try {
      window.postMessage({ source: 'datasolu-app', requestId, type, payload }, '*');
    } catch {
      cleanup();
      resolve(null);
    }
  });
}

export async function pingExtension(): Promise<{ ready: boolean; version: string | null }> {
  const domVer = getInstalledExtensionVersionFromDom();
  const res = await sendExtensionMessage<{ ok?: boolean; version?: string }>('DATASOLU_EXT_PING', {}, 1200);
  if (res && res.ok) {
    return { ready: true, version: res.version || domVer || EXPECTED_EXTENSION_VERSION };
  }
  return { ready: Boolean(domVer), version: domVer };
}

export async function checkUnifiedServerStatusAndUpdate(
  _force = false
): Promise<{ status: UnifiedServerStatus; update: UnifiedServerUpdateInfo }> {
  const now = Date.now();
  const orderedSync = [
    lastDiscoveredSyncBase,
    ...LOCAL_SYNC_ENDPOINTS.filter((u) => u !== lastDiscoveredSyncBase),
  ];

  let syncOnline = false;
  let runningVersion: string | null = null;
  let serverId: string | null = null;
  let isUnified = false;
  let analyticsBridge = false;
  let estockBridge = false;
  let estockBaseUrl: string | null = null;
  let estockConfigured = false;
  let estockDatabase: string | null = null;
  let estockServer: string | null = null;
  let printerName = '';

  for (const base of orderedSync) {
    try {
      const res = await fetchWithTimeout(`${base}/api/ping`, {}, 1800);
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          syncOnline = true;
          lastDiscoveredSyncBase = base;
          runningVersion = String(data.version || '1.0.0');
          serverId = data.serverId ? String(data.serverId) : null;
          isUnified = Boolean(
            data.unified ||
              data.serverId === 'pharmacy-unified-server' ||
              data.serverId === 'estock-datasolu-bridge' ||
              compareSemver(runningVersion, '3.2.0') >= 0
          );
          analyticsBridge = Boolean(
            data.analyticsBridge ||
              data.estockBridge ||
              compareSemver(runningVersion, '3.4.0') >= 0
          );
          if (data.estockBridge) {
            estockBridge = true;
            estockBaseUrl = base;
            lastDiscoveredEStockBase = base;
          }
          printerName = String(data.printer || '');
          break;
        }
      }
    } catch {
      // try next
    }
  }

  // Probe E-Stock bridge status on 8080/8081
  const orderedEStock = [
    ...(estockBaseUrl ? [estockBaseUrl] : [lastDiscoveredEStockBase]),
    ...LOCAL_ESTOCK_ENDPOINTS.filter((u) => u !== (estockBaseUrl || lastDiscoveredEStockBase)),
  ];
  for (const eBase of orderedEStock) {
    try {
      const eRes = await fetchWithTimeout(`${eBase}/api/estock/status`, {}, 1500);
      if (eRes.ok) {
        const eData = await eRes.json();
        if (eData && eData.ok) {
          estockBridge = true;
          estockBaseUrl = eBase;
          lastDiscoveredEStockBase = eBase;
          estockConfigured = Boolean(eData.configured);
          estockDatabase = eData.config?.database ? String(eData.config.database) : null;
          estockServer = eData.config?.server ? String(eData.config.server) : null;
          break;
        }
      }
    } catch {
      // ignore
    }
  }

  let printOnline = false;
  for (const pBase of LOCAL_PRINT_ENDPOINTS) {
    try {
      const stRes = await fetchWithTimeout(`${pBase}/status`, {}, 1400);
      if (stRes.ok) {
        const stJson = await stRes.json();
        if (stJson && stJson.status === 'online') {
          printOnline = true;
          if (!printerName && stJson.config && stJson.config.printer) {
            printerName = String(stJson.config.printer);
          }
          if (runningVersion === null) {
            runningVersion = String(stJson.version || (stJson.config && stJson.config.version) || '3.0.0');
            isUnified = Boolean(stJson.unified || stJson.serverId === 'pharmacy-unified-server');
          }
          break;
        }
      }
    } catch {
      // ignore
    }
  }

  const extPing = await pingExtension();

  let latestVersion = EXPECTED_SERVER_VERSION;
  let latestExtensionVersion = EXPECTED_EXTENSION_VERSION;
  let downloadUrl = './downloads/Pharmacy_Local_Server.bat';
  let extensionDownloadUrl = './downloads/Juleb_POS_Extension.zip';
  let changelog = '';

  const manifestResults = await Promise.allSettled(
    MANIFEST_URLS.map((u) => fetchWithTimeout(`${u}?t=${now}`, {}, 2500))
  );

  for (let i = 0; i < manifestResults.length; i++) {
    const r = manifestResults[i];
    if (r.status !== 'fulfilled' || !r.value.ok) continue;
    try {
      const m = await r.value.json();
      if (!m || !m.latestVersion) continue;
      const cmp = compareSemver(m.latestVersion, latestVersion);
      if (cmp > 0) {
        latestVersion = String(m.latestVersion);
        if (m.downloadUrl) downloadUrl = String(m.downloadUrl);
        if (m.extensionDownloadUrl) extensionDownloadUrl = String(m.extensionDownloadUrl);
        if (m.changelog) changelog = String(m.changelog);
      } else if (cmp === 0 && i === 0) {
        downloadUrl = './downloads/Pharmacy_Local_Server.bat';
        if (m.extensionDownloadUrl) extensionDownloadUrl = String(m.extensionDownloadUrl);
        if (m.changelog && !changelog) changelog = String(m.changelog);
      }
      if (m.latestExtensionVersion && compareSemver(m.latestExtensionVersion, latestExtensionVersion) > 0) {
        latestExtensionVersion = String(m.latestExtensionVersion);
      }
    } catch {
      // ignore invalid JSON
    }
  }

  const isStandaloneEStockBridge = serverId === 'estock-datasolu-bridge';
  const missingAnalyticsBridge = Boolean(syncOnline && !analyticsBridge);
  const updateAvailable = Boolean(
    !isStandaloneEStockBridge &&
      runningVersion !== null &&
      (compareSemver(runningVersion, latestVersion) < 0 || !isUnified || missingAnalyticsBridge)
  );
  const extensionUpdateAvailable = Boolean(
    extPing.ready &&
      extPing.version &&
      compareSemver(extPing.version, latestExtensionVersion) < 0
  );

  return {
    status: {
      syncOnline,
      printOnline,
      extensionReady: extPing.ready,
      extensionVersion: extPing.version,
      runningVersion,
      serverId,
      isUnified,
      analyticsBridge,
      estockBridge,
      estockBaseUrl,
      estockConfigured,
      estockDatabase,
      estockServer,
      printerName,
      baseUrl: lastDiscoveredSyncBase,
    },
    update: {
      updateAvailable,
      extensionUpdateAvailable,
      runningVersion,
      latestVersion,
      runningExtensionVersion: extPing.version,
      latestExtensionVersion,
      downloadUrl,
      extensionDownloadUrl,
      changelog,
      missingAnalyticsBridge,
    },
  };
}

export async function fetchBranchSnapshot(
  options: { metaOnly?: boolean } = {}
): Promise<{
  ok: boolean;
  exists: boolean;
  updatedAt: number;
  meta?: Record<string, any>;
  snapshot: BranchAnalyticsSnapshot | null;
}> {
  const metaOnly = Boolean(options.metaOnly);
  const orderedSync = [
    lastDiscoveredSyncBase,
    ...LOCAL_SYNC_ENDPOINTS.filter((u) => u !== lastDiscoveredSyncBase),
  ];

  for (const base of orderedSync) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/analytics/snapshot${metaOnly ? '?meta=1' : ''}`,
        {},
        metaOnly ? 2200 : 12000
      );
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          lastDiscoveredSyncBase = base;
          if (metaOnly) {
            return {
              ok: true,
              exists: Boolean(data.exists),
              updatedAt: Number(data.updatedAt) || 0,
              meta: data,
              snapshot: null,
            };
          }
          if (data.exists && Array.isArray(data.products)) {
            return {
              ok: true,
              exists: true,
              updatedAt: Number(data.updatedAt || data.syncedAt) || Date.now(),
              snapshot: data as BranchAnalyticsSnapshot,
            };
          }
          return { ok: true, exists: false, updatedAt: 0, snapshot: null };
        }
      }
    } catch {
      // try next
    }
  }

  // Fallback via Chrome Extension bridge
  const extRes = await sendExtensionMessage<any>(
    'DATASOLU_GET_SNAPSHOT',
    { metaOnly },
    metaOnly ? 3000 : 12000
  );
  if (extRes && extRes.ok) {
    if (metaOnly) {
      return {
        ok: true,
        exists: Boolean(extRes.exists),
        updatedAt: Number(extRes.updatedAt) || 0,
        meta: extRes.meta,
        snapshot: null,
      };
    }
    if (extRes.snapshot && Array.isArray(extRes.snapshot.products)) {
      return {
        ok: true,
        exists: true,
        updatedAt: Number(extRes.updatedAt || extRes.snapshot.syncedAt) || Date.now(),
        snapshot: extRes.snapshot as BranchAnalyticsSnapshot,
      };
    }
  }

  return { ok: false, exists: false, updatedAt: 0, snapshot: null };
}

async function resolveEStockBaseUrl(): Promise<string | null> {
  const ordered = [
    lastDiscoveredEStockBase,
    ...LOCAL_ESTOCK_ENDPOINTS.filter((u) => u !== lastDiscoveredEStockBase),
  ];
  for (const base of ordered) {
    try {
      const r = await fetchWithTimeout(`${base}/api/estock/status`, {}, 1500);
      if (r.ok) {
        const j = await r.json();
        if (j && j.ok) {
          lastDiscoveredEStockBase = base;
          return base;
        }
      }
    } catch {
      // try next
    }
  }
  return null;
}

export async function fetchEStockStatus(): Promise<(EStockBridgeStatus & { baseUrl?: string }) | null> {
  const base = await resolveEStockBaseUrl();
  if (!base) return null;
  try {
    const r = await fetchWithTimeout(`${base}/api/estock/status`, {}, 3000);
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.ok ? { ...(j as EStockBridgeStatus), baseUrl: base } : null;
  } catch {
    return null;
  }
}

export async function discoverEStockDatabase(payload: {
  server: string;
  authMode: 'windows' | 'sql';
  username?: string;
  password?: string;
  database?: string;
}): Promise<EStockDiscoverResult> {
  const base = await resolveEStockBaseUrl();
  if (!base) {
    return {
      ok: false,
      error: 'أداة ربط E-Stock غير مشغّلة على الجهاز (8080/8081). شغّل EStock_DataSolu_Bridge.bat أولاً.',
      server: payload.server,
      databases: [],
      selectedDatabase: '',
      tables: [],
      suggestedMap: {},
    };
  }
  try {
    const r = await fetchWithTimeout(
      `${base}/api/estock/discover`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      25000
    );
    return (await r.json()) as EStockDiscoverResult;
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'فشل الاتصال بخادم SQL Server.',
      server: payload.server,
      databases: [],
      selectedDatabase: '',
      tables: [],
      suggestedMap: {},
    };
  }
}

export async function saveEStockConfig(
  payload: EStockConfigPayload
): Promise<{ ok: boolean; error?: string }> {
  const base = await resolveEStockBaseUrl();
  if (!base) {
    return { ok: false, error: 'أداة ربط E-Stock غير مشغّلة.' };
  }
  try {
    const r = await fetchWithTimeout(
      `${base}/api/estock/config`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      10000
    );
    return await r.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'فشل حفظ إعدادات E-Stock.' };
  }
}

export async function triggerEStockSync(periodDays?: number): Promise<{
  ok: boolean;
  snapshot?: BranchAnalyticsSnapshot | null;
  productsCount?: number;
  dailySalesCount?: number;
  priceChangesCount?: number;
  error?: string;
}> {
  const base = await resolveEStockBaseUrl();
  if (!base) {
    return { ok: false, error: 'أداة ربط E-Stock غير متصلة.' };
  }
  try {
    const r = await fetchWithTimeout(
      `${base}/api/estock/sync`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(periodDays ? { periodDays } : {}),
      },
      90000
    );
    return await r.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'فشل سحب البيانات من E-Stock SQL.' };
  }
}

export async function restoreEStockBackup(payload: {
  bakPath: string;
  server?: string;
  authMode?: 'windows' | 'sql';
  username?: string;
  password?: string;
  targetDatabase?: string;
  periodDays?: number;
  autoSync?: boolean;
}): Promise<{
  ok: boolean;
  server?: string;
  database?: string;
  branchName?: string;
  currencySymbol?: string;
  discovered?: EStockDiscoverResult;
  productsCount?: number;
  dailySalesCount?: number;
  priceChangesCount?: number;
  snapshot?: BranchAnalyticsSnapshot | null;
  error?: string;
}> {
  const base = await resolveEStockBaseUrl();
  if (!base) {
    return { ok: false, error: 'أداة ربط E-Stock غير مشغّلة (8080/8081). شغّل EStock_DataSolu_Bridge.bat أولاً.' };
  }
  try {
    const r = await fetchWithTimeout(
      `${base}/api/estock/restore-backup`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoSync: true, ...payload }),
      },
      180000
    );
    return await r.json();
  } catch (err: any) {
    return { ok: false, error: err?.message || 'فشل استعادة النسخة الاحتياطية .bak.' };
  }
}

export function getEStockSchemaExportUrl(): string {
  return `${lastDiscoveredEStockBase}/api/estock/schema-export`;
}

export async function triggerBranchLiveSync(
  periodDays = 90
): Promise<{
  ok: boolean;
  julebTabOpen?: boolean;
  fromCache?: boolean;
  snapshot?: BranchAnalyticsSnapshot | null;
  error?: string;
}> {
  const res = await sendExtensionMessage<any>('DATASOLU_SYNC_NOW', { periodDays }, 90000);
  if (res && res.ok) {
    return res;
  }

  // Fallback: Check if E-Stock SQL Bridge is active & configured
  const estockStatus = await fetchEStockStatus();
  if (estockStatus && estockStatus.configured) {
    const syncRes = await triggerEStockSync(periodDays);
    if (syncRes.ok && syncRes.snapshot) {
      return { ok: true, fromCache: false, snapshot: syncRes.snapshot };
    }
    return {
      ok: false,
      error: syncRes.error || 'تعذّر سحب بيانات E-Stock من قاعدة البيانات.',
    };
  }

  if (!res) {
    return {
      ok: false,
      error: 'تعذّر التواصل مع إضافة جوليب أو أداة ربط E-Stock — راجع صفحة دليل التشغيل.',
    };
  }
  return res;
}

export async function lookupBarcodeInJuleb(code: string): Promise<{
  ok: boolean;
  notFound?: boolean;
  parsedCode?: string;
  product?: {
    id: number;
    name: string;
    code: string;
    barcode: string;
    gtin?: string;
    extraBarcodes?: string[];
    category: string;
    salePrice: number;
    costPrice: number;
    onHand: number;
    available: number;
  };
  error?: string;
}> {
  const res = await sendExtensionMessage<any>('DATASOLU_LOOKUP_BARCODE', { code }, 15000);
  if (!res) {
    return {
      ok: false,
      error: 'إضافة جوليب غير متاحة أو تبويب جوليب غير مفتوح.',
    };
  }
  return res;
}

export async function fetchFullStocktakeCatalogFromJuleb(): Promise<{
  ok: boolean;
  fullCatalog?: boolean;
  totalProducts?: number;
  zeroStockCount?: number;
  inStockCount?: number;
  julebTabOpen?: boolean;
  unsupportedExtension?: boolean;
  snapshot?: BranchAnalyticsSnapshot | null;
  error?: string;
}> {
  const res = await sendExtensionMessage<any>('DATASOLU_FETCH_STOCKTAKE_CATALOG', {}, 240000);
  if (!res) {
    return {
      ok: false,
      error: 'تعذّر التواصل مع إضافة جوليب — تأكد من تثبيت الإضافة وفتح تبويب جوليب.',
    };
  }
  if (res.ok === false && /Unknown request/i.test(String(res.error || ''))) {
    return {
      ok: false,
      unsupportedExtension: true,
      error: 'إضافة جوليب المثبتة قديمة ولا تدعم سحب أصناف الرصيد الصفر — حدّث الإضافة إلى v2.8.0 من دليل التشغيل.',
    };
  }
  return {
    ok: Boolean(res.ok),
    fullCatalog: Boolean(res.fullCatalog),
    totalProducts: Number(res.totalProducts || res.snapshot?.products?.length) || 0,
    zeroStockCount: Number(res.zeroStockCount) || 0,
    inStockCount: Number(res.inStockCount) || 0,
    julebTabOpen: res.julebTabOpen,
    snapshot: (res.snapshot as BranchAnalyticsSnapshot) || null,
    error: res.error,
  };
}

async function callLocalSyncEndpoint<T = any>(
  pathWithQuery: string,
  options: RequestInit = {},
  timeoutMs = 2500
): Promise<T | null> {
  const orderedSync = [
    lastDiscoveredSyncBase,
    ...LOCAL_SYNC_ENDPOINTS.filter((u) => u !== lastDiscoveredSyncBase),
  ];
  for (const base of orderedSync) {
    try {
      const res = await fetchWithTimeout(`${base}${pathWithQuery}`, options, timeoutMs);
      if (res.ok) {
        const data = await res.json();
        lastDiscoveredSyncBase = base;
        return data as T;
      }
    } catch {
      // try next
    }
  }
  return null;
}

export interface StocktakeLanPingResult {
  ok: boolean;
  version?: string;
  stocktakeLanBridge?: boolean;
  lanPort?: number;
  lanIps?: string[];
  hasSession?: boolean;
  sessionId?: string;
  catalogVersion?: number;
  stateVersion?: number;
  eventsSeq?: number;
}

export async function fetchStocktakeLanPing(): Promise<StocktakeLanPingResult | null> {
  return callLocalSyncEndpoint<StocktakeLanPingResult>('/api/stocktake/ping', {}, 1500);
}

export async function pushStocktakeHostSync(payload: {
  sessionId: string;
  roomCode: string;
  title: string;
  branchName: string;
  currencyCode: string;
  blindCount: boolean;
  sections: Array<{ id: string; name: string; createdAt?: number; order?: number }>;
  catalogSig: string;
  ackSeq?: number;
  products?: Array<{
    k: string;
    n: string;
    c: string;
    b: string;
    g?: string;
    e?: string[];
    cat: string;
    sp: number;
    cp: number;
    st: number;
    u?: boolean;
  }>;
  records: Record<
    string,
    { sc: Record<string, number>; ls?: Record<string, boolean>; lk?: boolean }
  >;
}): Promise<{
  ok: boolean;
  needCatalog?: boolean;
  catalogVersion?: number;
  stateVersion?: number;
  eventsSeq?: number;
  lanPort?: number;
  lanIps?: string[];
} | null> {
  return callLocalSyncEndpoint(
    '/api/stocktake/host-sync',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    25000
  );
}

export interface StocktakeLanEventItem {
  seq: number;
  type: 'COMMIT_COUNT' | 'CREATE_SECTION';
  eventId: string;
  createdAt: number;
  deviceId?: string;
  deviceName?: string;
  productKey?: string;
  rawCode?: string;
  parsedCode?: string;
  sectionId?: string;
  mode?: 'set' | 'add';
  qty?: number;
  lock?: boolean;
  unlockFirst?: boolean;
  customName?: string;
  name?: string;
}

export interface StocktakeLanPhoneStatus {
  deviceId: string;
  deviceName: string;
  sectionId: string;
  sectionName: string;
  scanCount: number;
  connectedAt: number;
  lastSeenAt: number;
  online: boolean;
  revoked?: boolean;
  transport?: 'lan_app';
}

export async function pollStocktakeLanEvents(sinceSeq: number): Promise<{
  ok: boolean;
  lastSeq: number;
  events: StocktakeLanEventItem[];
  pendingLookups: Array<{
    requestId: string;
    rawCode: string;
    parsedCode: string;
    sectionId: string;
    createdAt: number;
  }>;
  phones: StocktakeLanPhoneStatus[];
  lanPort?: number;
  lanIps?: string[];
} | null> {
  return callLocalSyncEndpoint(`/api/stocktake/events?sinceSeq=${sinceSeq}`, {}, 1800);
}

export async function respondStocktakeLookup(
  requestId: string,
  result: Record<string, any>
): Promise<{ ok: boolean } | null> {
  return callLocalSyncEndpoint(
    '/api/stocktake/lookup-respond',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestId, result }),
    },
    3000
  );
}

export async function disconnectStocktakeLanPhone(
  deviceId: string
): Promise<{ ok: boolean } | null> {
  return callLocalSyncEndpoint(
    '/api/stocktake/disconnect-phone',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId }),
    },
    2000
  );
}

export async function clearStocktakeLanHub(): Promise<{ ok: boolean } | null> {
  return callLocalSyncEndpoint(
    '/api/stocktake/clear',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    },
    2000
  );
}

export async function fetchLocalStocktakeStore(
  options: { metaOnly?: boolean } = {}
): Promise<{
  ok: boolean;
  exists: boolean;
  updatedAt: number;
  store: StocktakeSyncStore | null;
}> {
  const metaOnly = Boolean(options.metaOnly);
  const orderedSync = [
    lastDiscoveredSyncBase,
    ...LOCAL_SYNC_ENDPOINTS.filter((u) => u !== lastDiscoveredSyncBase),
  ];

  let reachedAnyServer = false;
  let serverHasSessionsEndpoint = false;

  for (const base of orderedSync) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/stocktake/sessions${metaOnly ? '?meta=1' : ''}`,
        {},
        metaOnly ? 2500 : 15000
      );
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          lastDiscoveredSyncBase = base;
          reachedAnyServer = true;
          serverHasSessionsEndpoint = true;
          if (metaOnly) {
            return {
              ok: true,
              exists: Boolean(data.exists),
              updatedAt: Number(data.updatedAt) || 0,
              store: null,
            };
          }
          const rawStore = data.store;
          if (rawStore && typeof rawStore === 'object' && Array.isArray(rawStore.sessions)) {
            return {
              ok: true,
              exists: true,
              updatedAt: Number(data.updatedAt || rawStore.updatedAt) || 0,
              store: {
                sessions: rawStore.sessions as StocktakeSession[],
                activeSessionId: rawStore.activeSessionId ? String(rawStore.activeSessionId) : null,
                deletedIds:
                  rawStore.deletedIds && typeof rawStore.deletedIds === 'object'
                    ? (rawStore.deletedIds as Record<string, number>)
                    : {},
                updatedAt: Number(rawStore.updatedAt || data.updatedAt) || 0,
              },
            };
          }
          // Server is online and supports /api/stocktake/sessions, even if empty
          return {
            ok: true,
            exists: false,
            updatedAt: Number(data.updatedAt) || 0,
            store: null,
          };
        }
      } else if (res.status !== 404) {
        reachedAnyServer = true;
      }
    } catch {
      // try next
    }
  }

  // Fallback for older local servers (<= 3.6.0) via /api/analytics/state
  if (!serverHasSessionsEndpoint) {
    for (const base of orderedSync) {
      try {
        const res = await fetchWithTimeout(
          `${base}/api/analytics/state${metaOnly ? '?meta=1' : ''}`,
          {},
          metaOnly ? 2500 : 15000
        );
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok) {
            lastDiscoveredSyncBase = base;
            reachedAnyServer = true;
            if (metaOnly) {
              return {
                ok: true,
                exists: Boolean(data.exists),
                updatedAt: Number(data.updatedAt) || 0,
                store: null,
              };
            }
            const state = data.state && typeof data.state === 'object' ? data.state : {};
            if (state.stocktakeStore && Array.isArray(state.stocktakeStore.sessions)) {
              const rs = state.stocktakeStore;
              return {
                ok: true,
                exists: true,
                updatedAt: Number(rs.updatedAt || data.updatedAt) || 0,
                store: {
                  sessions: rs.sessions as StocktakeSession[],
                  activeSessionId: rs.activeSessionId ? String(rs.activeSessionId) : null,
                  deletedIds:
                    rs.deletedIds && typeof rs.deletedIds === 'object'
                      ? (rs.deletedIds as Record<string, number>)
                      : {},
                  updatedAt: Number(rs.updatedAt || data.updatedAt) || 0,
                },
              };
            }
            if (state.stocktakeActiveSession && state.stocktakeActiveSession.id) {
              const legacySession = state.stocktakeActiveSession as StocktakeSession;
              return {
                ok: true,
                exists: true,
                updatedAt: Number(state.stocktakeUpdatedAt || legacySession.updatedAt || data.updatedAt) || 0,
                store: {
                  sessions: [legacySession],
                  activeSessionId: legacySession.archivedAt || legacySession.endedAt ? null : legacySession.id,
                  deletedIds: {},
                  updatedAt: Number(state.stocktakeUpdatedAt || legacySession.updatedAt || data.updatedAt) || 0,
                },
              };
            }
            return { ok: true, exists: false, updatedAt: 0, store: null };
          }
        }
      } catch {
        // try next
      }
    }
  }

  return { ok: reachedAnyServer, exists: false, updatedAt: 0, store: null };
}

export async function saveLocalStocktakeStore(
  store: StocktakeSyncStore
): Promise<{ ok: boolean; updatedAt?: number }> {
  const orderedSync = [
    lastDiscoveredSyncBase,
    ...LOCAL_SYNC_ENDPOINTS.filter((u) => u !== lastDiscoveredSyncBase),
  ];

  for (const base of orderedSync) {
    try {
      const res = await fetchWithTimeout(
        `${base}/api/stocktake/sessions`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updatedAt: store.updatedAt, store }),
        },
        15000
      );
      if (res.ok) {
        const j = await res.json();
        lastDiscoveredSyncBase = base;
        return { ok: Boolean(j?.ok), updatedAt: Number(j?.updatedAt) || store.updatedAt };
      }
      if (res.status === 404) {
        // Fallback for <= v3.6.0 servers
        const activeSession = store.activeSessionId
          ? store.sessions.find((s) => s.id === store.activeSessionId) || null
          : null;
        return await patchLocalAnalyticsState({
          stocktakeStore: store,
          stocktakeActiveSession: activeSession,
          stocktakeUpdatedAt: store.updatedAt,
        });
      }
    } catch {
      // try next
    }
  }
  return { ok: false };
}

export async function fetchLocalAnalyticsState(): Promise<{
  ok: boolean;
  exists: boolean;
  updatedAt: number;
  state: Record<string, any>;
}> {
  const orderedSync = [
    lastDiscoveredSyncBase,
    ...LOCAL_SYNC_ENDPOINTS.filter((u) => u !== lastDiscoveredSyncBase),
  ];
  for (const base of orderedSync) {
    try {
      const res = await fetchWithTimeout(`${base}/api/analytics/state`, {}, 4000);
      if (res.ok) {
        const data = await res.json();
        if (data && data.ok) {
          lastDiscoveredSyncBase = base;
          return {
            ok: true,
            exists: Boolean(data.exists),
            updatedAt: Number(data.updatedAt) || 0,
            state: data.state && typeof data.state === 'object' ? data.state : {},
          };
        }
      }
    } catch {
      // try next
    }
  }
  return { ok: false, exists: false, updatedAt: 0, state: {} };
}

export async function patchLocalAnalyticsState(
  patch: Record<string, any>
): Promise<{ ok: boolean; updatedAt?: number }> {
  const orderedSync = [
    lastDiscoveredSyncBase,
    ...LOCAL_SYNC_ENDPOINTS.filter((u) => u !== lastDiscoveredSyncBase),
  ];
  for (const base of orderedSync) {
    try {
      const current = await fetchWithTimeout(`${base}/api/analytics/state`, {}, 3500);
      let prevState: Record<string, any> = {};
      if (current.ok) {
        const j = await current.json();
        if (j && j.state && typeof j.state === 'object') {
          prevState = j.state;
        }
      }
      const nextState = { ...prevState, ...patch };
      const postRes = await fetchWithTimeout(
        `${base}/api/analytics/state`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: nextState }),
        },
        8000
      );
      if (postRes.ok) {
        const pj = await postRes.json();
        lastDiscoveredSyncBase = base;
        return { ok: Boolean(pj?.ok), updatedAt: Number(pj?.updatedAt) || Date.now() };
      }
    } catch {
      // try next
    }
  }
  return { ok: false };
}

export async function fetchItemMovementCard(params: {
  productId?: number;
  productName?: string;
  barcode?: string;
  daysBack?: number;
  sourceSystem?: 'juleb' | 'estock' | 'excel';
  fallbackItem?: ProductAnalyticsItem | null;
}): Promise<{ ok: boolean; card?: ItemMovementCardData; error?: string }> {
  // 1. If snapshot source is E-Stock (or Juleb extension is not ready), check E-Stock SQL Bridge first
  if (params.sourceSystem === 'estock') {
    const base = await resolveEStockBaseUrl();
    if (base) {
      try {
        const qs = new URLSearchParams();
        if (params.productId) qs.set('productId', String(params.productId));
        if (params.productName) qs.set('productName', params.productName);
        if (params.barcode) qs.set('barcode', params.barcode);
        qs.set('daysBack', String(params.daysBack ?? 180));
        const r = await fetchWithTimeout(`${base}/api/estock/item-card?${qs.toString()}`, {}, 25000);
        if (r.ok) {
          const j = await r.json();
          if (j && j.ok && j.card) {
            return { ok: true, card: { ...j.card, source: 'estock_live' } };
          }
        }
      } catch {
        // fallback below
      }
    }
  }

  // 2. Try live Juleb RPC via extension
  const extRes = await sendExtensionMessage<{ ok?: boolean; card?: ItemMovementCardData; error?: string }>(
    'DATASOLU_GET_ITEM_CARD',
    {
      productId: params.productId,
      productName: params.productName,
      barcode: params.barcode,
      daysBack: params.daysBack ?? 180,
    },
    30000
  );

  if (extRes && extRes.ok && extRes.card) {
    return { ok: true, card: { ...extRes.card, source: 'juleb_live' } };
  }

  // 3. Secondary check for E-Stock SQL Bridge if Juleb extension wasn't present
  if (params.sourceSystem !== 'estock') {
    const base = await resolveEStockBaseUrl();
    if (base) {
      try {
        const qs = new URLSearchParams();
        if (params.productId) qs.set('productId', String(params.productId));
        if (params.productName) qs.set('productName', params.productName);
        if (params.barcode) qs.set('barcode', params.barcode);
        qs.set('daysBack', String(params.daysBack ?? 180));
        const r = await fetchWithTimeout(`${base}/api/estock/item-card?${qs.toString()}`, {}, 25000);
        if (r.ok) {
          const j = await r.json();
          if (j && j.ok && j.card) {
            return { ok: true, card: { ...j.card, source: 'estock_live' } };
          }
        }
      } catch {
        // fallback below
      }
    }
  }

  // 2. Fallback to local snapshot/sheet daily sales data
  const it = params.fallbackItem;
  if (it) {
    const sortedDays = [...(it.dailySales || [])].sort((a, b) => a.date.localeCompare(b.date));
    const totalOut = sortedDays.reduce((s, d) => s + d.qty, 0);
    let running = it.currentStock ?? 0;
    const entriesAsc = sortedDays.map((d, idx) => ({
      id: `local-${idx}`,
      date: d.date,
      dateTime: d.date,
      kind: 'sale_out' as const,
      kindLabel: 'مبيعات يومية (من اللقطة المحفوظة)',
      reference: `${d.txCount} عملية`,
      counterparty: 'عملاء الفرع',
      qtyIn: 0,
      qtyOut: d.qty,
      balanceAfter: 0,
    }));
    for (let i = entriesAsc.length - 1; i >= 0; i--) {
      entriesAsc[i].balanceAfter = Math.round(running * 1000) / 1000;
      running += entriesAsc[i].qtyOut;
    }

    return {
      ok: true,
      card: {
        productId: it.productId,
        productName: it.itemName,
        code: it.defaultCode,
        barcode: it.barcode,
        category: it.category,
        currentStock: it.currentStock ?? 0,
        salePrice: it.unitPrice,
        createdDate: it.productCreatedDate,
        daysBack: params.daysBack ?? 180,
        totalIn: it.totalReceivedQty ?? 0,
        totalOut: Math.round(totalOut * 1000) / 1000,
        totalPurchaseIn: it.totalReceivedQty ?? 0,
        totalTransferIn: 0,
        totalSalesOut: Math.round(totalOut * 1000) / 1000,
        totalTransferOut: 0,
        firstReceiptDate: it.firstReceiptDate,
        lastReceiptDate: it.lastReceiptDate,
        receiptCount: it.receiptCount ?? 0,
        activeOutDays: it.activeSaleDays,
        maxSingleDayOut: it.maxSingleDayQty,
        maxSingleDayDate: it.maxSingleDayDate,
        maxSingleDaySales: it.maxSingleDayQty,
        maxSingleDaySalesDate: it.maxSingleDayDate,
        entries: entriesAsc.reverse(),
        dailySeries: sortedDays.map((d) => ({
          date: d.date,
          qtyIn: 0,
          qtyOut: d.qty,
          purchaseIn: 0,
          transferIn: 0,
          salesOut: d.qty,
          transferOut: 0,
          otherOut: 0,
        })),
        source: 'local_snapshot',
      },
    };
  }

  return {
    ok: false,
    error: (extRes && extRes.error) || 'افتح تبويب جوليب (juleb.com) لجلب كارت الحركة التفصيلي.',
  };
}

function buildSheet(name: string, rows: Record<string, any>[]): SheetData {
  if (!rows.length) {
    return { name, headers: [], rows: [], columns: [], rowCount: 0 };
  }
  const headers = Object.keys(rows[0]);
  return {
    name,
    headers,
    rows,
    columns: analyzeColumns(headers, rows),
    rowCount: rows.length,
  };
}

const SNAPSHOT_NON_REAL_CODES = new Set([
  'TIPS', 'TIP', 'DISC', 'DISCOUNT', 'ICN', 'GIFT', 'COUPON', 'LOYALTY',
  'ROUND', 'ROUNDING', 'DELIVERY', 'SHIPPING', 'DEPOSIT', 'DOWNPAYMENT',
  'EXPENSE', 'FEE', 'TAX', 'ADJ', 'UNKNOWN', 'CREDIT_NOTE', 'SERVICE',
]);
const SNAPSHOT_NON_REAL_NAMES_RE =
  /^(tips?|discount|loyalty\s*benefit|gift[\s-]*coupon|unknown\s*product|invoice\s*credit\s*note|credit\s*note|down\s*payment|cash\s*rounding|rounding|delivery(\s*charges?)?|shipping|service\s*charge|pos\s*discount|global\s*discount|خصم|خصومات|إكرامية|كوبون|قسيمة(\s*هدايا)?|نقاط\s*الولاء|إشعار\s*دائن|دفعة\s*مقدمة|تقريب\s*نقدي|منتج\s*غير\s*معروف|رسوم\s*توصيل)$/i;

export function isRealSnapshotProduct(p: {
  name?: string;
  code?: string;
  barcode?: string;
  gtin?: string;
  extraBarcodes?: string[];
  onHand?: number;
}): boolean {
  if (!p) return false;
  const code = String(p.code || '').trim();
  const upperCode = code.toUpperCase();
  if (upperCode && SNAPSHOT_NON_REAL_CODES.has(upperCode)) return false;
  const name = String(p.name || '').trim();
  if (name && SNAPSHOT_NON_REAL_NAMES_RE.test(name)) return false;
  const barcode = String(p.barcode || '').trim();
  const gtin = String(p.gtin || '').trim();
  const hasExtra =
    Array.isArray(p.extraBarcodes) &&
    p.extraBarcodes.some((b) => String(b || '').trim().length > 0);
  if (!code && !barcode && !gtin && !hasExtra) return false;
  return true;
}

export function buildWorkbooksFromSnapshot(
  snapshot: BranchAnalyticsSnapshot,
  lang: Language
): { salesWorkbook: WorkbookData; inventoryWorkbook: WorkbookData } {
  const isAr = lang === 'ar';
  const branchName = snapshot.branchName || snapshot.branch?.name || (isAr ? 'الفرع' : 'Branch');
  const realProducts = (snapshot.products || []).filter((p) => isRealSnapshotProduct(p));
  const prodMap = new Map(realProducts.map((p) => [p.id, p]));
  const syncedDate = snapshot.syncedAt ? new Date(snapshot.syncedAt) : new Date();
  const fallbackDate = snapshot.endDate || syncedDate.toISOString().split('T')[0];

  const colDate = isAr ? 'التاريخ' : 'Date';
  const colItem = isAr ? 'اسم الصنف' : 'Item Name';
  const colCode = isAr ? 'رقم الصنف' : 'Item Code';
  const colBarcode = isAr ? 'الباركود' : 'Barcode';
  const colCat = isAr ? 'القسم / الفئة' : 'Category';
  const colBranch = isAr ? 'الفرع / المنطقة' : 'Branch';
  const colSoldQty = isAr ? 'الكمية المباعة' : 'Sold Qty';
  const colStock = isAr ? 'المخزون الحالي' : 'Current Stock';
  const colRev = isAr ? 'قيمة المبيعات' : 'Revenue';
  const colCost = isAr ? 'التكلفة' : 'Cost';
  const colProfit = isAr ? 'صافي الربح' : 'Profit';
  const colTx = isAr ? 'عدد العمليات' : 'Transactions';
  const colCashier = isAr ? 'الكاشير / الصيدلي' : 'Cashier';
  const colOrders = isAr ? 'عدد الفواتير' : 'Orders Count';
  const colAvgBasket = isAr ? 'متوسط الفاتورة' : 'Avg Basket';
  const colFirstIn = isAr ? 'تاريخ أول دخول' : 'First Entry Date';
  const colLastIn = isAr ? 'تاريخ آخر دخول' : 'Last Entry Date';
  const colLastSale = isAr ? 'تاريخ آخر بيع' : 'Last Sale Date';
  const colRecCount = isAr ? 'عدد مرات الشراء' : 'Purchase Count';
  const colCreated = isAr ? 'تاريخ الإنشاء' : 'Created Date';

  const soldProductIds = new Set<number>();
  const salesRows: Record<string, any>[] = [];
  const inventoryRows: Record<string, any>[] = [];

  const sortedDailySales = [...(snapshot.dailyItemSales || [])].sort((a, b) =>
    String(a.d || '').localeCompare(String(b.d || ''))
  );

  for (const s of sortedDailySales) {
    const p = prodMap.get(s.p);
    if (!p) continue;
    const itemName = p.name || `#${s.p}`;
    const catName = p.category || (isAr ? 'عام' : 'General');
    const qty = Number(s.q) || 0;
    const rev = Math.round((Number(s.r) || 0) * 100) / 100;
    const cost =
      s.c !== undefined && s.c > 0
        ? Math.round(Number(s.c) * 100) / 100
        : p && p.costPrice > 0 && qty > 0
        ? Math.round(p.costPrice * qty * 100) / 100
        : Math.round(rev * 0.72 * 100) / 100;
    const profit = Math.round((rev - cost) * 100) / 100;
    const tx = Math.max(1, Number(s.n) || 1);

    soldProductIds.add(s.p);

    // Put Revenue first among numeric columns so charts/comparisons default cleanly to Monetary Sales
    salesRows.push({
      [colDate]: s.d,
      [colItem]: itemName,
      [colCat]: catName,
      [colBranch]: branchName,
      [colRev]: rev,
      [colCost]: cost,
      [colProfit]: profit,
      [colSoldQty]: qty,
      [colTx]: tx,
    });

    inventoryRows.push({
      [colDate]: s.d,
      [colItem]: itemName,
      [colCode]: p?.code || '',
      [colBarcode]: p?.barcode || '',
      [colCat]: catName,
      [colSoldQty]: qty,
      [colStock]: p ? p.onHand : 0,
      [colRev]: rev,
      [colCost]: cost,
      [colProfit]: profit,
      [colFirstIn]: p?.firstReceiptDate || '',
      [colLastIn]: p?.lastReceiptDate || '',
      [colLastSale]: p?.lastSaleDate || s.d || '',
      [colRecCount]: p?.receiptCount ?? 0,
      [colCreated]: p?.createdDate || '',
    });
  }

  // Add zero-sales stocked / received real products so dead stock, new arrivals & stale items appear in Inventory
  for (const p of realProducts) {
    if (soldProductIds.has(p.id)) continue;
    inventoryRows.push({
      [colDate]: fallbackDate,
      [colItem]: p.name,
      [colCode]: p.code || '',
      [colBarcode]: p.barcode || '',
      [colCat]: p.category || (isAr ? 'عام' : 'General'),
      [colSoldQty]: 0,
      [colStock]: p.onHand ?? 0,
      [colRev]: 0,
      [colCost]: 0,
      [colProfit]: 0,
      [colFirstIn]: p?.firstReceiptDate || '',
      [colLastIn]: p?.lastReceiptDate || '',
      [colLastSale]: p?.lastSaleDate || '',
      [colRecCount]: p?.receiptCount ?? 0,
      [colCreated]: p?.createdDate || '',
    });
  }

  const cashierDailyRows = [...(snapshot.dailyCashierSales || [])]
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
    .map((c) => ({
      [colDate]: c.date,
      [colCashier]: c.cashier,
      [colBranch]: branchName,
      [colRev]: Math.round((Number(c.revenue) || 0) * 100) / 100,
      [colOrders]: Number(c.orders) || 0,
      [colAvgBasket]:
        c.avgOrderValue !== undefined
          ? Math.round((Number(c.avgOrderValue) || 0) * 100) / 100
          : c.orders > 0
          ? Math.round((Number(c.revenue) / Number(c.orders)) * 100) / 100
          : 0,
    }));

  const branchSummaryRows = [...(snapshot.dailyBranchTotals || [])]
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
    .map((b) => ({
      [colDate]: b.date,
      [colBranch]: branchName,
      [colRev]: Math.round((Number(b.revenue) || 0) * 100) / 100,
      [colOrders]: Number(b.orders) || 0,
      [colAvgBasket]:
        b.avgOrderValue !== undefined
          ? Math.round((Number(b.avgOrderValue) || 0) * 100) / 100
          : b.orders > 0
          ? Math.round((Number(b.revenue) / Number(b.orders)) * 100) / 100
          : 0,
    }));

  const salesSheetName = isAr ? 'مبيعات الفرع اليومية' : 'Branch Daily Sales';
  const cashierSheetName = isAr ? 'مبيعات الكاشير اليومية' : 'Daily Cashier Sales';
  const summarySheetName = isAr ? 'ملخص المبيعات اليومي' : 'Daily Branch Summary';
  const invSheetName = isAr ? 'حركة الأصناف والمخزون' : 'SKU Movement & Stock';

  const salesSheets: Record<string, SheetData> = {
    [salesSheetName]: buildSheet(salesSheetName, salesRows),
  };
  if (cashierDailyRows.length > 0) {
    salesSheets[cashierSheetName] = buildSheet(cashierSheetName, cashierDailyRows);
  }
  if (branchSummaryRows.length > 0) {
    salesSheets[summarySheetName] = buildSheet(summarySheetName, branchSummaryRows);
  }

  const invSheets: Record<string, SheetData> = {
    [invSheetName]: buildSheet(invSheetName, inventoryRows),
  };

  const isEStock = snapshot.sourceSystem === 'estock';
  const fileLabel = isEStock
    ? isAr
      ? `اي_ستوك_مباشر_${branchName}_${snapshot.periodDays}يوم`
      : `EStock_Live_${branchName}_${snapshot.periodDays}d`
    : isAr
    ? `جوليب_مباشر_${branchName}_${snapshot.periodDays}يوم`
    : `Juleb_Live_${branchName}_${snapshot.periodDays}d`;

  return {
    salesWorkbook: {
      fileName: `${fileLabel} (Sales)`,
      sheetNames: Object.keys(salesSheets),
      activeSheet: salesSheetName,
      sheets: salesSheets,
      fileSize: 0,
      uploadedAt: syncedDate,
    },
    inventoryWorkbook: {
      fileName: `${fileLabel} (Inventory)`,
      sheetNames: Object.keys(invSheets),
      activeSheet: invSheetName,
      sheets: invSheets,
      fileSize: 0,
      uploadedAt: syncedDate,
    },
  };
}
