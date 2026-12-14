import { StocktakeSession } from '../types';
import { fetchLocalAnalyticsState, patchLocalAnalyticsState } from './localServerBridge';

const DB_NAME = 'pharplus_stocktake_db';
const DB_VERSION = 1;
const STORE_SESSIONS = 'sessions';
const STORE_META = 'meta';
const ACTIVE_ID_KEY = 'active_session_id';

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

export async function loadAllStocktakeSessions(): Promise<StocktakeSession[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_SESSIONS, 'readonly');
      const store = tx.objectStore(STORE_SESSIONS);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as StocktakeSession[]) : [];
        list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveStocktakeSession(session: StocktakeSession): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_SESSIONS, 'readwrite');
      const store = tx.objectStore(STORE_SESSIONS);
      store.put(session);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage quota errors
  }

  // Debounced background mirror to local unified server (/api/analytics/state)
  if (!session.archivedAt) {
    scheduleLocalServerBackup(session);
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

export async function getActiveStocktakeSessionId(): Promise<string | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(ACTIVE_ID_KEY);
      req.onsuccess = () => resolve(req.result?.value ? String(req.result.value) : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setActiveStocktakeSessionId(sessionId: string | null): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      if (sessionId) {
        store.put({ key: ACTIVE_ID_KEY, value: sessionId });
      } else {
        store.delete(ACTIVE_ID_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

function scheduleLocalServerBackup(session: StocktakeSession): void {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    patchLocalAnalyticsState({
      stocktakeActiveSession: session,
      stocktakeUpdatedAt: session.updatedAt,
    }).catch(() => {});
  }, 1500);
}

export async function tryRestoreStocktakeFromLocalServer(): Promise<StocktakeSession | null> {
  try {
    const res = await fetchLocalAnalyticsState();
    if (res.ok && res.state && res.state.stocktakeActiveSession?.id) {
      return res.state.stocktakeActiveSession as StocktakeSession;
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
