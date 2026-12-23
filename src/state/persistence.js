/**
 * Tagmint Persistent App Memory & Performance Cache Engine
 *
 * Three-tier architecture for silky 60fps UI & durable cross-session memory:
 * 1. Hot LRU Memory Cache (fast raster/SVG/image lookups)
 * 2. IndexedDB (`tagmint-memory-v1`) for large datasets, saved template library,
 *    recent .tmint records, print job logs, and workspace snapshots (hundreds of MB!)
 * 3. Electron Atomic Disk Store (`userData/tagmint-memory.json`) on macOS & Windows
 *    with .tmp rename + .bak recovery.
 */

const DB_NAME = 'tagmint-memory-v1';
const DB_VERSION = 1;
const LEGACY_STORAGE_KEYS = ['labelforge-pro-state-v1'];
const FAST_BOOT_KEY = 'tagmint-fastboot-v1';

class LRUCache {
  constructor(limit = 160) {
    this.limit = limit;
    this.map = new Map();
  }
  get(key) {
    if (!this.map.has(key)) return undefined;
    const val = this.map.get(key);
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }
  set(key, value) {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.limit) {
      const oldest = this.map.keys().next().value;
      this.map.delete(oldest);
    }
  }
  clear() {
    this.map.clear();
  }
  get size() {
    return this.map.size;
  }
}

export const hotCache = {
  images: new LRUCache(80),
  barcodes: new LRUCache(240),
  thumbs: new LRUCache(60),
  clearAll() {
    this.images.clear();
    this.barcodes.clear();
    this.thumbs.clear();
  },
  stats() {
    return {
      images: this.images.size,
      barcodes: this.barcodes.size,
      thumbs: this.thumbs.size,
      total: this.images.size + this.barcodes.size + this.thumbs.size
    };
  }
};

class TagmintMemoryDB {
  constructor() {
    this.db = null;
    this.readyPromise = null;
    this.supported = typeof indexedDB !== 'undefined';
  }

  open() {
    if (!this.supported) return Promise.resolve(null);
    if (this.readyPromise) return this.readyPromise;
    this.readyPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
          if (!db.objectStoreNames.contains('library')) db.createObjectStore('library', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('printLogs')) db.createObjectStore('printLogs', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('recentFiles')) db.createObjectStore('recentFiles', { keyPath: 'key' });
        };
        req.onsuccess = () => {
          this.db = req.result;
          resolve(this.db);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.readyPromise;
  }

  async _tx(storeName, mode, op) {
    const db = await this.open();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        const req = op(store);
        if (!req) {
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(null);
          return;
        }
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  getKV(key) {
    return this._tx('kv', 'readonly', (s) => s.get(key));
  }

  setKV(key, value) {
    return this._tx('kv', 'readwrite', (s) => s.put(value, key));
  }

  getAllLibrary() {
    return this._tx('library', 'readonly', (s) => s.getAll()).then((res) => Array.isArray(res) ? res : []);
  }

  putLibraryItem(item) {
    return this._tx('library', 'readwrite', (s) => s.put(item));
  }

  deleteLibraryItem(id) {
    return this._tx('library', 'readwrite', (s) => s.delete(id));
  }

  getRecentFiles() {
    return this._tx('recentFiles', 'readonly', (s) => s.getAll()).then((res) => {
      if (!Array.isArray(res)) return [];
      return res.sort((a, b) => (b.openedAt || '').localeCompare(a.openedAt || '')).slice(0, 15);
    });
  }

  putRecentFile(entry) {
    return this._tx('recentFiles', 'readwrite', (s) => s.put(entry));
  }

  getPrintLogs() {
    return this._tx('printLogs', 'readonly', (s) => s.getAll()).then((res) => {
      if (!Array.isArray(res)) return [];
      return res.sort((a, b) => (b.printedAt || '').localeCompare(a.printedAt || '')).slice(0, 40);
    });
  }

  putPrintLog(entry) {
    return this._tx('printLogs', 'readwrite', (s) => s.put(entry));
  }

  clearPrintLogs() {
    return this._tx('printLogs', 'readwrite', (s) => s.clear());
  }

  async estimateUsage() {
    let quota = 0;
    let usage = 0;
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        quota = est.quota || 0;
        usage = est.usage || 0;
      }
    } catch {
      // Ignore unsupported storage estimate
    }
    const [lib, recent, logs] = await Promise.all([
      this.getAllLibrary(),
      this.getRecentFiles(),
      this.getPrintLogs()
    ]);
    return {
      usageBytes: usage,
      quotaBytes: quota,
      libraryCount: lib.length,
      recentCount: recent.length,
      printLogCount: logs.length,
      cache: hotCache.stats()
    };
  }
}

export const memoryDB = new TagmintMemoryDB();

/**
 * Synchronous frame-1 fast-boot read (falls back smoothly across Tagmint -> legacy LabelForge key).
 */
export function loadFastBootSnapshot() {
  try {
    const raw = localStorage.getItem(FAST_BOOT_KEY);
    if (raw) return JSON.parse(raw);
    for (const legacy of LEGACY_STORAGE_KEYS) {
      const lraw = localStorage.getItem(legacy);
      if (lraw) return JSON.parse(lraw);
    }
  } catch {
    // Ignore storage read issues
  }
  return null;
}

/**
 * Persist compact fast-boot snapshot without choking on multi-MB datasets or embedded photos.
 */
export function saveFastBootSnapshot(payload) {
  try {
    // Strip massive datasets (>100 rows) from synchronous localStorage; IndexedDB keeps the full set!
    const compact = {
      ...payload,
      dataset: payload.dataset?.rows?.length > 100
        ? { ...payload.dataset, rows: payload.dataset.rows.slice(0, 100), _truncated: true }
        : payload.dataset
    };
    localStorage.setItem(FAST_BOOT_KEY, JSON.stringify(compact));
  } catch {
    // Fallback cleanly — full copy lives in IndexedDB / Electron disk store
  }
}

/**
 * Mirror full state asynchronously to IndexedDB AND Electron native atomic disk file.
 */
export async function persistFullMemory(payload, desktopBridge = null) {
  saveFastBootSnapshot(payload);
  await memoryDB.setKV('workspace', {
    ...payload,
    savedAt: new Date().toISOString()
  });
  if (desktopBridge?.saveMemory) {
    try {
      await desktopBridge.saveMemory(payload);
    } catch {
      // Ignore native disk write error gracefully
    }
  }
}

/**
 * Hydrate full state from Electron atomic disk store or IndexedDB after frame-1 boot.
 */
export async function hydrateFullMemory(desktopBridge = null) {
  if (desktopBridge?.loadMemory) {
    try {
      const disk = await desktopBridge.loadMemory();
      if (disk?.docs?.length) return { source: 'disk', data: disk };
    } catch {
      // Fallback to IndexedDB
    }
  }
  const idb = await memoryDB.getKV('workspace');
  if (idb?.docs?.length) return { source: 'indexeddb', data: idb };
  return null;
}
