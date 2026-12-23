/**
 * Tagmint — Barcode Label Print | Main Application Controller.
 * Features portable .tmint template/workspace bundles, drag-and-drop import,
 * three-tier persistent app memory, native thermal engines, and modern Navy/Mint studio UI.
 */

import './styles/main.css';
import { store, showToast, announce } from './state/store.js';
import { UI_ICONS } from './data/icons.js';
import { THERMAL_FONTS, createBlankDoc, makeId } from './data/presets.js';
import { BARCODE_SYMBOLOGIES, BARCODE_2D_SYMBOLOGIES } from './engine/barcodeEngine.js';
import { detectProfileFromName } from './engine/printerProfiles.js';
import { analyzePrintQuality } from './engine/qualityDoctor.js';
import { downloadBlob } from './engine/commandGenerators.js';
import { renderLabelCanvas } from './engine/thermalRenderer.js';
import { importTmintPackage } from './engine/tmintFormat.js';
import { formatMeasure, mmToDotsInt } from './engine/units.js';
import { LabelCanvasController } from './ui/canvas.js';
import { InspectorController } from './ui/inspector.js';
import { SetupWizardController } from './ui/setupWizard.js';
import {
  openTemplateSettingsDialog,
  openPrintPreviewDialog,
  openQualityDoctorDialog,
  openDataStudioDialog,
  openGalleryDialog,
  openPrinterManagerDialog,
  openSymbolPickerDialog,
  openShortcutsDialog,
  openTmintExportDialog,
  openMemoryManagerDialog,
  openAboutDialog
} from './ui/dialogs.js';

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const appRoot = document.getElementById('app');

appRoot.innerHTML = `
  <div class="app-shell">
    <!-- Title / Multi-Document Tab Bar with Official Tagmint Wordmark -->
    <header class="titlebar">
      <button type="button" class="brand brand-logo-wrap" id="btn-about" style="border:none;background:transparent;padding:2px 10px 2px 2px;" title="About Tagmint — Barcode Label Print">
        <img src="./tagmint-wordmark.png" alt="Tagmint — Barcode Label Print" class="brand-wordmark" />
      </button>
      <div class="tab-bar" role="tablist" aria-label="Open label templates" id="tab-bar"></div>
      <button type="button" class="tab-add-btn" id="btn-new-tab" title="New Blank Tag Tab" aria-label="New blank tag tab">${UI_ICONS.plus}</button>
      <div class="titlebar-right">
        <button type="button" class="printer-pill" id="btn-memory-pill" title="Persistent App Memory & Cache">
          <span class="tmint-pill">.tmint</span>
          <span id="mem-pill-lbl">Memory</span>
        </button>
        <button type="button" class="printer-pill" id="btn-printer-pill" title="Manage Printers & Real-Time Status">
          <span class="printer-dot warn" id="pill-dot"></span>
          <span id="pill-name" style="overflow:hidden;text-overflow:ellipsis;">Setup Printer</span>
          <span class="pill-lang" id="pill-lang">OFFLINE</span>
        </button>
      </div>
    </header>

    <!-- Primary Action Toolbar -->
    <div class="main-toolbar" role="toolbar" focusgroup="toolbar wrap" aria-label="Main actions">
      <div class="tb-group" role="group" aria-label="Document">
        <button type="button" class="tb-btn" id="tb-menu" popovertarget="app-menu" aria-haspopup="menu" aria-expanded="false" title="Menu">${UI_ICONS.menu}<span>Menu</span></button>
        <button type="button" class="tb-btn" id="tb-setup" title="Open Printer & Barcode Tag Setup Wizard">${UI_ICONS.printer}<span>Printer Setup</span></button>
        <button type="button" class="tb-btn" id="tb-create" title="Gallery & Saved Templates">${UI_ICONS.plusBox}<span>Templates</span></button>
        <button type="button" class="tb-btn" id="tb-import" title="Import .tmint Template (Ctrl/Cmd+O)">${UI_ICONS.upload}<span>Import</span></button>
        <button type="button" class="tb-btn" id="tb-save" title="Export .tmint Package (Ctrl/Cmd+S)">${UI_ICONS.save}<span>Save .tmint</span></button>
        <button type="button" class="tb-btn tb-primary" id="tb-print" title="Check Status, Preview & Print (Ctrl/Cmd+P)">${UI_ICONS.print}<span>Print</span></button>
      </div>
      <span role="separator" aria-orientation="vertical" class="tb-sep"></span>
      <div class="tb-group" role="group" aria-label="Layout">
        <button type="button" class="tb-btn" id="tb-tpl" title="Template Setting (Ctrl/Cmd+T)">${UI_ICONS.template}<span>Template Setting</span></button>
        <button type="button" class="tb-btn" id="tb-rotview" title="Rotate View 90°">${UI_ICONS.rotateView}<span>Rotate View</span></button>
      </div>
      <span role="separator" aria-orientation="vertical" class="tb-sep"></span>
      <div class="tb-group" role="group" aria-label="Edit">
        <button type="button" class="tb-btn" id="tb-copy" title="Duplicate Selected (Ctrl/Cmd+D)">${UI_ICONS.copy}<span>Copy</span></button>
        <button type="button" class="tb-btn" id="tb-lock" title="Lock / Unlock Selected">${UI_ICONS.lock}<span>Lock</span></button>
        <button type="button" class="tb-btn" id="tb-rot90" title="Rotate Selected 90°">${UI_ICONS.rotate90}<span>Rotate</span></button>
        <button type="button" class="tb-btn" id="tb-del" title="Delete Selected (Del)">${UI_ICONS.trash}<span>Delete</span></button>
        <button type="button" class="tb-btn" id="tb-undo" title="Undo (Ctrl/Cmd+Z)">${UI_ICONS.undo}<span>Undo</span></button>
        <button type="button" class="tb-btn" id="tb-redo" title="Redo (Ctrl/Cmd+Shift+Z)">${UI_ICONS.redo}<span>Redo</span></button>
      </div>
      <div class="tb-toggles">
        <label class="tb-check"><input type="checkbox" id="chk-aux" checked /> Auxiliary Line</label>
        <label class="tb-check"><input type="checkbox" id="chk-grid" /> Layout Grids</label>
        <label class="tb-check" title="Preview exact 1-bit thermal dots at printer DPI"><input type="checkbox" id="chk-mono" /> 1-Bit Preview</label>
      </div>
    </div>

    <!-- Contextual Formatting Ribbon -->
    <div class="format-ribbon" role="toolbar" aria-label="Element formatting" id="format-ribbon">
      <select class="rib-select" id="rib-font" aria-label="Font family" style="width:142px;">
        ${THERMAL_FONTS.map((f) => `<option value="${esc(f.id)}">${esc(f.label)}</option>`).join('')}
      </select>
      <input class="rib-input" id="rib-size" type="number" step="0.2" min="3" max="120" value="7" aria-label="Font size in points" style="width:58px;" />
      <span role="separator" aria-orientation="vertical" class="rib-sep"></span>
      <button type="button" class="rib-btn" id="rib-bold" aria-pressed="false" title="Bold"><strong>B</strong></button>
      <button type="button" class="rib-btn" id="rib-italic" aria-pressed="false" title="Italic"><em>I</em></button>
      <button type="button" class="rib-btn" id="rib-under" aria-pressed="false" title="Underline"><u>U</u></button>
      <button type="button" class="rib-btn" id="rib-strike" aria-pressed="false" title="Strikethrough"><s>S</s></button>
      <button type="button" class="rib-btn" id="rib-wrap" aria-pressed="false" title="Word Wrap">W</button>
      <button type="button" class="rib-btn" id="rib-invert" aria-pressed="false" title="Reverse (White on Black)">▣</button>
      <span role="separator" aria-orientation="vertical" class="rib-sep"></span>
      <select class="rib-select" id="rib-bc" aria-label="Barcode symbology" style="width:118px;">
        ${[...BARCODE_SYMBOLOGIES, ...BARCODE_2D_SYMBOLOGIES].map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}
      </select>
      <select class="rib-select" id="rib-stroke" aria-label="Line or border thickness" style="width:92px;">
        <option value="0.15">0.15mm</option>
        <option value="0.25">0.25mm</option>
        <option value="0.35" selected>0.35mm</option>
        <option value="0.6">0.60mm</option>
        <option value="1.0">1.00mm</option>
        <option value="1.6">1.60mm</option>
      </select>
      <span class="rib-spacer"></span>
      <button type="button" class="rib-badge good" id="rib-sharp-badge" style="border:none;cursor:pointer;" title="Open Print Quality Doctor">
        ● Razor 100
      </button>
    </div>

    <!-- Main Studio Body -->
    <div class="workspace-body">
      <nav class="side-rail" role="toolbar" aria-orientation="vertical" aria-label="Insert elements">
        <button type="button" class="rail-btn" id="tool-text" title="Add Text">${UI_ICONS.text}</button>
        <button type="button" class="rail-btn" id="tool-barcode" title="Add 1D Barcode (Code 128 / EAN-13 / UPC)">${UI_ICONS.barcode}</button>
        <button type="button" class="rail-btn" id="tool-qr" title="Add 2D QR / DataMatrix Code">${UI_ICONS.qr}</button>
        <button type="button" class="rail-btn" id="tool-image" title="Insert Image / Logo (Auto Dither)">${UI_ICONS.image}</button>
        <button type="button" class="rail-btn" id="tool-symbol" title="Vector Retail / Care Symbols">${UI_ICONS.symbol}</button>
        <span class="rail-sep" role="separator"></span>
        <button type="button" class="rail-btn" id="tool-date" title="Dynamic Date / Expiry / Serial #">${UI_ICONS.clock}</button>
        <button type="button" class="rail-btn" id="tool-line" title="Add Line / Divider">${UI_ICONS.line}</button>
        <button type="button" class="rail-btn" id="tool-shape" title="Add Rectangle / Circle / Frame">${UI_ICONS.shape}</button>
        <span class="rail-sep" role="separator"></span>
        <button type="button" class="rail-btn" id="tool-excel" title="Import Excel / CSV Batch Data">${UI_ICONS.excel}</button>
        <button type="button" class="rail-btn" id="tool-table" title="Insert Table / Grid">${UI_ICONS.table}</button>
      </nav>

      <main class="canvas-shell" id="canvas-shell"></main>

      <div class="side-rail right-rail" role="toolbar" aria-orientation="vertical" aria-label="Alignment and layer order">
        <button type="button" class="rail-btn" data-align="left" title="Align Left">${UI_ICONS.alignLeft}</button>
        <button type="button" class="rail-btn" data-align="hcenter" title="Center Horizontally">${UI_ICONS.alignHCenter}</button>
        <button type="button" class="rail-btn" data-align="right" title="Align Right">${UI_ICONS.alignRight}</button>
        <button type="button" class="rail-btn" data-align="top" title="Align Top">${UI_ICONS.alignTop}</button>
        <button type="button" class="rail-btn" data-align="vcenter" title="Center Vertically">${UI_ICONS.alignVCenter}</button>
        <button type="button" class="rail-btn" data-align="bottom" title="Align Bottom">${UI_ICONS.alignBottom}</button>
        <span class="rail-sep" role="separator"></span>
        <button type="button" class="rail-btn" data-dist="h" title="Distribute Horizontally (3+ selected)">${UI_ICONS.distH}</button>
        <button type="button" class="rail-btn" data-dist="v" title="Distribute Vertically (3+ selected)">${UI_ICONS.distV}</button>
        <span class="rail-sep" role="separator"></span>
        <button type="button" class="rail-btn" data-layer="forward" title="Bring Forward">${UI_ICONS.bringForward}</button>
        <button type="button" class="rail-btn" data-layer="backward" title="Send Backward">${UI_ICONS.sendBackward}</button>
        <button type="button" class="rail-btn" data-layer="front" title="Bring to Front">${UI_ICONS.bringFront}</button>
        <button type="button" class="rail-btn" data-layer="back" title="Send to Back">${UI_ICONS.sendBack}</button>
      </div>

      <aside class="inspector" id="inspector" aria-label="Properties inspector"></aside>
    </div>

    <!-- Status Bar -->
    <footer class="statusbar">
      <div class="status-left">
        <button type="button" class="status-link" id="st-size" title="Click to open Template Settings">Label size: 50mm × 25mm</button>
        <span class="status-mono" id="st-dots">400 × 200 dots @ 203 DPI</span>
        <span class="status-mono" id="st-pos">Position: 0.0 mm  0.0 mm</span>
      </div>
      <div class="status-right">
        <button type="button" class="status-link" id="st-mem" title="Open Persistent App Memory & Cache Manager">Memory: Auto-Saved</button>
        <button type="button" class="status-link" id="st-unit" title="Switch unit (mm / in / dots)">Unit: mm</button>
        <button type="button" class="status-link" id="st-dotgrid" title="Toggle printhead DPI dot grid">DPI Grid</button>
        <div class="zoom-group">
          <button type="button" class="zoom-btn" id="btn-fit" title="Fit to screen (Ctrl/Cmd+0)" aria-label="Fit to screen">${UI_ICONS.fit}</button>
          <button type="button" class="zoom-btn" id="btn-zout" title="Zoom out" aria-label="Zoom out">${UI_ICONS.zoomOut}</button>
          <input type="range" class="zoom-slider" id="zoom-slider" min="35" max="700" value="320" aria-label="Canvas zoom level" />
          <button type="button" class="zoom-btn" id="btn-zin" title="Zoom in" aria-label="Zoom in">${UI_ICONS.zoomIn}</button>
          <span class="status-mono" id="zoom-pct" style="min-width:38px;text-align:right;">100%</span>
        </div>
      </div>
    </footer>
  </div>

  <!-- Native App Menu Popover -->
  <div id="app-menu" popover class="app-menu-popover" aria-label="File and tools menu">
    <button type="button" class="menu-item-btn" data-menu="wizard"><span>Printer &amp; Tag Setup Wizard…</span><span class="hint">Setup</span></button>
    <button type="button" class="menu-item-btn" data-menu="gallery"><span>Template Gallery &amp; Library…</span><span class="hint">Memory</span></button>
    <button type="button" class="menu-item-btn" data-menu="new-blank"><span>New Blank Tag</span><span class="hint">⌘N</span></button>
    <button type="button" class="menu-item-btn" data-menu="open"><span>Import .tmint Template…</span><span class="hint">⌘O</span></button>
    <button type="button" class="menu-item-btn" data-menu="save"><span>Export .tmint Package…</span><span class="hint">⌘S</span></button>
    <button type="button" class="menu-item-btn" data-menu="save-lib"><span>Save Current to App Memory</span><span class="hint">Pin</span></button>
    <hr class="menu-divider"/>
    <button type="button" class="menu-item-btn" data-menu="import-data"><span>Import Excel / CSV…</span><span class="hint">Batch</span></button>
    <button type="button" class="menu-item-btn" data-menu="export-png"><span>Export 1-Bit Crisp PNG</span><span class="hint">Lossless</span></button>
    <hr class="menu-divider"/>
    <button type="button" class="menu-item-btn" data-menu="memory"><span>App Memory &amp; Cache…</span><span class="hint">Fast</span></button>
    <button type="button" class="menu-item-btn" data-menu="printers"><span>Printers &amp; LAN Setup…</span><span class="hint">Live</span></button>
    <button type="button" class="menu-item-btn" data-menu="doctor"><span>Print Quality Doctor…</span><span class="hint">Anti-Blur</span></button>
    <button type="button" class="menu-item-btn" data-menu="shortcuts"><span>Keyboard Shortcuts</span><span class="hint">?</span></button>
    <button type="button" class="menu-item-btn" data-menu="about"><span>About Tagmint</span><span class="hint">v1.2</span></button>
    <hr class="menu-divider"/>
    <button type="button" class="menu-item-btn" data-menu="reset"><span>Reset Workspace &amp; Re-Run Setup</span></button>
  </div>

  <!-- First-Run 2-Step Printer & Barcode Tag Setup Wizard -->
  <div id="setup-wizard-host" class="setup-wizard-host" hidden></div>

  <!-- Drag & Drop .tmint Overlay -->
  <div id="tmint-drop-overlay" class="tmint-drop-overlay" hidden>
    <img src="./tmint-badge.svg" alt=".tmint" style="height:56px;" />
    <h2>Drop .tmint Template to Import</h2>
    <p>Automatically restores layout, embedded logos, printer settings, and linked batch rows</p>
  </div>

  <!-- Hidden File Inputs -->
  <input type="file" id="hidden-img-input" accept="image/*" hidden />
  <input type="file" id="hidden-open-input" accept=".tmint,.lfproj,.json" hidden />
`;

const stPos = document.getElementById('st-pos');
const canvasCtrl = new LabelCanvasController(document.getElementById('canvas-shell'), {
  onCursorMove: (mm) => {
    const doc = store.getActiveDoc();
    const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
    stPos.textContent = `Position: ${formatMeasure(mm.x, doc.unit, dpi)}  ${formatMeasure(mm.y, doc.unit, dpi)}`;
  }
});

const inspectorCtrl = new InspectorController(document.getElementById('inspector'), {
  onOpenDoctor: openQualityDoctorDialog,
  onOpenTemplate: openTemplateSettingsDialog,
  onOpenData: openDataStudioDialog
});

const wizardCtrl = new SetupWizardController(document.getElementById('setup-wizard-host'), {
  onComplete: () => {
    syncChrome();
    canvasCtrl.render();
    canvasCtrl.fitToScreen();
    inspectorCtrl.render();
    const p = store.getActivePrinter();
    if (p && !p.isOfflinePlaceholder) store.checkLivePrinterStatus(p);
  },
  onImportTmint: () => openTmintPicker(),
  onCancel: () => {
    syncChrome();
    canvasCtrl.fitToScreen();
  }
});

function syncChrome() {
  const doc = store.getActiveDoc();
  const printer = store.getActivePrinter();
  const sel = store.getSelectedElements();
  const primary = sel[0] || null;
  const dpi = Number(store.printSettings.dpi || doc.dpi || 203);

  const tabBar = document.getElementById('tab-bar');
  tabBar.innerHTML = store.docs.map((d) => `
    <div class="doc-tab" role="tab" aria-selected="${d.id === store.activeDocId}" data-tab="${esc(d.id)}" tabindex="${d.id === store.activeDocId ? 0 : -1}">
      <span class="doc-tab-label">${esc(d.name)}</span>
      ${store.docs.length > 1 ? `<button type="button" class="doc-tab-close" data-close-tab="${esc(d.id)}" aria-label="Close ${esc(d.name)}">${UI_ICONS.close}</button>` : ''}
    </div>
  `).join('');

  tabBar.querySelectorAll('[data-tab]').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      if (e.target.closest('[data-close-tab]')) return;
      store.setActiveDoc(tab.dataset.tab);
    });
  });
  tabBar.querySelectorAll('[data-close-tab]').forEach((btn) => {
    btn.addEventListener('click', () => store.closeDoc(btn.dataset.closeTab));
  });

  const report = analyzePrintQuality({ template: doc, printer, printSettings: store.printSettings });
  const live = store.livePrinterStatus?.printerId === printer.id ? store.livePrinterStatus : null;
  const pillDot = document.getElementById('pill-dot');
  const pillBtn = document.getElementById('btn-printer-pill');

  if (printer.isOfflinePlaceholder) {
    pillDot.className = 'printer-dot warn';
    document.getElementById('pill-name').textContent = 'Setup Printer';
    document.getElementById('pill-lang').textContent = 'OFFLINE';
    pillBtn.title = 'Click to search USB/LAN printers or configure a printer';
  } else {
    const dotTone = live
      ? (live.state === 'ready' ? '' : live.state === 'warning' ? 'warn' : 'bad')
      : (printer.state === 'error' || printer.state === 'offline' ? 'bad' : printer.state === 'warning' ? 'warn' : '');
    pillDot.className = `printer-dot ${dotTone}`;
    document.getElementById('pill-name').textContent = printer.name.replace(/Technologies\s*/i, '').slice(0, 22);
    document.getElementById('pill-lang').textContent = (store.printSettings.printMode || printer.language || 'ZPL').toUpperCase();
    pillBtn.title = live ? `${printer.name} — ${live.stateLabel} (${live.details || ''})` : `${printer.name} — click to manage or check status`;
  }

  const memLabel = store.library.length ? `${store.library.length} Saved` : 'Memory';
  document.getElementById('mem-pill-lbl').textContent = memLabel;
  document.getElementById('st-mem').textContent = store.isElectron ? 'Memory: Disk + DB' : 'Memory: Auto-Saved';

  const badge = document.getElementById('rib-sharp-badge');
  badge.className = `rib-badge ${report.grade.tone}`;
  badge.textContent = `● ${report.grade.label.split(' ')[0]} ${report.score}`;

  const hasSel = sel.length > 0;
  const setDisabled = (id, dis) => document.getElementById(id)?.setAttribute('aria-disabled', dis ? 'true' : 'false');
  setDisabled('tb-copy', !hasSel);
  setDisabled('tb-lock', !hasSel);
  setDisabled('tb-rot90', !hasSel);
  setDisabled('tb-del', !hasSel);
  setDisabled('tb-undo', !store.canUndo());
  setDisabled('tb-redo', !store.canRedo());

  document.getElementById('chk-aux').checked = store.showAuxiliary;
  document.getElementById('chk-grid').checked = store.showGrid;
  document.getElementById('chk-mono').checked = store.previewMono;

  const isText = primary && (primary.type === 'text' || primary.type === 'date');
  const isBc = primary && (primary.type === 'barcode' || primary.type === 'qrcode');
  const isLineShape = primary && (primary.type === 'line' || primary.type === 'shape' || primary.type === 'table');

  const fontSel = document.getElementById('rib-font');
  const sizeInp = document.getElementById('rib-size');
  const bcSel = document.getElementById('rib-bc');
  const strokeSel = document.getElementById('rib-stroke');

  fontSel.disabled = !isText;
  sizeInp.disabled = !isText;
  bcSel.disabled = !isBc;
  strokeSel.disabled = !isLineShape;

  if (isText) {
    fontSel.value = primary.fontFamily || THERMAL_FONTS[0].id;
    sizeInp.value = Number(primary.fontSize || 7).toFixed(1);
  }
  if (isBc) bcSel.value = primary.symbology || 'code128';
  if (isLineShape) strokeSel.value = String(primary.strokeWidth ?? 0.35);

  const setPressed = (id, on, dis = false) => {
    const b = document.getElementById(id);
    if (!b) return;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-disabled', dis ? 'true' : 'false');
  };
  setPressed('rib-bold', Boolean(isText && primary.bold), !isText);
  setPressed('rib-italic', Boolean(isText && primary.italic), !isText);
  setPressed('rib-under', Boolean(isText && primary.underline), !isText);
  setPressed('rib-strike', Boolean(isText && primary.strikethrough), !isText);
  setPressed('rib-wrap', Boolean(isText && primary.wordWrap), !isText);
  setPressed('rib-invert', Boolean(primary && primary.invert), !hasSel);

  document.querySelectorAll('[data-align]').forEach((b) => b.setAttribute('aria-disabled', hasSel ? 'false' : 'true'));
  document.querySelectorAll('[data-dist]').forEach((b) => b.setAttribute('aria-disabled', sel.length >= 3 ? 'false' : 'true'));
  document.querySelectorAll('[data-layer]').forEach((b) => b.setAttribute('aria-disabled', sel.length === 1 ? 'false' : 'true'));

  document.getElementById('st-size').textContent = `Label size: ${doc.width}mm × ${doc.height}mm${doc.columns > 1 ? ` (${doc.columns}-up)` : ''}`;
  document.getElementById('st-dots').textContent = `${mmToDotsInt(doc.width, dpi)} × ${mmToDotsInt(doc.height, dpi)} dots @ ${dpi} DPI`;
  document.getElementById('st-unit').textContent = `Unit: ${doc.unit || 'mm'}`;
  document.getElementById('zoom-slider').value = Math.round(store.zoom * 100);
  document.getElementById('zoom-pct').textContent = `${Math.round(store.zoom * 100)}%`;
}

store.subscribe((topic) => {
  syncChrome();
  if (topic === 'zoom' || topic === 'status') return;
  if (topic === 'memory') {
    if (store.setupComplete && !document.getElementById('setup-wizard-host').hidden) {
      wizardCtrl.hide();
      canvasCtrl.render();
      canvasCtrl.fitToScreen();
      inspectorCtrl.render();
    }
    return;
  }
  if (topic === 'setup-complete') {
    wizardCtrl.hide();
    canvasCtrl.render();
    canvasCtrl.fitToScreen();
    inspectorCtrl.render();
    return;
  }
  if (topic === 'selection') {
    canvasCtrl.renderElements();
    inspectorCtrl.render();
    return;
  }
  canvasCtrl.render();
  inspectorCtrl.render();
});

async function handleImportRawText(text, sourceLabel = 'template.tmint') {
  const pkg = await importTmintPackage(text);
  if (!pkg.ok) {
    showToast(pkg.error, 'bad', 3800);
    return;
  }
  const count = store.applyTmintImport(pkg);
  wizardCtrl.hide();
  if (pkg.warning) {
    showToast(`Imported ${pkg.name} (${pkg.warning})`, 'warn', 4200);
  } else {
    const extras = [];
    if (pkg.dataset?.rows?.length) extras.push(`${pkg.dataset.rows.length} batch rows`);
    if (pkg.printerProfile?.name && !pkg.printerProfile.isOfflinePlaceholder) extras.push('printer profile');
    showToast(`Imported "${pkg.name}" (${count} tab${count > 1 ? 's' : ''}${extras.length ? ' + ' + extras.join(' + ') : ''})`, 'good', 3400);
  }
  announce(`Imported ${sourceLabel}`);
}

async function openTmintPicker() {
  if (store.desktop?.openTmintFile) {
    const res = await store.desktop.openTmintFile();
    if (!res.canceled && res.content) {
      await handleImportRawText(res.content, res.filePath);
    }
    return;
  }
  document.getElementById('hidden-open-input').click();
}

function createBlankTab() {
  const cur = store.getActiveDoc();
  const doc = createBlankDoc({
    name: `Tag ${store.docs.length + 1}`,
    width: cur?.width || 50,
    height: cur?.height || 25,
    columns: cur?.columns || 1,
    colSpacing: cur?.colSpacing ?? 2,
    dpi: store.getActivePrinter().dpi || store.printSettings.dpi || 203
  });
  store.addDoc(doc);
  showToast(`Opened blank ${doc.width}×${doc.height} mm tag`, 'good');
}

// Header & Toolbar Buttons
document.getElementById('btn-about').addEventListener('click', openAboutDialog);
document.getElementById('btn-new-tab').addEventListener('click', createBlankTab);
document.getElementById('btn-memory-pill').addEventListener('click', () => openMemoryManagerDialog({ onImportTmint: openTmintPicker }));
document.getElementById('st-mem').addEventListener('click', () => openMemoryManagerDialog({ onImportTmint: openTmintPicker }));
document.getElementById('btn-printer-pill').addEventListener('click', () => {
  if (store.getActivePrinter().isOfflinePlaceholder) wizardCtrl.open();
  else openPrinterManagerDialog({ onOpenWizard: () => wizardCtrl.open() });
});
document.getElementById('tb-setup').addEventListener('click', () => wizardCtrl.open());
document.getElementById('tb-create').addEventListener('click', openGalleryDialog);
document.getElementById('tb-import').addEventListener('click', openTmintPicker);
document.getElementById('tb-save').addEventListener('click', openTmintExportDialog);
document.getElementById('tb-print').addEventListener('click', openPrintPreviewDialog);
document.getElementById('tb-tpl').addEventListener('click', openTemplateSettingsDialog);
document.getElementById('tb-rotview').addEventListener('click', () => {
  store.viewRotation = (store.viewRotation + 90) % 360;
  canvasCtrl.applyTransform();
  announce(`View rotated to ${store.viewRotation} degrees`);
});
document.getElementById('tb-copy').addEventListener('click', () => {
  if (store.duplicateSelected()) showToast('Duplicated selection', 'info', 1400);
});
document.getElementById('tb-lock').addEventListener('click', () => {
  const sel = store.getSelectedElements();
  if (!sel.length) return;
  const next = !sel.every((e) => e.locked);
  store.updateElements(store.selectedIds, { locked: next });
  showToast(next ? 'Locked selected element(s)' : 'Unlocked selected element(s)', 'info', 1400);
});
document.getElementById('tb-rot90').addEventListener('click', () => {
  if (!store.selectedIds.length) return;
  store.updateElements(store.selectedIds, (el) => { el.rotation = ((el.rotation || 0) + 90) % 360; });
});
document.getElementById('tb-del').addEventListener('click', () => store.deleteSelected());
document.getElementById('tb-undo').addEventListener('click', () => { if (store.undo()) announce('Undid last action'); });
document.getElementById('tb-redo').addEventListener('click', () => { if (store.redo()) announce('Redid action'); });

document.getElementById('chk-aux').addEventListener('change', (e) => { store.showAuxiliary = e.target.checked; store.emit('view'); });
document.getElementById('chk-grid').addEventListener('change', (e) => { store.showGrid = e.target.checked; store.emit('view'); });
document.getElementById('chk-mono').addEventListener('change', (e) => {
  store.previewMono = e.target.checked;
  store.emit('view');
  showToast(store.previewMono ? 'Showing exact 1-bit thermal dots' : 'Showing vector design view', 'info', 1800);
});

// Formatting Ribbon
document.getElementById('rib-font').addEventListener('change', (e) => store.updateElements(store.selectedIds, { fontFamily: e.target.value }));
document.getElementById('rib-size').addEventListener('change', (e) => {
  const v = Number.parseFloat(e.target.value);
  if (Number.isFinite(v)) store.updateElements(store.selectedIds, { fontSize: v });
});
const toggleFlag = (id, key) => {
  document.getElementById(id).addEventListener('click', (e) => {
    if (e.currentTarget.getAttribute('aria-disabled') === 'true') return;
    store.updateElements(store.selectedIds, (el) => { el[key] = !el[key]; });
  });
};
toggleFlag('rib-bold', 'bold');
toggleFlag('rib-italic', 'italic');
toggleFlag('rib-under', 'underline');
toggleFlag('rib-strike', 'strikethrough');
toggleFlag('rib-wrap', 'wordWrap');
toggleFlag('rib-invert', 'invert');

document.getElementById('rib-bc').addEventListener('change', (e) => store.updateElements(store.selectedIds, { symbology: e.target.value }));
document.getElementById('rib-stroke').addEventListener('change', (e) => store.updateElements(store.selectedIds, { strokeWidth: Number.parseFloat(e.target.value) }));
document.getElementById('rib-sharp-badge').addEventListener('click', openQualityDoctorDialog);

// Left Element Insertion Rail
const insertPos = () => {
  const d = store.getActiveDoc();
  return { x: Number((d.width * 0.16).toFixed(1)), y: Number((d.height * 0.25).toFixed(1)) };
};
document.getElementById('tool-text').addEventListener('click', () => {
  const p = insertPos();
  store.addElement({
    type: 'text', name: 'Text Block', x: p.x, y: p.y, w: Math.min(30, store.getActiveDoc().width * 0.7), h: 4.5,
    text: 'Double-click to edit', fontFamily: THERMAL_FONTS[0].id, fontSize: 7.5, bold: true, align: 'left'
  });
});
document.getElementById('tool-barcode').addEventListener('click', () => {
  const d = store.getActiveDoc();
  const dpi = Number(store.printSettings.dpi || d.dpi || 203);
  store.addElement({
    type: 'barcode', name: 'Code 128', x: Math.max(2, d.width * 0.1), y: Math.max(2, d.height * 0.45),
    w: Math.min(36, d.width * 0.8), h: Math.min(9, d.height * 0.36),
    symbology: 'code128', data: '1042600102239', showText: true, textSize: 6.5,
    moduleWidth: Number(((25.4 / dpi) * 2).toFixed(4)), dotSnapped: true
  });
});
document.getElementById('tool-qr').addEventListener('click', () => {
  const d = store.getActiveDoc();
  const size = Math.max(6, Math.min(16, Math.round(Math.min(d.width, d.height) * 0.46)));
  store.addElement({
    type: 'qrcode', name: 'QR Code', x: Math.max(2, (d.width - size) / 2), y: Math.max(2, (d.height - size) / 2),
    w: size, h: size, symbology: 'qrcode', data: 'https://tagmint.app', ecLevel: 'M'
  });
});
document.getElementById('tool-image').addEventListener('click', () => document.getElementById('hidden-img-input').click());
document.getElementById('tool-symbol').addEventListener('click', openSymbolPickerDialog);
document.getElementById('tool-date').addEventListener('click', () => {
  const p = insertPos();
  store.addElement({
    type: 'date', name: 'Date / Serial', subMode: 'date', dateFormat: 'DD/MM/YYYY', prefix: 'PKD: ',
    x: p.x, y: p.y, w: 22, h: 4, fontSize: 6.5, bold: true, align: 'left'
  });
});
document.getElementById('tool-line').addEventListener('click', () => {
  const d = store.getActiveDoc();
  store.addElement({
    type: 'line', name: 'Divider Line', x: 2, y: Number((d.height / 2).toFixed(1)),
    w: Math.max(10, d.width - 4), h: 1, strokeWidth: 0.35, dashStyle: 'solid', orientation: 'horizontal', color: '#000000'
  });
});
document.getElementById('tool-shape').addEventListener('click', () => {
  const d = store.getActiveDoc();
  store.addElement({
    type: 'shape', name: 'Rounded Box', shapeKind: 'rounded', x: 2, y: 2,
    w: Math.min(20, d.width - 4), h: Math.min(12, d.height - 4), fill: 'none', strokeColor: '#000000', strokeWidth: 0.35, borderRadius: 1.5
  });
});
document.getElementById('tool-excel').addEventListener('click', openDataStudioDialog);
document.getElementById('tool-table').addEventListener('click', () => {
  const d = store.getActiveDoc();
  store.addElement({
    type: 'table', name: 'Data Table', x: 2, y: 2,
    w: Math.min(36, d.width - 4), h: Math.min(12, d.height - 4),
    fontSize: 5.8, strokeWidth: 0.25, headerInvert: true,
    cells: [['CODE', 'SIZE', 'QTY'], ['NF C 8A', 'L', '12']]
  });
});

// Right Rail
document.querySelectorAll('[data-align]').forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('aria-disabled') !== 'true') store.alignSelected(b.dataset.align); }));
document.querySelectorAll('[data-dist]').forEach((b) => b.addEventListener('click', () => { if (b.getAttribute('aria-disabled') !== 'true') store.distributeSelected(b.dataset.dist); }));
document.querySelectorAll('[data-layer]').forEach((b) => b.addEventListener('click', () => {
  if (b.getAttribute('aria-disabled') === 'true' || store.selectedIds.length !== 1) return;
  store.reorderLayer(store.selectedIds[0], b.dataset.layer);
}));

// Status Bar Controls
document.getElementById('st-size').addEventListener('click', openTemplateSettingsDialog);
document.getElementById('st-unit').addEventListener('click', () => {
  const order = ['mm', 'in', 'dots'];
  const cur = store.getActiveDoc().unit || 'mm';
  store.updateDoc({ unit: order[(order.indexOf(cur) + 1) % order.length] }, { recordHistory: false });
});
document.getElementById('st-dotgrid').addEventListener('click', () => {
  store.showDotGrid = !store.showDotGrid;
  if (store.showDotGrid) store.showGrid = false;
  store.emit('view');
});
document.getElementById('btn-fit').addEventListener('click', () => canvasCtrl.fitToScreen());
document.getElementById('btn-zin').addEventListener('click', () => canvasCtrl.setZoom(store.zoom * 1.18));
document.getElementById('btn-zout').addEventListener('click', () => canvasCtrl.setZoom(store.zoom * 0.85));
document.getElementById('zoom-slider').addEventListener('input', (e) => canvasCtrl.setZoom(Number(e.target.value) / 100));

// App Menu Popover
const appMenu = document.getElementById('app-menu');
appMenu.addEventListener('toggle', ({ newState }) => {
  document.getElementById('tb-menu').setAttribute('aria-expanded', String(newState === 'open'));
});
appMenu.querySelectorAll('[data-menu]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const cmd = btn.dataset.menu;
    appMenu.hidePopover?.();
    if (cmd === 'wizard') wizardCtrl.open();
    else if (cmd === 'gallery') openGalleryDialog();
    else if (cmd === 'new-blank') createBlankTab();
    else if (cmd === 'open') openTmintPicker();
    else if (cmd === 'save') openTmintExportDialog();
    else if (cmd === 'save-lib') {
      const saved = await store.saveActiveToLibrary();
      showToast(`Pinned "${saved.name}" to persistent Tagmint memory`, 'good');
    } else if (cmd === 'import-data') openDataStudioDialog();
    else if (cmd === 'memory') openMemoryManagerDialog({ onImportTmint: openTmintPicker });
    else if (cmd === 'printers') openPrinterManagerDialog({ onOpenWizard: () => wizardCtrl.open() });
    else if (cmd === 'doctor') openQualityDoctorDialog();
    else if (cmd === 'shortcuts') openShortcutsDialog();
    else if (cmd === 'about') openAboutDialog();
    else if (cmd === 'export-png') {
      const doc = store.getActiveDoc();
      const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
      const c = await renderLabelCanvas(doc, { dpi, monochrome: true, ditherMode: 'threshold', threshold: 168 });
      c.toBlob((b) => { if (b) downloadBlob(b, `${doc.name.replace(/\s+/g, '_')}_${dpi}dpi.png`, 'image/png'); });
      showToast(`Exported lossless 1-bit PNG (${c.width}×${c.height} px)`, 'good');
    } else if (cmd === 'reset') {
      localStorage.removeItem('tagmint-fastboot-v2');
      store.setupComplete = false;
      store.activePrinterId = null;
      store.livePrinterStatus = null;
      store.docs = [createBlankDoc()];
      store.activeDocId = store.docs[0].id;
      store.selectedIds = [];
      store.dataset = { fileName: '', columns: [], rows: [] };
      store.previewRowIndex = -1;
      store.autoFitPending = true;
      await store.flushSaveNow();
      syncChrome();
      canvasCtrl.render();
      inspectorCtrl.render();
      wizardCtrl.open();
      showToast('Workspace cleared — ready for fresh printer & tag setup', 'info');
    }
  });
});

// Hidden File Inputs
document.getElementById('hidden-img-input').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const d = store.getActiveDoc();
    const size = Math.min(d.width, d.height) * 0.55;
    store.addElement({
      type: 'image', name: file.name, src: reader.result,
      x: Math.max(1, (d.width - size) / 2), y: Math.max(1, (d.height - size) / 2),
      w: size, h: size, fit: 'contain', ditherMode: 'atkinson', threshold: 150, contrast: 15, brightness: 0
    });
    showToast(`Inserted "${file.name}" with Atkinson thermal dithering`, 'good');
  };
  reader.readAsDataURL(file);
  e.target.value = '';
});

document.getElementById('hidden-open-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  await handleImportRawText(await file.text(), file.name);
  e.target.value = '';
});

// Drag-and-Drop .tmint Template Import Anywhere in Window
const dropOverlay = document.getElementById('tmint-drop-overlay');
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
  dragDepth++;
  dropOverlay.hidden = false;
});
window.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.hidden = true;
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  if (/\.(tmint|lfproj|json)$/i.test(file.name)) {
    await handleImportRawText(await file.text(), file.name);
  } else if (file.type.startsWith('image/')) {
    const reader = new FileReader();
    reader.onload = () => {
      const d = store.getActiveDoc();
      const size = Math.min(d.width, d.height) * 0.55;
      store.addElement({
        type: 'image', name: file.name, src: reader.result,
        x: Math.max(1, (d.width - size) / 2), y: Math.max(1, (d.height - size) / 2),
        w: size, h: size, fit: 'contain', ditherMode: 'atkinson', threshold: 150, contrast: 15, brightness: 0
      });
    };
    reader.readAsDataURL(file);
  } else {
    showToast('Drop a .tmint template file or image', 'warn');
  }
});

// Global Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag);
  const mod = e.metaKey || e.ctrlKey;

  if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); openPrintPreviewDialog(); return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); openTmintExportDialog(); return; }
  if (mod && e.key.toLowerCase() === 't') { e.preventDefault(); openTemplateSettingsDialog(); return; }
  if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); openTmintPicker(); return; }

  if (typing) return;

  if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); store.undo(); }
  else if (mod && e.key.toLowerCase() === 'z' && e.shiftKey) { e.preventDefault(); store.redo(); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); store.redo(); }
  else if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); if (store.copySelected()) showToast('Copied selection', 'info', 1000); }
  else if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); store.pasteClipboard(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); store.duplicateSelected(); }
  else if (mod && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    store.setSelection(store.getActiveDoc().elements.filter((el) => !el.hidden).map((el) => el.id));
  } else if (mod && e.key === '0') { e.preventDefault(); canvasCtrl.fitToScreen(); }
  else if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); canvasCtrl.setZoom(store.zoom * 1.15); }
  else if (mod && e.key === '-') { e.preventDefault(); canvasCtrl.setZoom(store.zoom * 0.85); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && store.selectedIds.length) {
    e.preventDefault();
    store.deleteSelected();
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && store.selectedIds.length) {
    e.preventDefault();
    const step = e.shiftKey ? 1 : 0.1;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    store.updateElements(store.selectedIds, (el) => {
      if (el.locked) return;
      el.x = Number((el.x + dx).toFixed(2));
      el.y = Number((el.y + dy).toFixed(2));
    });
  } else if (e.key === '?') {
    openShortcutsDialog();
  }
});

// Electron Native Menu, .tmint Double-Click Association & OS Printer Discovery
if (store.desktop) {
  store.desktop.onMenuCommand((cmd) => {
    if (cmd === 'new') createBlankTab();
    else if (cmd === 'open') openTmintPicker();
    else if (cmd === 'save') openTmintExportDialog();
    else if (cmd === 'gallery') openGalleryDialog();
    else if (cmd === 'import-data') openDataStudioDialog();
    else if (cmd === 'print') openPrintPreviewDialog();
    else if (cmd === 'undo') store.undo();
    else if (cmd === 'redo') store.redo();
    else if (cmd === 'copy') store.copySelected();
    else if (cmd === 'paste') store.pasteClipboard();
    else if (cmd === 'duplicate') store.duplicateSelected();
    else if (cmd === 'delete') store.deleteSelected();
    else if (cmd === 'select-all') store.setSelection(store.getActiveDoc().elements.map((e) => e.id));
    else if (cmd === 'zoom-fit') canvasCtrl.fitToScreen();
    else if (cmd === 'zoom-in') canvasCtrl.setZoom(store.zoom * 1.15);
    else if (cmd === 'zoom-out') canvasCtrl.setZoom(store.zoom * 0.85);
    else if (cmd === 'toggle-mono') { store.previewMono = !store.previewMono; store.emit('view'); }
    else if (cmd === 'toggle-grid') { store.showGrid = !store.showGrid; store.emit('view'); }
    else if (cmd === 'template-settings') openTemplateSettingsDialog();
    else if (cmd === 'open-wizard') wizardCtrl.open();
    else if (cmd === 'open-printers') openPrinterManagerDialog({ onOpenWizard: () => wizardCtrl.open() });
    else if (cmd === 'open-memory') openMemoryManagerDialog({ onImportTmint: openTmintPicker });
    else if (cmd === 'quality-doctor') openQualityDoctorDialog();
    else if (cmd === 'about') openAboutDialog();
    else if (cmd === 'shortcuts') openShortcutsDialog();
  });

  if (store.desktop.getPlatformInfo) {
    store.desktop.getPlatformInfo().then((info) => {
      if (info?.platform) document.documentElement.dataset.platform = info.platform;
    }).catch(() => {});
  }

  if (store.desktop.onOpenTmintPath) {
    store.desktop.onOpenTmintPath(({ filePath, content }) => {
      handleImportRawText(content, filePath);
    });
  }

  if (store.setupComplete) {
    store.desktop.listPrinters().then((found) => {
      if (found?.length) {
        store.systemPrinters = found.map((p, idx) => {
          const det = detectProfileFromName(`${p.name} ${p.description || ''}`);
          return {
            id: `os-${idx}-${p.osName}`,
            osName: p.osName,
            name: p.name,
            brand: det.brand,
            language: det.language,
            dpi: det.dpi,
            maxWidthMm: det.maxWidthMm,
            connection: p.connection,
            state: p.state || 'ready',
            stateLabel: p.stateLabel || 'Installed',
            jobCount: p.jobCount || 0,
            isDefault: Boolean(p.isDefault),
            isSimulated: false
          };
        });
        store.emit('printer', { skipSave: true });
        const active = store.getActivePrinter();
        if (active && !active.isOfflinePlaceholder) store.checkLivePrinterStatus(active);
      }
    }).catch(() => {});
  }
}

// Initial Sync — Launch straight into Printer Setup -> Barcode Tag Setup wizard on fresh start!
syncChrome();
canvasCtrl.fitToScreen();
if (!store.setupComplete) {
  wizardCtrl.open();
} else {
  const active = store.getActivePrinter();
  if (active && !active.isOfflinePlaceholder) store.checkLivePrinterStatus(active);
}
