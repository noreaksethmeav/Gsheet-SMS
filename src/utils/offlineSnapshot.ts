import type { SchoolDatabase } from '../types/school';

const DB_NAME = 'satkhs_portal_cache_v1';
const STORE_NAME = 'snapshots';
const SNAPSHOT_KEY = 'latest_school_db';

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open cache database'));
  });
}

/**
 * Cache the latest REAL Google Sheets database snapshot in IndexedDB for fast reload
 * and offline viewing. Never substitutes local mock or bundled CSV data.
 */
export async function saveOfflineSnapshot(db: SchoolDatabase): Promise<void> {
  try {
    const idb = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(
        {
          ...db,
          cachedAt: new Date().toISOString(),
        },
        SNAPSHOT_KEY
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save cache snapshot'));
    });
    idb.close();
  } catch {
    // Gracefully ignore storage errors in restricted/incognito browsers
  }
}

/** Load the latest cached Google Sheets database snapshot from IndexedDB */
export async function loadOfflineSnapshot(): Promise<SchoolDatabase | null> {
  try {
    const idb = await openCacheDb();
    const result = await new Promise<SchoolDatabase | null>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);
      req.onsuccess = () => resolve((req.result as SchoolDatabase | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Failed to load cache snapshot'));
    });
    idb.close();
    if (!result || !Array.isArray(result.classes) || !Array.isArray(result.teachers)) {
      return null;
    }
    return result;
  } catch {
    return null;
  }
}

/** Clear any locally cached snapshot */
export async function clearOfflineSnapshot(): Promise<void> {
  try {
    const idb = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear cache snapshot'));
    });
    idb.close();
  } catch {
    // Ignore storage error
  }
}
