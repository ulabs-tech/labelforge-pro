/**
 * Reactive central state store for Tagmint v1.1 — Barcode Label Print.
 * Starts cleanly on the Printer Setup -> Barcode Tag Setup wizard with ZERO dummy presets.
 * Persists real discovered/selected printers, tag configs, .tmint library, and print logs
 * across Hot LRU Cache + IndexedDB + Electron atomic disk store.
 */

import { createBlankDoc, makeId } from '../data/presets.js';
import { BUILTIN_PRINTER_PROFILES } from '../engine/printerProfiles.js';
import {
  memoryDB,
  hotCache,
  loadFastBootSnapshot,
  persistFullMemory,
  hydrateFullMemory
} from './persistence.js';

const MAX_HISTORY = 80;

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function getDesktopBridge() {
  if (typeof window === 'undefined') return null;
  return window.tagmintDesktop || window.labelForgeDesktop || null;
}

class TagmintStore {
  constructor() {
    const saved = loadFastBootSnapshot();
    const isFreshV2 = Boolean(saved && saved.schemaVersion === 2 && saved.setupComplete);

    this.setupComplete = isFreshV2;
    this.docs = isFreshV2 && saved.docs?.length ? saved.docs : [createBlankDoc()];
    this.activeDocId = isFreshV2 && saved.activeDocId ? saved.activeDocId : this.docs[0].id;
    this.selectedIds = [];
    this.clipboard = [];
    this.zoom = 2.8;
    this.autoFitPending = true;
    this.panX = 0;
    this.panY = 0;
    this.viewRotation = 0;

    // Studio display toggles
    this.showAuxiliary = saved?.showAuxiliary ?? true;
    this.showGrid = saved?.showGrid ?? false;
    this.showDotGrid = saved?.showDotGrid ?? false;
    this.showRulers = saved?.showRulers ?? true;
    this.previewMono = false;
    this.activeTool = 'select';

    // Real printers ONLY (no dummy pre-selected printer!)
    this.customPrinters = isFreshV2 ? (saved.customPrinters || []) : [];
    this.systemPrinters = [];
    this.lanPrinters = [];
    this.activePrinterId = isFreshV2 ? (saved.activePrinterId || null) : null;
    this.livePrinterStatus = null;

    this.printSettings = {
      copies: 1,
      printMode: 'pdf',
      dpi: 203,
      darkness: 16,
      speed: 3,
      mediaType: 'direct',
      postPrint: 'tear',
      ditherMode: 'threshold',
      threshold: 172,
      strokeBoost: 0,
      zplEncoding: 'acs',
      rotate180: false,
      callSystemPrint: false,
      skipSlots: 0,
      batchMode: 'single',
      batchFrom: 1,
      batchTo: 1,
      xOffset: 0,
      yOffset: 0,
      ...(isFreshV2 ? (saved.printSettings || {}) : {})
    };

    // Batch Data (Excel / CSV)
    this.dataset = isFreshV2 && saved.dataset ? saved.dataset : { fileName: '', columns: [], rows: [] };
    this.previewRowIndex = this.dataset.rows.length > 0 ? 0 : -1;

    // Persistent App Memory metadata
    this.memorySource = isFreshV2 ? 'fastboot' : 'fresh';
    this.lastSavedAt = null;
    this.library = [];
    this.recentFiles = [];
    this.printLogs = [];

    this.history = new Map();
    this.listeners = new Set();
    this.desktop = getDesktopBridge();
    this.isElectron = Boolean(this.desktop);
    this._saveTimer = null;
    this._hydrated = false;

    this.initPersistentMemory();
  }

  async initPersistentMemory() {
    if (typeof indexedDB === 'undefined' && !this.desktop) return;
    try {
      const [hydrated, lib, recent, logs] = await Promise.all([
        hydrateFullMemory(this.desktop),
        memoryDB.getAllLibrary(),
        memoryDB.getRecentFiles(),
        memoryDB.getPrintLogs()
      ]);
      this.library = lib;
      this.recentFiles = recent;
      this.printLogs = logs;

      // Only hydrate schemaVersion === 2 snapshots so v1.0 dummy state never resurrects!
      if (hydrated?.data?.schemaVersion === 2 && hydrated.data.setupComplete && !this._hydrated) {
        const incoming = hydrated.data;
        if (!this.setupComplete || hydrated.source === 'disk' || (incoming.dataset?.rows?.length || 0) > (this.dataset?.rows?.length || 0)) {
          this.setupComplete = true;
          if (incoming.docs?.length) {
            this.docs = incoming.docs;
            this.activeDocId = incoming.activeDocId || incoming.docs[0].id;
          }
          if (incoming.customPrinters) this.customPrinters = incoming.customPrinters;
          if (incoming.activePrinterId) this.activePrinterId = incoming.activePrinterId;
          if (incoming.printSettings) this.printSettings = { ...this.printSettings, ...incoming.printSettings };
          if (incoming.dataset) {
            this.dataset = incoming.dataset;
            this.previewRowIndex = this.dataset.rows.length > 0 ? 0 : -1;
          }
          this.autoFitPending = true;
        }
        this.memorySource = hydrated.source;
        this.lastSavedAt = incoming.savedAt || null;
      }
      this._hydrated = true;
      this.emit('memory', { skipSave: true });
    } catch {
      this._hydrated = true;
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(topic = 'all', { skipSave = false } = {}) {
    for (const fn of this.listeners) fn(topic);
    if (!skipSave && topic !== 'zoom' && topic !== 'status' && this.setupComplete) {
      this.scheduleSave();
    }
  }

  serializeWorkspace() {
    return {
      app: 'Tagmint',
      schemaVersion: 2,
      setupComplete: this.setupComplete,
      docs: this.docs,
      activeDocId: this.activeDocId,
      customPrinters: this.customPrinters,
      activePrinterId: this.activePrinterId,
      printSettings: this.printSettings,
      dataset: this.dataset,
      showAuxiliary: this.showAuxiliary,
      showGrid: this.showGrid,
      showDotGrid: this.showDotGrid,
      showRulers: this.showRulers
    };
  }

  scheduleSave() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      const payload = this.serializeWorkspace();
      const flush = () => {
        persistFullMemory(payload, this.desktop).then(() => {
          this.lastSavedAt = new Date().toISOString();
          this.memorySource = this.isElectron ? 'disk+indexeddb' : 'indexeddb';
        });
      };
      if (typeof requestIdleCallback === 'function') requestIdleCallback(flush, { timeout: 600 });
      else flush();
    }, 320);
  }

  async flushSaveNow() {
    clearTimeout(this._saveTimer);
    const payload = this.serializeWorkspace();
    await persistFullMemory(payload, this.desktop);
    this.lastSavedAt = new Date().toISOString();
  }

  /* ── Real Printers, LAN Discovery & Live Status Analysis ── */

  getConfiguredPrinters() {
    const merged = [];
    const seen = new Set();
    for (const list of [this.systemPrinters, this.lanPrinters, this.customPrinters]) {
      for (const p of list) {
        const key = p.host ? `tcp:${p.host}:${p.port || 9100}` : `os:${p.osName || p.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(p);
      }
    }
    return merged;
  }

  getAllPrinters() {
    const real = this.getConfiguredPrinters();
    if (real.length) return real;
    return [this.getActivePrinter()];
  }

  getDriverReferenceProfiles() {
    return BUILTIN_PRINTER_PROFILES;
  }

  getActivePrinter() {
    const all = this.getConfiguredPrinters();
    const found = all.find((p) => p.id === this.activePrinterId);
    if (found) return found;
    return {
      id: 'offline-export',
      name: 'No Printer Selected (Offline / PDF)',
      brand: 'Offline',
      language: this.printSettings.printMode || 'pdf',
      dpi: Number(this.printSettings.dpi || 203),
      maxWidthMm: 210,
      mediaType: this.printSettings.mediaType || 'direct',
      connection: 'Offline Mode',
      isOfflinePlaceholder: true
    };
  }

  async checkLivePrinterStatus(target = null) {
    const printer = target || this.getActivePrinter();
    if (!printer || printer.isOfflinePlaceholder) {
      const res = {
        reachable: false,
        state: 'warning',
        stateLabel: 'Offline Export Mode',
        canPrint: false,
        isOffline: true,
        details: 'No physical printer is selected. Connect a USB/LAN printer or export PDF / raw commands.',
        checks: { network: false },
        checkedAt: new Date().toISOString()
      };
      this.livePrinterStatus = res;
      this.emit('status', { skipSave: true });
      return res;
    }

    if (!this.desktop?.getPrinterStatus) {
      const res = {
        reachable: false,
        state: 'warning',
        stateLabel: 'Desktop App Required',
        canPrint: false,
        isBrowserPreview: true,
        details: 'Real-time USB/LAN status requires the macOS or Windows Tagmint desktop app.',
        checks: { network: false },
        checkedAt: new Date().toISOString()
      };
      this.livePrinterStatus = res;
      this.emit('status', { skipSave: true });
      return res;
    }

    try {
      const raw = await this.desktop.getPrinterStatus({
        host: printer.host || null,
        port: printer.port || 9100,
        language: printer.language || this.printSettings.printMode || 'zpl',
        printerName: printer.osName || printer.name
      });
      const res = { ...raw, printerId: printer.id, checkedAt: new Date().toISOString() };
      this.livePrinterStatus = res;
      this.emit('status', { skipSave: true });
      return res;
    } catch (err) {
      const res = {
        reachable: false,
        state: 'offline',
        stateLabel: 'Status Check Failed',
        canPrint: false,
        details: err.message,
        checks: { network: false },
        checkedAt: new Date().toISOString()
      };
      this.livePrinterStatus = res;
      this.emit('status', { skipSave: true });
      return res;
    }
  }

  completeSetup({ printer = null, tagConfig = {} }) {
    if (printer && !printer.isOfflinePlaceholder) {
      if (!this.getConfiguredPrinters().some((p) => p.id === printer.id)) {
        this.customPrinters.unshift({ ...clone(printer), isCustom: true });
      }
      this.activePrinterId = printer.id;
      this.printSettings.dpi = Number(tagConfig.dpi || printer.dpi || 203);
      this.printSettings.printMode = tagConfig.printMode || printer.language || 'zpl';
      this.printSettings.mediaType = tagConfig.mediaType || printer.mediaType || 'transfer';
      this.printSettings.darkness = Number(tagConfig.darkness ?? printer.darkness ?? 16);
      this.printSettings.speed = Number(tagConfig.speed ?? printer.speed ?? 4);
    } else {
      this.activePrinterId = null;
      this.printSettings.dpi = Number(tagConfig.dpi || 203);
      this.printSettings.printMode = tagConfig.printMode || 'pdf';
      this.printSettings.mediaType = tagConfig.mediaType || 'direct';
    }

    const doc = createBlankDoc({
      name: tagConfig.name || `Tag ${tagConfig.width || 50}x${tagConfig.height || 25}`,
      width: tagConfig.width || 50,
      height: tagConfig.height || 25,
      columns: tagConfig.columns || 1,
      colSpacing: tagConfig.colSpacing ?? 2,
      rows: tagConfig.rows || 1,
      rowSpacing: tagConfig.rowSpacing ?? 2,
      sheetMode: tagConfig.sheetMode || 'roll',
      sensorType: tagConfig.sensorType || 'gap',
      gapHeight: tagConfig.gapHeight ?? 2.5,
      cornerRadius: tagConfig.cornerRadius ?? 1.5,
      dpi: Number(tagConfig.dpi || this.printSettings.dpi || 203),
      safeMargin: 1.5,
      unit: tagConfig.unit || 'mm'
    });

    // Replace empty initial doc on first setup; add a new tab on subsequent setups
    if (!this.setupComplete && this.docs.length === 1 && (this.docs[0].elements || []).length === 0) {
      this.docs = [doc];
    } else {
      this.docs.push(doc);
    }
    this.activeDocId = doc.id;
    this.selectedIds = [];
    this.setupComplete = true;
    this.autoFitPending = true;
    this.emit('setup-complete');
    this.flushSaveNow();
  }

  /* ── Persistent Library, Recent .tmint & Print Job Logs ── */

  async saveActiveToLibrary(customName = null) {
    const doc = clone(this.getActiveDoc());
    const id = `lib-${doc.id}`;
    const entry = {
      id,
      name: (customName || doc.name || 'Saved Label').trim(),
      width: doc.width,
      height: doc.height,
      columns: doc.columns || 1,
      dpi: doc.dpi || 203,
      updatedAt: new Date().toISOString(),
      doc
    };
    await memoryDB.putLibraryItem(entry);
    this.library = await memoryDB.getAllLibrary();
    this.emit('memory', { skipSave: true });
    return entry;
  }

  async deleteFromLibrary(id) {
    await memoryDB.deleteLibraryItem(id);
    this.library = await memoryDB.getAllLibrary();
    this.emit('memory', { skipSave: true });
  }

  async recordRecentFile({ name, dimensions, columns, rowCount = 0, format = 'tmint', filePath = null }) {
    const key = filePath || `${name}-${dimensions}`;
    const entry = {
      key, name, dimensions, columns, rowCount, format, filePath,
      openedAt: new Date().toISOString()
    };
    await memoryDB.putRecentFile(entry);
    this.recentFiles = await memoryDB.getRecentFiles();
    this.emit('memory', { skipSave: true });
  }

  async recordPrintJob({ templateName, printerName, mode, dpi, labels, bytes = 0 }) {
    const entry = {
      id: makeId('job'),
      templateName, printerName, mode, dpi, labels, bytes,
      printedAt: new Date().toISOString()
    };
    await memoryDB.putPrintLog(entry);
    this.printLogs = await memoryDB.getPrintLogs();
    this.emit('memory', { skipSave: true });
  }

  clearCaches() {
    hotCache.clearAll();
  }

  applyTmintImport(pkg) {
    if (!pkg?.ok || !pkg.templates?.length) return 0;

    if (pkg.printerProfile?.name && !pkg.printerProfile.isOfflinePlaceholder && !this.getConfiguredPrinters().some((p) => p.name === pkg.printerProfile.name)) {
      const p = { ...clone(pkg.printerProfile), id: makeId('printer'), isCustom: true, isSimulated: false };
      this.customPrinters.unshift(p);
      this.activePrinterId = p.id;
    }

    if (pkg.printSettings) {
      this.printSettings = { ...this.printSettings, ...clone(pkg.printSettings) };
    }

    if (pkg.dataset?.rows?.length) {
      this.dataset = clone(pkg.dataset);
      this.previewRowIndex = 0;
      this.printSettings.batchFrom = 1;
      this.printSettings.batchTo = this.dataset.rows.length;
    }

    let openedId = null;
    for (const rawTpl of pkg.templates) {
      const tpl = clone(rawTpl);
      if (!tpl.id || this.docs.some((d) => d.id === tpl.id)) {
        tpl.id = makeId('doc');
      }
      this.docs.push(tpl);
      openedId = tpl.id;
    }
    this.activeDocId = openedId || this.activeDocId;
    this.selectedIds = [];
    this.setupComplete = true;
    this.autoFitPending = true;
    this.emit('setup-complete');
    this.recordRecentFile({
      name: pkg.name,
      dimensions: pkg.meta?.dimensions || `${pkg.templates[0].width}x${pkg.templates[0].height}mm`,
      columns: pkg.meta?.columns || pkg.templates[0].columns || 1,
      rowCount: pkg.dataset?.rows?.length || 0,
      format: pkg.formatKind || 'tmint'
    });
    return pkg.templates.length;
  }

  getActiveDoc() {
    return this.docs.find((d) => d.id === this.activeDocId) || this.docs[0];
  }

  getSelectedElements() {
    const doc = this.getActiveDoc();
    return (doc.elements || []).filter((e) => this.selectedIds.includes(e.id));
  }

  getActivePreviewRow() {
    if (this.previewRowIndex >= 0 && this.dataset.rows[this.previewRowIndex]) {
      return this.dataset.rows[this.previewRowIndex];
    }
    return null;
  }

  _getHist(docId) {
    if (!this.history.has(docId)) {
      this.history.set(docId, { undo: [], redo: [] });
    }
    return this.history.get(docId);
  }

  pushHistory() {
    const doc = this.getActiveDoc();
    const h = this._getHist(doc.id);
    h.undo.push(clone(doc));
    if (h.undo.length > MAX_HISTORY) h.undo.shift();
    h.redo = [];
  }

  canUndo() {
    return this._getHist(this.getActiveDoc().id).undo.length > 0;
  }

  canRedo() {
    return this._getHist(this.getActiveDoc().id).redo.length > 0;
  }

  undo() {
    const doc = this.getActiveDoc();
    const h = this._getHist(doc.id);
    if (!h.undo.length) return false;
    h.redo.push(clone(doc));
    const prev = h.undo.pop();
    const idx = this.docs.findIndex((d) => d.id === doc.id);
    this.docs[idx] = prev;
    this.selectedIds = this.selectedIds.filter((id) => prev.elements.some((e) => e.id === id));
    this.emit('doc');
    return true;
  }

  redo() {
    const doc = this.getActiveDoc();
    const h = this._getHist(doc.id);
    if (!h.redo.length) return false;
    h.undo.push(clone(doc));
    const next = h.redo.pop();
    const idx = this.docs.findIndex((d) => d.id === doc.id);
    this.docs[idx] = next;
    this.selectedIds = this.selectedIds.filter((id) => next.elements.some((e) => e.id === id));
    this.emit('doc');
    return true;
  }

  setActiveDoc(docId) {
    if (this.activeDocId === docId) return;
    if (!this.docs.some((d) => d.id === docId)) return;
    this.activeDocId = docId;
    this.selectedIds = [];
    this.autoFitPending = true;
    this.emit('doc');
  }

  addDoc(docData) {
    const doc = clone(docData);
    if (!doc.id || this.docs.some((d) => d.id === doc.id)) doc.id = makeId('doc');
    this.docs.push(doc);
    this.activeDocId = doc.id;
    this.selectedIds = [];
    this.autoFitPending = true;
    this.emit('doc');
    return doc;
  }

  closeDoc(docId) {
    if (this.docs.length <= 1) return false;
    const idx = this.docs.findIndex((d) => d.id === docId);
    if (idx < 0) return false;
    this.docs.splice(idx, 1);
    this.history.delete(docId);
    if (this.activeDocId === docId) {
      this.activeDocId = this.docs[Math.max(0, idx - 1)].id;
      this.selectedIds = [];
      this.autoFitPending = true;
    }
    this.emit('doc');
    return true;
  }

  updateDoc(patch, { recordHistory = true, topic = 'doc' } = {}) {
    if (recordHistory) this.pushHistory();
    const doc = this.getActiveDoc();
    Object.assign(doc, patch);
    this.emit(topic);
  }

  setSelection(ids) {
    this.selectedIds = [...new Set(ids)];
    this.emit('selection');
  }

  addElement(el) {
    this.pushHistory();
    const doc = this.getActiveDoc();
    const item = { id: makeId(el.type || 'el'), locked: false, hidden: false, rotation: 0, ...el };
    doc.elements.push(item);
    this.selectedIds = [item.id];
    this.activeTool = 'select';
    this.emit('doc');
    return item;
  }

  updateElements(ids, updater, { recordHistory = true, topic = 'doc' } = {}) {
    if (recordHistory) this.pushHistory();
    const doc = this.getActiveDoc();
    for (const el of doc.elements) {
      if (ids.includes(el.id)) {
        if (typeof updater === 'function') updater(el);
        else Object.assign(el, updater);
      }
    }
    this.emit(topic);
  }

  deleteSelected() {
    if (!this.selectedIds.length) return 0;
    const doc = this.getActiveDoc();
    const removable = doc.elements.filter((e) => this.selectedIds.includes(e.id) && !e.locked);
    if (!removable.length) return 0;
    this.pushHistory();
    const remIds = new Set(removable.map((e) => e.id));
    doc.elements = doc.elements.filter((e) => !remIds.has(e.id));
    this.selectedIds = this.selectedIds.filter((id) => !remIds.has(id));
    this.emit('doc');
    return removable.length;
  }

  copySelected() {
    const sel = this.getSelectedElements();
    if (!sel.length) return 0;
    this.clipboard = clone(sel);
    return sel.length;
  }

  pasteClipboard(offsetMm = 2) {
    if (!this.clipboard.length) return 0;
    this.pushHistory();
    const doc = this.getActiveDoc();
    const pasted = this.clipboard.map((item) => ({
      ...clone(item),
      id: makeId(item.type || 'el'),
      x: Number((item.x + offsetMm).toFixed(2)),
      y: Number((item.y + offsetMm).toFixed(2)),
      locked: false
    }));
    doc.elements.push(...pasted);
    this.selectedIds = pasted.map((e) => e.id);
    this.emit('doc');
    return pasted.length;
  }

  duplicateSelected() {
    if (!this.copySelected()) return 0;
    return this.pasteClipboard(2.5);
  }

  alignSelected(mode) {
    const sel = this.getSelectedElements().filter((e) => !e.locked);
    if (!sel.length) return;
    this.pushHistory();
    const doc = this.getActiveDoc();
    const ref = sel.length > 1
      ? {
          minX: Math.min(...sel.map((e) => e.x)),
          maxX: Math.max(...sel.map((e) => e.x + e.w)),
          minY: Math.min(...sel.map((e) => e.y)),
          maxY: Math.max(...sel.map((e) => e.y + e.h))
        }
      : { minX: 0, maxX: doc.width, minY: 0, maxY: doc.height };

    for (const el of sel) {
      if (mode === 'left') el.x = ref.minX;
      else if (mode === 'hcenter') el.x = ref.minX + (ref.maxX - ref.minX - el.w) / 2;
      else if (mode === 'right') el.x = ref.maxX - el.w;
      else if (mode === 'top') el.y = ref.minY;
      else if (mode === 'vcenter') el.y = ref.minY + (ref.maxY - ref.minY - el.h) / 2;
      else if (mode === 'bottom') el.y = ref.maxY - el.h;
      el.x = Number(el.x.toFixed(2));
      el.y = Number(el.y.toFixed(2));
    }
    this.emit('doc');
  }

  distributeSelected(axis) {
    const sel = this.getSelectedElements().filter((e) => !e.locked);
    if (sel.length < 3) return;
    this.pushHistory();
    if (axis === 'h') {
      const sorted = [...sel].sort((a, b) => a.x - b.x);
      const minX = sorted[0].x;
      const maxRight = sorted[sorted.length - 1].x + sorted[sorted.length - 1].w;
      const totalW = sorted.reduce((acc, e) => acc + e.w, 0);
      const gap = (maxRight - minX - totalW) / (sorted.length - 1);
      let cursor = minX;
      for (const el of sorted) {
        el.x = Number(cursor.toFixed(2));
        cursor += el.w + gap;
      }
    } else {
      const sorted = [...sel].sort((a, b) => a.y - b.y);
      const minY = sorted[0].y;
      const maxBottom = sorted[sorted.length - 1].y + sorted[sorted.length - 1].h;
      const totalH = sorted.reduce((acc, e) => acc + e.h, 0);
      const gap = (maxBottom - minY - totalH) / (sorted.length - 1);
      let cursor = minY;
      for (const el of sorted) {
        el.y = Number(cursor.toFixed(2));
        cursor += el.h + gap;
      }
    }
    this.emit('doc');
  }

  reorderLayer(id, action) {
    const doc = this.getActiveDoc();
    const idx = doc.elements.findIndex((e) => e.id === id);
    if (idx < 0) return;
    this.pushHistory();
    const [item] = doc.elements.splice(idx, 1);
    if (action === 'front') doc.elements.push(item);
    else if (action === 'back') doc.elements.unshift(item);
    else if (action === 'forward') doc.elements.splice(Math.min(doc.elements.length, idx + 1), 0, item);
    else if (action === 'backward') doc.elements.splice(Math.max(0, idx - 1), 0, item);
    this.emit('doc');
  }

  setPrintSettings(patch) {
    Object.assign(this.printSettings, patch);
    this.emit('print');
  }

  setActivePrinter(id) {
    this.activePrinterId = id;
    const p = this.getActivePrinter();
    if (p && !p.isOfflinePlaceholder) {
      this.printSettings.dpi = p.dpi;
      this.printSettings.printMode = p.language;
      this.printSettings.darkness = p.darkness ?? 15;
      this.printSettings.speed = p.speed ?? 4;
      this.printSettings.mediaType = p.mediaType === 'sheet' ? 'direct' : (p.mediaType || 'transfer');
      this.checkLivePrinterStatus(p);
    } else {
      this.livePrinterStatus = null;
    }
    this.emit('printer');
  }

  addCustomPrinter(profile) {
    const p = { id: makeId('printer'), isCustom: true, isSimulated: false, status: 'ready', ...profile };
    this.customPrinters.unshift(p);
    this.setActivePrinter(p.id);
    return p;
  }

  removeCustomPrinter(id) {
    this.customPrinters = this.customPrinters.filter((p) => p.id !== id);
    if (this.activePrinterId === id) {
      this.activePrinterId = this.getConfiguredPrinters()[0]?.id || null;
    }
    this.emit('printer');
  }

  setDataset(dataset) {
    this.dataset = dataset;
    this.previewRowIndex = dataset.rows.length > 0 ? 0 : -1;
    this.printSettings.batchFrom = 1;
    this.printSettings.batchTo = Math.max(1, dataset.rows.length);
    this.emit('data');
  }
}

export const store = new TagmintStore();

export function announce(message) {
  const el = document.getElementById('live-status');
  if (el) {
    el.textContent = '';
    requestAnimationFrame(() => { el.textContent = message; });
  }
}

export function showToast(message, tone = 'info', duration = 2600) {
  let host = document.getElementById('toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-host';
    host.className = 'toast-host';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const toast = document.createElement('div');
  toast.className = `toast toast-${tone}`;
  toast.textContent = message;
  host.appendChild(toast);
  announce(message);
  setTimeout(() => {
    toast.classList.add('toast-out');
    setTimeout(() => toast.remove(), 220);
  }, duration);
}
