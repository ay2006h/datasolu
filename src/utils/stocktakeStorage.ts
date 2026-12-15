import { StocktakeSession, StocktakeSyncStore } from '../types';
import {
  fetchLocalAnalyticsState,
  fetchLocalStocktakeStore,
  saveLocalStocktakeStore,
} from './localServerBridge';
import { getStocktakeSessionStatus, isSessionActive } from './stocktakeEngine';

const DB_NAME = 'pharplus_stocktake_db';
const DB_VERSION = 1;
const STORE_SESSIONS = 'sessions';
const STORE_META = 'meta';
const ACTIVE_ID_KEY = 'active_session_id';
const DELETED_IDS_KEY = 'deleted_session_ids';
const STORE_UPDATED_AT_KEY = 'store_updated_at';

let syncTimer: ReturnType<typeof setTimeout> | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

async function getMetaValue<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve(req.result?.value !== undefined ? (req.result.value as T) : fallback);
      req.onerror = () => resolve(fallback);
    });
  } catch {
    return fallback;
  }
}

async function setMetaValue(key: string, value: any): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      if (value === null || value === undefined) {
        store.delete(key);
      } else {
        store.put({ key, value });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore storage quota errors
  }
}

export function normalizeSessionLifecycle(s: StocktakeSession): StocktakeSession {
  const status = getStocktakeSessionStatus(s);
  return {
    ...s,
    status,
    lifecycleVersion: Number(s.lifecycleVersion) || 1,
    statusUpdatedAt:
      Number(s.statusUpdatedAt) || s.archivedAt || s.endedAt || s.createdAt,
    startedAt: s.startedAt || s.createdAt,
    endedAt:
      status === 'active'
        ? null
        : s.endedAt || s.archivedAt || s.updatedAt || s.createdAt,
    archivedAt:
      status === 'archived' ? s.archivedAt || s.endedAt || s.updatedAt || s.createdAt : null,
  };
}

export async function loadAllStocktakeSessions(): Promise<StocktakeSession[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SESSIONS, 'readonly');
      const store = tx.objectStore(STORE_SESSIONS);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result)
          ? (req.result as StocktakeSession[]).map(normalizeSessionLifecycle)
          : [];
        list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function getActiveStocktakeSessionId(): Promise<string | null> {
  const v = await getMetaValue<string | null>(ACTIVE_ID_KEY, null);
  return v ? String(v) : null;
}

export async function setActiveStocktakeSessionId(sessionId: string | null): Promise<void> {
  await setMetaValue(ACTIVE_ID_KEY, sessionId || null);
}

export async function getDeletedStocktakeIds(): Promise<Record<string, number>> {
  const v = await getMetaValue<Record<string, number>>(DELETED_IDS_KEY, {});
  return v && typeof v === 'object' ? v : {};
}

export async function loadLocalStocktakeStore(): Promise<StocktakeSyncStore> {
  const [rawSessions, rawActiveId, deletedIds, storedUpdatedAt] = await Promise.all([
    loadAllStocktakeSessions(),
    getActiveStocktakeSessionId(),
    getDeletedStocktakeIds(),
    getMetaValue<number>(STORE_UPDATED_AT_KEY, 0),
  ]);

  const sessions = rawSessions.filter((s) => !deletedIds[s.id]);
  const activeCandidate = rawActiveId ? sessions.find((s) => s.id === rawActiveId) || null : null;
  const activeSessionId =
    activeCandidate && isSessionActive(activeCandidate) ? activeCandidate.id : null;

  const maxSessionAt = sessions.reduce((m, s) => Math.max(m, Number(s.updatedAt) || 0), 0);
  const maxDelAt = Object.values(deletedIds).reduce((m, t) => Math.max(m, Number(t) || 0), 0);

  return {
    sessions,
    activeSessionId,
    deletedIds,
    updatedAt: Math.max(Number(storedUpdatedAt) || 0, maxSessionAt, maxDelAt),
  };
}

export async function saveLocalStocktakeStoreToIdb(store: StocktakeSyncStore): Promise<void> {
  const normalizedSessions = store.sessions
    .filter((s) => !store.deletedIds[s.id])
    .map(normalizeSessionLifecycle);

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_SESSIONS, STORE_META], 'readwrite');
      const sessStore = tx.objectStore(STORE_SESSIONS);
      sessStore.clear();
      for (const s of normalizedSessions) {
        sessStore.put(s);
      }
      const metaStore = tx.objectStore(STORE_META);
      if (store.activeSessionId) {
        metaStore.put({ key: ACTIVE_ID_KEY, value: store.activeSessionId });
      } else {
        metaStore.delete(ACTIVE_ID_KEY);
      }
      metaStore.put({ key: DELETED_IDS_KEY, value: store.deletedIds || {} });
      metaStore.put({ key: STORE_UPDATED_AT_KEY, value: store.updatedAt || Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage quota errors
  }
}

export async function saveStocktakeSession(session: StocktakeSession): Promise<void> {
  const normalized = normalizeSessionLifecycle(session);
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      tx.objectStore(STORE_SESSIONS).put(normalized);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage quota errors
  }
}

export async function deleteStocktakeSession(sessionId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      tx.objectStore(STORE_SESSIONS).delete(sessionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

const STATUS_RANK: Record<'active' | 'ended' | 'archived', number> = {
  active: 0,
  ended: 1,
  archived: 2,
};

function mergeTwoSessions(a: StocktakeSession, b: StocktakeSession): StocktakeSession {
  const na = normalizeSessionLifecycle(a);
  const nb = normalizeSessionLifecycle(b);
  const sa = getStocktakeSessionStatus(na);
  const sb = getStocktakeSessionStatus(nb);
  const va = Number(na.lifecycleVersion) || 1;
  const vb = Number(nb.lifecycleVersion) || 1;

  // Explicit lifecycle transitions bump lifecycleVersion so Reopen/Unarchive/End/Archive
  // propagate cleanly across browsers while stale copies cannot revert them.
  if (va !== vb) {
    const winner = va > vb ? na : nb;
    const loser = winner === na ? nb : na;
    const winnerStatus = getStocktakeSessionStatus(winner);
    if (winnerStatus === 'active' && (loser.updatedAt || 0) > (winner.updatedAt || 0)) {
      return normalizeSessionLifecycle({
        ...loser,
        status: 'active',
        endedAt: null,
        archivedAt: null,
        lifecycleVersion: winner.lifecycleVersion,
        statusUpdatedAt: winner.statusUpdatedAt,
      });
    }
    return winner;
  }

  // Fallback for equal lifecycleVersion: one-way ratchet archived > ended > active
  if (STATUS_RANK[sa] !== STATUS_RANK[sb]) {
    const higher = STATUS_RANK[sa] > STATUS_RANK[sb] ? na : nb;
    const lower = higher === na ? nb : na;
    const mergedRecords =
      Object.keys(higher.records).length >= Object.keys(lower.records).length
        ? higher.records
        : lower.records;
    return normalizeSessionLifecycle({
      ...higher,
      records: mergedRecords,
      updatedAt: Math.max(higher.updatedAt || 0, lower.updatedAt || 0),
    });
  }

  return (na.updatedAt || 0) >= (nb.updatedAt || 0) ? na : nb;
}

export function mergeStocktakeStores(
  local: StocktakeSyncStore,
  remote: StocktakeSyncStore
): StocktakeSyncStore {
  const mergedDeleted: Record<string, number> = { ...(local.deletedIds || {}) };
  for (const [id, ts] of Object.entries(remote.deletedIds || {})) {
    mergedDeleted[id] = Math.max(Number(mergedDeleted[id]) || 0, Number(ts) || 0);
  }

  const byId = new Map<string, StocktakeSession>();
  for (const s of local.sessions || []) {
    if (!s?.id || mergedDeleted[s.id]) continue;
    byId.set(s.id, normalizeSessionLifecycle(s));
  }
  for (const s of remote.sessions || []) {
    if (!s?.id || mergedDeleted[s.id]) continue;
    const existing = byId.get(s.id);
    byId.set(s.id, existing ? mergeTwoSessions(existing, s) : normalizeSessionLifecycle(s));
  }

  const mergedSessions = Array.from(byId.values()).sort(
    (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  );

  // Pick activeSessionId from the side with the newer store timestamp,
  // and ONLY if that session is still active (not ended, archived, or deleted).
  const preferredActiveId =
    (remote.updatedAt || 0) > (local.updatedAt || 0)
      ? remote.activeSessionId
      : local.activeSessionId;

  let finalActiveId: string | null = null;
  if (preferredActiveId && !mergedDeleted[preferredActiveId]) {
    const found = mergedSessions.find((s) => s.id === preferredActiveId);
    if (found && isSessionActive(found)) {
      finalActiveId = found.id;
    }
  }

  const maxSessionAt = mergedSessions.reduce((m, s) => Math.max(m, Number(s.updatedAt) || 0), 0);
  const maxDelAt = Object.values(mergedDeleted).reduce((m, t) => Math.max(m, Number(t) || 0), 0);

  return {
    sessions: mergedSessions,
    activeSessionId: finalActiveId,
    deletedIds: mergedDeleted,
    updatedAt: Math.max(
      Number(local.updatedAt) || 0,
      Number(remote.updatedAt) || 0,
      maxSessionAt,
      maxDelAt
    ),
  };
}

export async function pushStocktakeStoreToLocalServer(
  store: StocktakeSyncStore,
  options: { immediate?: boolean } = {}
): Promise<boolean> {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }

  await saveLocalStocktakeStoreToIdb(store);

  if (options.immediate) {
    const res = await saveLocalStocktakeStore(store);
    return res.ok;
  }

  syncTimer = setTimeout(() => {
    syncTimer = null;
    saveLocalStocktakeStore(store).catch(() => {});
  }, 700);
  return true;
}

export async function syncStocktakeStoreWithLocalServer(
  localOverride?: StocktakeSyncStore
): Promise<{ store: StocktakeSyncStore; serverOnline: boolean; changed: boolean }> {
  const local = localOverride || (await loadLocalStocktakeStore());
  const remoteRes = await fetchLocalStocktakeStore();
  if (!remoteRes.ok) {
    return { store: local, serverOnline: false, changed: false };
  }

  if (!remoteRes.store) {
    // Server is online with no stocktake store yet; push local if non-empty
    if (local.sessions.length > 0 || Object.keys(local.deletedIds).length > 0) {
      await saveLocalStocktakeStore(local);
    }
    return { store: local, serverOnline: true, changed: false };
  }

  const merged = mergeStocktakeStores(local, remoteRes.store);
  const localSignature = JSON.stringify({
    ids: local.sessions.map(
      (s) => `${s.id}:${getStocktakeSessionStatus(s)}:${s.lifecycleVersion || 1}:${s.updatedAt}`
    ),
    active: local.activeSessionId,
    del: local.deletedIds,
  });
  const mergedSignature = JSON.stringify({
    ids: merged.sessions.map(
      (s) => `${s.id}:${getStocktakeSessionStatus(s)}:${s.lifecycleVersion || 1}:${s.updatedAt}`
    ),
    active: merged.activeSessionId,
    del: merged.deletedIds,
  });
  const remoteSignature = JSON.stringify({
    ids: remoteRes.store.sessions.map((s) => {
      const ns = normalizeSessionLifecycle(s);
      return `${s.id}:${getStocktakeSessionStatus(ns)}:${ns.lifecycleVersion || 1}:${s.updatedAt}`;
    }),
    active: remoteRes.store.activeSessionId,
    del: remoteRes.store.deletedIds,
  });

  const changedLocally = localSignature !== mergedSignature;
  if (changedLocally) {
    await saveLocalStocktakeStoreToIdb(merged);
  }
  if (remoteSignature !== mergedSignature) {
    await saveLocalStocktakeStore(merged);
  }

  return { store: merged, serverOnline: true, changed: changedLocally };
}

export async function checkLocalStocktakeStoreMeta(): Promise<{
  ok: boolean;
  exists: boolean;
  updatedAt: number;
}> {
  const res = await fetchLocalStocktakeStore({ metaOnly: true });
  return { ok: res.ok, exists: res.exists, updatedAt: res.updatedAt };
}

export async function tryRestoreStocktakeFromLocalServer(): Promise<StocktakeSession | null> {
  try {
    const storeRes = await fetchLocalStocktakeStore();
    if (storeRes.ok && storeRes.store?.sessions?.length) {
      const active = storeRes.store.activeSessionId
        ? storeRes.store.sessions.find((s) => s.id === storeRes.store?.activeSessionId)
        : null;
      if (active && isSessionActive(active)) return normalizeSessionLifecycle(active);
    }
    const res = await fetchLocalAnalyticsState();
    if (res.ok && res.state && res.state.stocktakeActiveSession?.id) {
      const legacy = normalizeSessionLifecycle(res.state.stocktakeActiveSession as StocktakeSession);
      return isSessionActive(legacy) ? legacy : null;
    }
  } catch {
    // ignore
  }
  return null;
}

export function exportStocktakeSessionJson(session: StocktakeSession): void {
  const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `PharPlus_Stocktake_${session.branchName.replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_')}_${new Date(
    session.updatedAt
  )
    .toISOString()
    .slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
