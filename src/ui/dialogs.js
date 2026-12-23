/**
 * Native accessible <dialog> modals for Tagmint — Barcode Label Print:
 * - Template Setting (with live CAD dimensional liner diagram)
 * - Printing Preview & Raw Spooler (with multi-column preview, pagination & 4× dot loupe)
 * - Print Quality Doctor ("Printed text is fuzzy?" auto-optimizer)
 * - Batch Data Studio (Excel .xlsx / .xls / .csv / TSV import + column binding)
 * - Template Gallery + Persistent Saved Templates Library
 * - .tmint Portable Template / Workspace Exporter & Importer
 * - Persistent App Memory & Performance Cache Manager
 * - Universal Printer Manager, Symbol Picker, Raw Command Viewer, About & Shortcuts
 */

import * as XLSX from 'xlsx';
import { store, showToast } from '../state/store.js';
import { UI_ICONS, LABEL_SYMBOLS } from '../data/icons.js';
import { SIZE_PRESETS, SAMPLE_BATCH_DATA, TEMPLATE_GALLERY } from '../data/presets.js';
import { PRINT_MODES, DPI_OPTIONS, ALL_SUPPORTED_BRANDS, detectProfileFromName, getPrintModeMeta } from '../engine/printerProfiles.js';
import { DITHER_MODES } from '../engine/dither.js';
import { renderThermalRowCanvas, renderLabelCanvas, renderCalibrationCanvas } from '../engine/thermalRenderer.js';
import { compilePrinterStream, generateExactPDF, downloadBlob, mapDarknessForMode } from '../engine/commandGenerators.js';
import { analyzePrintQuality, buildAutoOptimizePatch } from '../engine/qualityDoctor.js';
import { parseDelimitedText } from '../engine/variableResolver.js';
import { exportTmintPackage, saveTmintFile } from '../engine/tmintFormat.js';
import { memoryDB, hotCache } from '../state/persistence.js';
import { mmToDotsInt, formatMeasure, snapBarcodeModuleMm } from '../engine/units.js';

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Create and open a native modal <dialog> with light-dismiss fallback for Safari.
 */
function createModal({ id, title, className = '', bodyHtml, closedBy = 'any', onClose = null }) {
  document.getElementById(id)?.remove();
  const dlg = document.createElement('dialog');
  dlg.id = id;
  if (className) dlg.className = className;
  dlg.setAttribute('aria-labelledby', `${id}-title`);
  dlg.setAttribute('closedby', closedBy);
  dlg.innerHTML = `
    <div class="dlg-header">
      <div class="dlg-brand-badge">
        <img src="./tagmint-mark.svg" alt="" class="dlg-brand-leaf" />
        <h1 id="${id}-title">${esc(title)}</h1>
      </div>
      <button type="button" class="dlg-close" data-close aria-label="Close dialog">${UI_ICONS.close}</button>
    </div>
    ${bodyHtml}
  `;

  dlg.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => dlg.close('cancel'));
  });

  // Fallback light dismiss where closedby is not supported
  if (closedBy === 'any' && !('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOut = false;
    dlg.addEventListener('pointerdown', (e) => { pressedOut = outside(e); });
    dlg.addEventListener('pointerup', (e) => { if (pressedOut && outside(e)) dlg.close('backdrop'); });
  }

  dlg.addEventListener('close', () => {
    if (onClose) onClose(dlg.returnValue);
    dlg.returnValue = '';
    dlg.remove();
  });

  document.body.appendChild(dlg);
  dlg.showModal();
  return dlg;
}

/* ───────────────────────── 1. TEMPLATE SETTING ───────────────────────── */

export function openTemplateSettingsDialog() {
  const doc = store.getActiveDoc();
  const draft = {
    name: doc.name,
    width: Number(doc.width),
    height: Number(doc.height),
    columns: Number(doc.columns || 1),
    colSpacing: Number(doc.colSpacing || 0),
    rows: Number(doc.rows || 1),
    rowSpacing: Number(doc.rowSpacing || 2),
    sheetMode: doc.sheetMode || 'roll',
    cornerRadius: Number(doc.cornerRadius ?? 2),
    xOffset: Number(doc.xOffset || 0),
    yOffset: Number(doc.yOffset || 0),
    sensorType: doc.sensorType || 'gap',
    gapHeight: Number(doc.gapHeight ?? 2.5),
    tearOffOffset: Number(doc.tearOffOffset || 0),
    dpi: Number(doc.dpi || store.printSettings.dpi || 203),
    safeMargin: Number(doc.safeMargin ?? 1.5),
    unit: doc.unit || 'mm',
    mirror: Boolean(doc.mirror),
    invert: Boolean(doc.invert)
  };

  const dlg = createModal({
    id: 'dlg-template',
    title: 'Template Setting',
    bodyHtml: `
      <div class="dlg-split">
        <div class="dlg-left dlg-left-flex">
          <div class="dlg-left-scroll">
          <div class="name-row">
            <label for="tpl-name">Name:</label>
            <input id="tpl-name" class="name-input-line" type="text" value="${esc(draft.name)}" autofocus />
          </div>

          <div class="dlg-accordion">
            <details open>
              <summary>Template Setting</summary>
              <div class="acc-content">
                <div class="field-grid-2">
                  <div class="field"><label for="tpl-w">Width (mm)</label><input id="tpl-w" type="number" step="0.5" min="8" max="220" value="${draft.width}" /></div>
                  <div class="field"><label for="tpl-h">Height (mm)</label><input id="tpl-h" type="number" step="0.5" min="6" max="320" value="${draft.height}" /></div>
                </div>
                <div class="chip-row" aria-label="Quick label sizes">
                  ${SIZE_PRESETS.map((p, idx) => `<button type="button" class="chip-btn" data-preset="${idx}">${esc(p.name)}</button>`).join('')}
                </div>
                <div class="field-grid-2">
                  <div class="field"><label for="tpl-rad">Corner Radius (mm)</label><input id="tpl-rad" type="number" step="0.5" min="0" max="15" value="${draft.cornerRadius}" /></div>
                  <div class="field"><label for="tpl-unit">Ruler Unit</label>
                    <select id="tpl-unit">
                      <option value="mm" ${draft.unit === 'mm' ? 'selected' : ''}>Millimeters (mm)</option>
                      <option value="in" ${draft.unit === 'in' ? 'selected' : ''}>Inches (in)</option>
                      <option value="dots" ${draft.unit === 'dots' ? 'selected' : ''}>Printer Dots</option>
                    </select>
                  </div>
                </div>
              </div>
            </details>

            <details open>
              <summary>Column Setting</summary>
              <div class="acc-content">
                <div class="field">
                  <label for="tpl-sheet">Media Format</label>
                  <select id="tpl-sheet">
                    <option value="roll" ${draft.sheetMode === 'roll' ? 'selected' : ''}>Thermal Label Roll (Continuous Web)</option>
                    <option value="a4" ${draft.sheetMode === 'a4' ? 'selected' : ''}>A4 Sticker Sheet (210 × 297 mm)</option>
                    <option value="letter" ${draft.sheetMode === 'letter' ? 'selected' : ''}>US Letter Sheet (8.5 × 11 in)</option>
                  </select>
                </div>
                <div class="field-grid-2">
                  <div class="field"><label for="tpl-cols">Columns</label><input id="tpl-cols" type="number" step="1" min="1" max="10" value="${draft.columns}" /></div>
                  <div class="field"><label for="tpl-cgap">Col Spacing (mm)</label><input id="tpl-cgap" type="number" step="0.5" min="0" max="20" value="${draft.colSpacing}" /></div>
                  <div class="field"><label for="tpl-rows">Rows (Sheet)</label><input id="tpl-rows" type="number" step="1" min="1" max="25" value="${draft.rows}" /></div>
                  <div class="field"><label for="tpl-rgap">Row Spacing (mm)</label><input id="tpl-rgap" type="number" step="0.5" min="0" max="20" value="${draft.rowSpacing}" /></div>
                </div>
              </div>
            </details>

            <details>
              <summary>Offset</summary>
              <div class="acc-content">
                <div class="field-grid-2">
                  <div class="field"><label for="tpl-ox">X Offset (mm)</label><input id="tpl-ox" type="number" step="0.2" min="-20" max="20" value="${draft.xOffset}" /></div>
                  <div class="field"><label for="tpl-oy">Y Offset (mm)</label><input id="tpl-oy" type="number" step="0.2" min="-20" max="20" value="${draft.yOffset}" /></div>
                  <div class="field"><label for="tpl-sensor">Sensor Type</label>
                    <select id="tpl-sensor">
                      <option value="gap" ${draft.sensorType === 'gap' ? 'selected' : ''}>Die-Cut Gap</option>
                      <option value="blackmark" ${draft.sensorType === 'blackmark' ? 'selected' : ''}>Black Mark</option>
                      <option value="continuous" ${draft.sensorType === 'continuous' ? 'selected' : ''}>Continuous Roll</option>
                    </select>
                  </div>
                  <div class="field"><label for="tpl-gap">Gap / Mark Height (mm)</label><input id="tpl-gap" type="number" step="0.5" min="0" max="15" value="${draft.gapHeight}" /></div>
                </div>
                <div class="field"><label for="tpl-tear">Tear-Off Feed Offset (mm)</label><input id="tpl-tear" type="number" step="0.5" min="-15" max="15" value="${draft.tearOffOffset}" /></div>
              </div>
            </details>

            <details>
              <summary>Advanced Settings</summary>
              <div class="acc-content">
                <div class="field-grid-2">
                  <div class="field"><label for="tpl-dpi">Target Printhead DPI</label>
                    <select id="tpl-dpi">
                      ${DPI_OPTIONS.map((d) => `<option value="${d}" ${draft.dpi === d ? 'selected' : ''}>${d} DPI (${(d / 25.4).toFixed(1)} dot/mm)</option>`).join('')}
                    </select>
                  </div>
                  <div class="field"><label for="tpl-safe">Safe Margin Guide (mm)</label><input id="tpl-safe" type="number" step="0.2" min="0" max="10" value="${draft.safeMargin}" /></div>
                </div>
                <div class="field-grid-2">
                  <label class="tb-check"><input type="checkbox" id="tpl-mirror" ${draft.mirror ? 'checked' : ''} /> Mirror Horizontally</label>
                  <label class="tb-check"><input type="checkbox" id="tpl-invert" ${draft.invert ? 'checked' : ''} /> Invert Black/White</label>
                </div>
              </div>
            </details>
          </div>
          </div>

          <div class="dlg-left-sticky">
            <button type="button" class="btn btn-primary btn-block" id="tpl-save">Save</button>
          </div>
        </div>

        <div class="dlg-right">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:var(--text-secondary);">
            <span>Live Liner &amp; Die-Cut Diagram</span>
            <span class="status-mono" id="tpl-readout"></span>
          </div>
          <div class="template-preview-box" id="tpl-diagram"></div>
          <div style="font-size:11.5px;color:var(--text-muted);text-align:center;" id="tpl-web-note"></div>
        </div>
      </div>
    `
  });

  const renderDiagram = () => {
    const diagram = dlg.querySelector('#tpl-diagram');
    const readout = dlg.querySelector('#tpl-readout');
    const note = dlg.querySelector('#tpl-web-note');
    const totalW = draft.columns * draft.width + Math.max(0, draft.columns - 1) * draft.colSpacing;
    const wDots = mmToDotsInt(draft.width, draft.dpi);
    const hDots = mmToDotsInt(draft.height, draft.dpi);

    readout.textContent = `${wDots} × ${hDots} dots @ ${draft.dpi} DPI`;
    note.textContent = `Total web width: ${totalW.toFixed(1)} mm (${draft.columns} column${draft.columns > 1 ? 's' : ''}${draft.columns > 1 ? `, ${draft.colSpacing} mm gap` : ''}) • Sensor: ${draft.sensorType}`;

    const padL = 44, padT = 38, padR = 24, padB = 26;
    const showCols = Math.min(draft.columns, 4);
    const previewWmm = showCols * draft.width + Math.max(0, showCols - 1) * draft.colSpacing;
    const scale = Math.min(340 / previewWmm, 190 / draft.height);
    const lw = draft.width * scale;
    const lh = draft.height * scale;
    const gap = draft.colSpacing * scale;
    const rad = Math.min(draft.cornerRadius * scale, Math.min(lw, lh) / 3);
    const svgW = padL + previewWmm * scale + padR;
    const svgH = padT + lh + padB;

    let rects = '';
    for (let c = 0; c < showCols; c++) {
      const rx = padL + c * (lw + gap);
      rects += `<rect x="${rx}" y="${padT}" width="${lw}" height="${lh}" rx="${rad}" fill="#ffffff" stroke="#cfe6dc" stroke-width="1"/>`;
      if (c === 1 && draft.colSpacing > 0) {
        const gx1 = padL + lw;
        const gx2 = gx1 + gap;
        rects += `<line x1="${gx1}" y1="${padT - 12}" x2="${gx2}" y2="${padT - 12}" stroke="#239660" stroke-width="1"/>`;
        rects += `<text x="${(gx1 + gx2) / 2}" y="${padT - 16}" text-anchor="middle" font-size="10" fill="#239660" font-family="JetBrains Mono,monospace">${draft.colSpacing}</text>`;
      }
    }

    diagram.innerHTML = `
      <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%;max-height:300px;">
        <rect x="${padL - 4}" y="${padT - 4}" width="${previewWmm * scale + 8}" height="${lh + 8}" rx="4" fill="#dff2ec"/>
        ${rects}
        <line x1="${padL}" y1="${padT - 12}" x2="${padL + lw}" y2="${padT - 12}" stroke="#64748b" stroke-width="1"/>
        <line x1="${padL}" y1="${padT - 16}" x2="${padL}" y2="${padT - 2}" stroke="#64748b" stroke-width="0.9"/>
        <line x1="${padL + lw}" y1="${padT - 16}" x2="${padL + lw}" y2="${padT - 2}" stroke="#64748b" stroke-width="0.9"/>
        <text x="${padL + lw / 2}" y="${padT - 18}" text-anchor="middle" font-size="12" fill="#0f172a" font-family="Inter,sans-serif" font-weight="500">${draft.width} mm</text>
        <line x1="${padL - 12}" y1="${padT}" x2="${padL - 12}" y2="${padT + lh}" stroke="#64748b" stroke-width="1"/>
        <line x1="${padL - 16}" y1="${padT}" x2="${padL - 2}" y2="${padT}" stroke="#64748b" stroke-width="0.9"/>
        <line x1="${padL - 16}" y1="${padT + lh}" x2="${padL - 2}" y2="${padT + lh}" stroke="#64748b" stroke-width="0.9"/>
        <text x="${padL - 20}" y="${padT + lh / 2}" text-anchor="middle" font-size="12" fill="#0f172a" font-family="Inter,sans-serif" font-weight="500" transform="rotate(-90 ${padL - 20} ${padT + lh / 2})">${draft.height} mm</text>
      </svg>
    `;
  };

  const syncInput = (sel, key, isNum = true, isChk = false) => {
    const el = dlg.querySelector(sel);
    if (!el) return;
    el.addEventListener('input', () => {
      draft[key] = isChk ? el.checked : isNum ? Number(el.value) || 0 : el.value;
      renderDiagram();
    });
    el.addEventListener('change', () => {
      draft[key] = isChk ? el.checked : isNum ? Number(el.value) || 0 : el.value;
      renderDiagram();
    });
  };

  syncInput('#tpl-name', 'name', false);
  syncInput('#tpl-w', 'width');
  syncInput('#tpl-h', 'height');
  syncInput('#tpl-rad', 'cornerRadius');
  syncInput('#tpl-unit', 'unit', false);
  syncInput('#tpl-sheet', 'sheetMode', false);
  syncInput('#tpl-cols', 'columns');
  syncInput('#tpl-cgap', 'colSpacing');
  syncInput('#tpl-rows', 'rows');
  syncInput('#tpl-rgap', 'rowSpacing');
  syncInput('#tpl-ox', 'xOffset');
  syncInput('#tpl-oy', 'yOffset');
  syncInput('#tpl-sensor', 'sensorType', false);
  syncInput('#tpl-gap', 'gapHeight');
  syncInput('#tpl-tear', 'tearOffOffset');
  syncInput('#tpl-dpi', 'dpi');
  syncInput('#tpl-safe', 'safeMargin');
  syncInput('#tpl-mirror', 'mirror', false, true);
  syncInput('#tpl-invert', 'invert', false, true);

  dlg.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = SIZE_PRESETS[Number(btn.dataset.preset)];
      draft.width = p.width;
      draft.height = p.height;
      draft.columns = p.columns;
      draft.colSpacing = p.colSpacing;
      draft.sheetMode = p.sheetMode || 'roll';
      draft.rows = p.rows || 1;
      draft.rowSpacing = p.rowSpacing ?? 2;
      draft.cornerRadius = p.cornerRadius ?? 2;
      dlg.querySelector('#tpl-w').value = draft.width;
      dlg.querySelector('#tpl-h').value = draft.height;
      dlg.querySelector('#tpl-cols').value = draft.columns;
      dlg.querySelector('#tpl-cgap').value = draft.colSpacing;
      dlg.querySelector('#tpl-sheet').value = draft.sheetMode;
      dlg.querySelector('#tpl-rows').value = draft.rows;
      dlg.querySelector('#tpl-rgap').value = draft.rowSpacing;
      dlg.querySelector('#tpl-rad').value = draft.cornerRadius;
      renderDiagram();
    });
  });

  dlg.querySelector('#tpl-save').addEventListener('click', () => {
    if (draft.width < 8 || draft.height < 6) {
      showToast('Label width and height must be at least 8 × 6 mm', 'warn');
      return;
    }
    store.autoFitPending = true;
    store.updateDoc({ ...draft, name: draft.name.trim() || 'Untitled Label' });
    store.setPrintSettings({ dpi: draft.dpi });
    showToast(`Saved template "${draft.name || 'Untitled'}" (${draft.width}×${draft.height} mm, ${draft.columns}-up)`, 'good');
    dlg.close('save');
  });

  renderDiagram();
}

/* ───────────────────────── 2. PRINTING PREVIEW & SPOOLER ───────────────────────── */

function buildPrintJobSlots(doc, ps) {
  const cols = Math.max(1, Number(doc.columns || 1));
  const skip = Math.max(0, Math.min(cols - 1, Number(ps.skipSlots || 0)));
  const items = [];
  for (let i = 0; i < skip; i++) items.push({ skip: true });

  const hasBatch = store.dataset.rows.length > 0 && ps.batchMode !== 'single';
  if (hasBatch) {
    const start = ps.batchMode === 'range' ? Math.max(0, Number(ps.batchFrom || 1) - 1) : 0;
    const end = ps.batchMode === 'range'
      ? Math.min(store.dataset.rows.length, Number(ps.batchTo || store.dataset.rows.length))
      : store.dataset.rows.length;
    const perRowCopies = Math.max(1, Number(ps.copies || 1));
    let serial = 0;
    for (let r = start; r < end; r++) {
      for (let c = 0; c < perRowCopies; c++) {
        items.push({ row: store.dataset.rows[r], serialIndex: serial++ });
      }
    }
  } else {
    const copies = Math.max(1, Number(ps.copies || 1));
    for (let i = 0; i < copies; i++) {
      items.push({ row: store.getActivePreviewRow(), serialIndex: i });
    }
  }

  const rows = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols));
  }
  return { rows, totalLabels: items.filter((s) => !s.skip).length, cols };
}

export function openPrintPreviewDialog() {
  const doc = store.getActiveDoc();
  const printers = store.getAllPrinters();
  const activePrinter = store.getActivePrinter();
  const ps = store.printSettings;
  let pageIdx = 0;
  let loupeEnabled = false;
  let cachedRows = [];
  let statusTimer = null;
  let latestStatus = store.livePrinterStatus?.printerId === activePrinter.id ? store.livePrinterStatus : null;

  const localCfg = {
    xOffset: Number(ps.xOffset ?? doc.xOffset ?? 0),
    yOffset: Number(ps.yOffset ?? doc.yOffset ?? 0),
    width: Number(doc.width),
    height: Number(doc.height),
    colSpacing: Number(doc.colSpacing || 0),
    columns: Number(doc.columns || 1),
    copies: Number(ps.copies || 1),
    printMode: ps.printMode || activePrinter.language || 'pdf',
    dpi: Number(ps.dpi || activePrinter.dpi || doc.dpi || 203),
    darkness: Number(ps.darkness ?? 16),
    speed: Number(ps.speed ?? 4),
    mediaType: ps.mediaType || 'transfer',
    postPrint: ps.postPrint || 'tear',
    ditherMode: ps.ditherMode || 'threshold',
    threshold: Number(ps.threshold ?? 168),
    strokeBoost: Number(ps.strokeBoost ?? 0),
    zplEncoding: ps.zplEncoding || 'acs',
    rotate180: Boolean(ps.rotate180),
    callSystemPrint: Boolean(ps.callSystemPrint),
    skipSlots: Number(ps.skipSlots || 0),
    batchMode: store.dataset.rows.length ? (ps.batchMode || 'single') : 'single',
    batchFrom: Number(ps.batchFrom || 1),
    batchTo: Number(ps.batchTo || Math.max(1, store.dataset.rows.length))
  };
  let isSendingPrint = false;

  const dlg = createModal({
    id: 'dlg-print',
    title: 'Printing preview',
    className: 'dialog-wide',
    bodyHtml: `
      <div class="dlg-split" style="grid-template-columns:420px minmax(0,1fr);">
        <div class="dlg-left dlg-left-flex">
          <div class="dlg-left-scroll">
          <div class="field">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <label for="prn-select" style="font-weight:650;font-size:13px;color:var(--text);">Printer</label>
              <div style="display:flex;gap:4px;">
                <button type="button" class="layer-act" id="prn-refresh" title="Search installed OS printers">${UI_ICONS.refresh}</button>
                <button type="button" class="btn-link" id="prn-manage" style="font-size:11px;">Manage All</button>
              </div>
            </div>
            <select id="prn-select">
              ${printers.map((p) => `<option value="${esc(p.id)}" ${p.id === activePrinter.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
            </select>
            <span id="prn-conn-note" style="font-size:10.5px;color:var(--text-muted);"></span>
          </div>

          <!-- Real-Time Printer Status Analyzer -->
          <div class="live-status-panel" id="prn-live-status" aria-live="polite">
            <div class="live-status-head">
              <span class="live-status-title">
                <span class="printer-dot warn" id="prn-status-dot"></span>
                <span id="prn-status-label">Checking real-time status…</span>
              </span>
              <div style="display:flex;gap:4px;">
                <button type="button" class="btn btn-sm" id="prn-reset-buf" title="Cancel stuck jobs and reset printer buffer" style="padding:2px 7px;font-size:10.5px;">Reset</button>
                <button type="button" class="btn btn-sm" id="prn-check-status" style="padding:2px 8px;font-size:10.5px;">Re-check</button>
              </div>
            </div>
            <div class="live-status-detail" id="prn-status-detail">Analyzing printer connectivity, media, printhead, and queue…</div>
            <div class="status-chips" id="prn-status-chips"></div>
          </div>

          <div class="field-grid-2">
            <div class="field">
              <label for="prn-copies">Copies${store.dataset.rows.length ? ' (per row)' : ''}</label>
              <input id="prn-copies" type="number" min="1" max="5000" value="${localCfg.copies}" autofocus />
            </div>
            <div class="field">
              <label for="prn-skip">Skip Used Slots</label>
              <input id="prn-skip" type="number" min="0" max="${Math.max(0, localCfg.columns - 1)}" value="${localCfg.skipSlots}" />
            </div>
          </div>

          ${store.dataset.rows.length ? `
            <div class="field">
              <label for="prn-batch">Batch Data (${store.dataset.rows.length} rows loaded)</label>
              <select id="prn-batch">
                <option value="single" ${localCfg.batchMode === 'single' ? 'selected' : ''}>Current Preview Row Only</option>
                <option value="all" ${localCfg.batchMode === 'all' ? 'selected' : ''}>Print ALL ${store.dataset.rows.length} Rows</option>
                <option value="range" ${localCfg.batchMode === 'range' ? 'selected' : ''}>Row Range</option>
              </select>
            </div>
          ` : ''}

          <div class="dlg-accordion">
            <details open>
              <summary>Advanced Settings</summary>
              <div class="acc-content">
                <div class="field-grid-2">
                  <div class="field"><label for="prn-ox">X offset (mm)</label><input id="prn-ox" type="number" step="0.2" value="${localCfg.xOffset}" /></div>
                  <div class="field"><label for="prn-oy">Y offset (mm)</label><input id="prn-oy" type="number" step="0.2" value="${localCfg.yOffset}" /></div>
                  <div class="field"><label for="prn-w">Width (mm)</label><input id="prn-w" type="number" step="0.5" value="${localCfg.width}" /></div>
                  <div class="field"><label for="prn-h">Height (mm)</label><input id="prn-h" type="number" step="0.5" value="${localCfg.height}" /></div>
                  <div class="field"><label for="prn-cgap">Col Spacing (mm)</label><input id="prn-cgap" type="number" step="0.5" value="${localCfg.colSpacing}" /></div>
                  <div class="field"><label for="prn-dpi">DPI Resolution</label>
                    <select id="prn-dpi">
                      ${DPI_OPTIONS.map((d) => `<option value="${d}" ${localCfg.dpi === d ? 'selected' : ''}>${d} DPI</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div class="field">
                  <label for="prn-mode">Print Mode (Engine v2)</label>
                  <select id="prn-mode">
                    ${PRINT_MODES.map((m) => `<option value="${m.id}" ${localCfg.printMode === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}
                  </select>
                  <span id="prn-mode-desc" style="font-size:10.5px;color:var(--text-muted);"></span>
                </div>
                <div class="field" id="prn-zpl-enc-wrap" ${localCfg.printMode === 'zpl' ? '' : 'hidden'}>
                  <label for="prn-zpl-enc">ZPL II Graphic Encoding</label>
                  <select id="prn-zpl-enc">
                    <option value="acs" ${localCfg.zplEncoding !== 'raw' ? 'selected' : ''}>Verified ACS RLE (60–90% smaller, fastest)</option>
                    <option value="raw" ${localCfg.zplEncoding === 'raw' ? 'selected' : ''}>Raw Hex (Max compatibility for clone printers)</option>
                  </select>
                </div>
                <div class="field-grid-2">
                  <div class="field"><label for="prn-dark">Darkness: <strong id="lbl-dark">${localCfg.darkness}</strong></label><input id="prn-dark" type="range" min="1" max="30" value="${localCfg.darkness}" /></div>
                  <div class="field"><label for="prn-spd">Speed: <strong id="lbl-spd">${localCfg.speed} ips</strong></label><input id="prn-spd" type="range" min="1" max="12" value="${localCfg.speed}" /></div>
                </div>
                <div class="field-grid-2">
                  <div class="field"><label for="prn-media">Media Type</label>
                    <select id="prn-media">
                      <option value="transfer" ${localCfg.mediaType === 'transfer' ? 'selected' : ''}>Ribbon (Transfer)</option>
                      <option value="direct" ${localCfg.mediaType === 'direct' ? 'selected' : ''}>Direct Thermal</option>
                    </select>
                  </div>
                  <div class="field"><label for="prn-post">Post-Print</label>
                    <select id="prn-post">
                      <option value="tear" ${localCfg.postPrint === 'tear' ? 'selected' : ''}>Tear Off</option>
                      <option value="peel" ${localCfg.postPrint === 'peel' ? 'selected' : ''}>Peel Off</option>
                      <option value="cut" ${localCfg.postPrint === 'cut' ? 'selected' : ''}>Auto Cut</option>
                      <option value="rewind" ${localCfg.postPrint === 'rewind' ? 'selected' : ''}>Rewind</option>
                    </select>
                  </div>
                </div>
                <div class="field-grid-2">
                  <div class="field"><label for="prn-dither">Photo Dither</label>
                    <select id="prn-dither">
                      ${DITHER_MODES.map((m) => `<option value="${m.id}" ${localCfg.ditherMode === m.id ? 'selected' : ''}>${esc(m.name.replace(/\s*\(.*\)\s*$/, ''))}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field"><label for="prn-thresh">Text Threshold: <strong id="lbl-pth">${localCfg.threshold}</strong></label><input id="prn-thresh" type="range" min="110" max="220" value="${localCfg.threshold}" /></div>
                </div>
                <div class="field-grid-2">
                  <div class="field"><label for="prn-boost">Text Bold Boost</label>
                    <select id="prn-boost">
                      <option value="0" ${localCfg.strokeBoost === 0 ? 'selected' : ''}>0 (Exact)</option>
                      <option value="1" ${localCfg.strokeBoost === 1 ? 'selected' : ''}>+1 Dot (Text Only)</option>
                      <option value="2" ${localCfg.strokeBoost === 2 ? 'selected' : ''}>+2 Dot Heavy</option>
                    </select>
                  </div>
                  <label class="tb-check" style="margin-top:16px;"><input type="checkbox" id="prn-rot180" ${localCfg.rotate180 ? 'checked' : ''} /> Rotate 180°</label>
                </div>
                <span style="font-size:10.5px;color:var(--text-muted);">Barcodes always stay crisp 1:1 integer dots (never dithered or dilated).</span>
                <label class="tb-check"><input type="checkbox" id="prn-sys" ${localCfg.callSystemPrint ? 'checked' : ''} /> Call System Print Dialog</label>
              </div>
            </details>
          </div>
          </div>

          <div class="dlg-left-sticky">
            <div id="prn-status-alert" class="status-block-alert" hidden>
              <div id="prn-status-alert-msg"></div>
              <div class="status-block-actions">
                <button type="button" class="btn btn-sm" id="prn-alert-recheck">Re-check Status</button>
                <button type="button" class="btn btn-sm btn-danger" id="prn-alert-override">Send Anyway</button>
              </div>
            </div>
            <button type="button" class="btn btn-primary btn-block" id="prn-go" style="padding:9px 14px;font-size:13.5px;">
              ${UI_ICONS.print} Print
            </button>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
              <button type="button" class="btn btn-sm" id="prn-code">${UI_ICONS.code} View Raw</button>
              <button type="button" class="btn btn-sm" id="prn-pdf">${UI_ICONS.download} Save PDF</button>
              <button type="button" class="btn btn-sm" id="prn-cal">Test Strip</button>
            </div>
            <div style="display:flex;justify-content:flex-end;">
              <button type="button" class="btn-link" id="prn-fuzzy">Printed text is fuzzy?</button>
            </div>
          </div>
        </div>

        <div class="dlg-right">
          <div class="print-preview-meta">
            <div>
              <strong>Name:</strong> ${esc(doc.name)}<br/>
              <span id="prn-meta-size">Size: ${localCfg.width} × ${localCfg.height} mm &nbsp;&nbsp; Columns: ${localCfg.columns}</span>
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              <label class="tb-check" style="font-size:11px;">
                <input type="checkbox" id="prn-loupe-toggle" /> 4× Dot Loupe
              </label>
              <span class="pill-lang" id="prn-mode-pill">${getPrintModeMeta(localCfg.printMode).shortName}</span>
            </div>
          </div>

          <div class="print-preview-stage" id="prn-stage">
            <canvas class="print-preview-canvas" id="prn-canvas"></canvas>
          </div>

          <div class="print-pager">
            <button type="button" class="pager-btn" id="prn-prev" aria-label="Previous row">${UI_ICONS.chevLeft}</button>
            <div style="text-align:center;">
              <div id="prn-page-text" style="font-weight:600;font-size:13px;">( 1 ~ 2 ) / 2</div>
              <div id="prn-dot-info" style="font-size:11px;color:var(--text-muted);" class="status-mono"></div>
            </div>
            <button type="button" class="pager-btn" id="prn-next" aria-label="Next row">${UI_ICONS.chevRight}</button>
          </div>
        </div>
      </div>
    `
  });

  // Create dot-loupe lens element
  const loupe = document.createElement('div');
  loupe.className = 'dot-loupe';
  loupe.innerHTML = `<canvas width="140" height="140"></canvas>`;
  document.body.appendChild(loupe);
  const loupeCtx = loupe.querySelector('canvas').getContext('2d');
  dlg.addEventListener('close', () => {
    loupe.remove();
    if (statusTimer) clearInterval(statusTimer);
  });

  const statusPanelEl = dlg.querySelector('#prn-live-status');
  const statusDotEl = dlg.querySelector('#prn-status-dot');
  const statusLabelEl = dlg.querySelector('#prn-status-label');
  const statusDetailEl = dlg.querySelector('#prn-status-detail');
  const statusChipsEl = dlg.querySelector('#prn-status-chips');
  const statusAlertEl = dlg.querySelector('#prn-status-alert');
  const statusAlertMsgEl = dlg.querySelector('#prn-status-alert-msg');

  const renderStatusPanel = (st) => {
    latestStatus = st;
    if (!st) return;
    const tone = st.state === 'ready' ? 'ready' : st.state === 'error' ? 'error' : st.state === 'offline' ? 'offline' : 'warning';
    statusPanelEl.className = `live-status-panel ${tone}`;
    statusDotEl.className = `printer-dot ${st.state === 'ready' ? '' : st.state === 'warning' ? 'warn' : 'bad'}`;
    statusLabelEl.textContent = st.stateLabel || (st.state === 'ready' ? 'Ready to Print' : 'Status Unknown');
    statusDetailEl.textContent = st.details || '';

    const chips = [];
    const chk = st.checks || {};
    if (chk.network !== undefined) {
      chips.push(`<span class="status-chip ${chk.network ? 'ok' : 'bad'}">${chk.network ? '● Link OK' : '✕ Offline'}</span>`);
    }
    if (chk.headClosed !== undefined) {
      chips.push(`<span class="status-chip ${chk.headClosed ? 'ok' : 'bad'}">${chk.headClosed ? 'Head Closed' : 'Head Open!'}</span>`);
    }
    if (chk.mediaOk !== undefined) {
      chips.push(`<span class="status-chip ${chk.mediaOk ? 'ok' : 'bad'}">${chk.mediaOk ? 'Media OK' : 'Paper Out / Jam!'}</span>`);
    }
    if (chk.ribbonOk !== undefined) {
      chips.push(`<span class="status-chip ${chk.ribbonOk ? 'ok' : 'bad'}">${chk.ribbonOk ? 'Ribbon OK' : 'Ribbon Out!'}</span>`);
    }
    if (chk.paused) {
      chips.push(`<span class="status-chip warn">Paused</span>`);
    }
    if (Number(st.jobCount) > 0) {
      chips.push(`<span class="status-chip warn">${st.jobCount} queued</span>`);
    }
    if (st.latencyMs !== undefined && st.reachable) {
      chips.push(`<span class="status-chip">${st.latencyMs} ms</span>`);
    }
    statusChipsEl.innerHTML = chips.join('');

    if (st.canPrint) {
      statusAlertEl.hidden = true;
    }
  };

  let checkingStatus = false;
  const refreshLiveStatus = async (showSpinner = false) => {
    if (checkingStatus) return latestStatus;
    const printer = store.getActivePrinter();
    checkingStatus = true;
    const checkBtn = dlg.querySelector('#prn-check-status');
    if (showSpinner) {
      statusLabelEl.textContent = 'Analyzing live status…';
      statusPanelEl.className = 'live-status-panel';
      statusDotEl.className = 'printer-dot warn';
      if (checkBtn) checkBtn.disabled = true;
    }
    try {
      const st = await store.checkLivePrinterStatus(printer);
      renderStatusPanel(st);
      return st;
    } finally {
      checkingStatus = false;
      if (checkBtn) checkBtn.disabled = false;
    }
  };

  dlg.querySelector('#prn-check-status').addEventListener('click', () => refreshLiveStatus(true));
  dlg.querySelector('#prn-reset-buf').addEventListener('click', async () => {
    const printer = store.getActivePrinter();
    if (printer.isOfflinePlaceholder) {
      showToast('Select a real USB or LAN printer to reset its buffer', 'info');
      return;
    }
    if (!store.desktop?.resetPrinterBuffer) {
      showToast('Printer buffer reset runs inside the macOS & Windows Tagmint desktop app.', 'info');
      return;
    }
    const btn = dlg.querySelector('#prn-reset-buf');
    btn.disabled = true;
    btn.textContent = 'Resetting…';
    try {
      await store.desktop.resetPrinterBuffer({
        host: printer.host || null,
        port: printer.port || 9100,
        printerName: printer.osName || printer.name,
        language: localCfg.printMode || printer.language || 'zpl'
      });
      showToast(`Cleared queue & reset buffer on ${printer.name}`, 'good', 3400);
      setTimeout(() => refreshLiveStatus(true), 450);
    } catch (err) {
      showToast(`Reset failed: ${err.message}`, 'bad', 3800);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Reset';
    }
  });
  dlg.querySelector('#prn-alert-recheck').addEventListener('click', async () => {
    const st = await refreshLiveStatus(true);
    if (st?.canPrint) showToast('Printer is now Ready to Print!', 'good');
  });

  if (latestStatus) renderStatusPanel(latestStatus);
  refreshLiveStatus(true);
  if (store.isElectron) {
    statusTimer = setInterval(() => {
      if (isSendingPrint) return;
      const p = store.getActivePrinter();
      if (p && !p.isOfflinePlaceholder) refreshLiveStatus(false);
    }, 3000);
  }

  const canvasEl = dlg.querySelector('#prn-canvas');
  const stageEl = dlg.querySelector('#prn-stage');

  canvasEl.addEventListener('pointermove', (e) => {
    if (!loupeEnabled || !cachedRows[pageIdx]) return;
    const rect = canvasEl.getBoundingClientRect();
    const src = cachedRows[pageIdx].canvas;
    const sx = ((e.clientX - rect.left) / rect.width) * src.width;
    const sy = ((e.clientY - rect.top) / rect.height) * src.height;
    loupe.style.display = 'block';
    loupe.style.left = `${e.clientX + 18}px`;
    loupe.style.top = `${e.clientY - 70}px`;
    loupeCtx.imageSmoothingEnabled = false;
    loupeCtx.fillStyle = '#fff';
    loupeCtx.fillRect(0, 0, 140, 140);
    const crop = 35; // 4× magnification of raw printer dots
    loupeCtx.drawImage(src, sx - crop / 2, sy - crop / 2, crop, crop, 0, 0, 140, 140);
  });
  canvasEl.addEventListener('pointerleave', () => { loupe.style.display = 'none'; });
  dlg.querySelector('#prn-loupe-toggle').addEventListener('change', (e) => {
    loupeEnabled = e.target.checked;
    if (!loupeEnabled) loupe.style.display = 'none';
  });

  const updateMeta = () => {
    const printer = store.getActivePrinter();
    const modeMeta = getPrintModeMeta(localCfg.printMode);
    const darkInfo = mapDarknessForMode(localCfg.darkness, localCfg.printMode);
    dlg.querySelector('#prn-mode-desc').textContent = modeMeta.desc;
    dlg.querySelector('#prn-mode-pill').textContent = modeMeta.shortName;
    const zplWrap = dlg.querySelector('#prn-zpl-enc-wrap');
    if (zplWrap) zplWrap.hidden = localCfg.printMode !== 'zpl';
    dlg.querySelector('#prn-conn-note').textContent = printer.isOfflinePlaceholder
      ? 'Offline Mode — exports exact-mm PDF, PNG, or raw thermal file.'
      : `${printer.connection || 'USB / Driver'}${printer.host ? ` • Real-time TCP:${printer.port || 9100} telemetry` : ' • Real-time OS queue telemetry'}`;
    dlg.querySelector('#prn-meta-size').textContent = `Size: ${localCfg.width} × ${localCfg.height} mm   Columns: ${localCfg.columns}`;
    dlg.querySelector('#lbl-dark').textContent = darkInfo.max !== 30
      ? `${darkInfo.value}/${darkInfo.max} (${darkInfo.label})`
      : `${darkInfo.value}/30 (~SD${String(darkInfo.value).padStart(2, '0')})`;
    dlg.querySelector('#lbl-spd').textContent = `${localCfg.speed} ips`;
    dlg.querySelector('#lbl-pth').textContent = localCfg.threshold;
  };

  const renderPreview = async () => {
    updateMeta();
    const job = buildPrintJobSlots(doc, localCfg);
    if (pageIdx >= job.rows.length) pageIdx = Math.max(0, job.rows.length - 1);

    // Render all rows (cached up to 30 for instant snappy previews)
    const maxPreview = Math.min(job.rows.length, 30);
    cachedRows = [];
    for (let i = 0; i < maxPreview; i++) {
      const r = await renderThermalRowCanvas(doc, job.rows[i], localCfg);
      cachedRows.push(r);
    }

    const activeRow = cachedRows[pageIdx];
    if (!activeRow) return;
    canvasEl.width = activeRow.width;
    canvasEl.height = activeRow.height;
    const ctx = canvasEl.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#f1f3f5';
    ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);

    // Draw individual white rounded labels over subtle backing so preview mimics physical 2-up roll!
    const dpmm = localCfg.dpi / 25.4;
    const slots = job.rows[pageIdx];
    const tmp = document.createElement('canvas');
    tmp.width = activeRow.width;
    tmp.height = activeRow.height;
    tmp.getContext('2d').drawImage(activeRow.canvas, 0, 0);

    for (let c = 0; c < job.cols; c++) {
      const x = Math.round(c * (localCfg.width + localCfg.colSpacing) * dpmm);
      const w = Math.round(localCfg.width * dpmm);
      const h = Math.round(localCfg.height * dpmm);
      const rad = Math.min((doc.cornerRadius || 0) * dpmm, 20);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, 0, w, h, rad);
      ctx.clip();
      if (slots[c]?.skip) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x, 0, w, h);
      } else if (slots[c]) {
        ctx.drawImage(tmp, x, 0, w, h, x, 0, w, h);
      } else {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(x, 0, w, h);
      }
      ctx.restore();
    }

    const startNum = pageIdx * job.cols + 1;
    const endNum = Math.min(job.totalLabels + localCfg.skipSlots, startNum + job.cols - 1);
    dlg.querySelector('#prn-page-text').textContent = `( ${startNum} ~ ${endNum} ) / ${job.totalLabels}`;
    dlg.querySelector('#prn-dot-info').textContent = `${activeRow.width}×${activeRow.height} dots @ ${localCfg.dpi} DPI • ${job.rows.length} row${job.rows.length > 1 ? 's' : ''}`;
    dlg.querySelector('#prn-prev').disabled = pageIdx <= 0;
    dlg.querySelector('#prn-next').disabled = pageIdx >= cachedRows.length - 1;

    store.setPrintSettings({ ...localCfg });
  };

  const renderAllRowsForOutput = async () => {
    const job = buildPrintJobSlots(doc, localCfg);
    const all = [];
    for (let i = 0; i < job.rows.length; i++) {
      all.push(await renderThermalRowCanvas(doc, job.rows[i], localCfg));
    }
    return { all, job };
  };

  // Wire controls
  dlg.querySelector('#prn-select').addEventListener('change', (e) => {
    store.setActivePrinter(e.target.value);
    const p = store.getActivePrinter();
    localCfg.dpi = p.dpi || localCfg.dpi;
    localCfg.printMode = p.language || localCfg.printMode;
    localCfg.darkness = p.darkness ?? localCfg.darkness;
    localCfg.speed = p.speed ?? localCfg.speed;
    dlg.querySelector('#prn-dpi').value = localCfg.dpi;
    dlg.querySelector('#prn-mode').value = localCfg.printMode;
    dlg.querySelector('#prn-dark').value = localCfg.darkness;
    dlg.querySelector('#prn-spd').value = localCfg.speed;
    statusAlertEl.hidden = true;
    refreshLiveStatus(true);
    renderPreview();
  });

  const bindPrn = (sel, key, parse = Number) => {
    const el = dlg.querySelector(sel);
    if (!el) return;
    el.addEventListener('change', () => {
      localCfg[key] = parse === 'bool' ? el.checked : parse === 'str' ? el.value : parse(el.value);
      renderPreview();
    });
  };
  bindPrn('#prn-copies', 'copies', (v) => Math.max(1, Number(v) || 1));
  bindPrn('#prn-skip', 'skipSlots', (v) => Math.max(0, Number(v) || 0));
  bindPrn('#prn-batch', 'batchMode', 'str');
  bindPrn('#prn-ox', 'xOffset');
  bindPrn('#prn-oy', 'yOffset');
  bindPrn('#prn-w', 'width');
  bindPrn('#prn-h', 'height');
  bindPrn('#prn-cgap', 'colSpacing');
  bindPrn('#prn-dpi', 'dpi');
  bindPrn('#prn-mode', 'printMode', 'str');
  bindPrn('#prn-zpl-enc', 'zplEncoding', 'str');
  bindPrn('#prn-dark', 'darkness');
  bindPrn('#prn-spd', 'speed');
  bindPrn('#prn-media', 'mediaType', 'str');
  bindPrn('#prn-post', 'postPrint', 'str');
  bindPrn('#prn-dither', 'ditherMode', 'str');
  bindPrn('#prn-thresh', 'threshold');
  bindPrn('#prn-boost', 'strokeBoost');
  bindPrn('#prn-rot180', 'rotate180', 'bool');
  bindPrn('#prn-sys', 'callSystemPrint', 'bool');

  dlg.querySelector('#prn-prev').addEventListener('click', () => { if (pageIdx > 0) { pageIdx--; renderPreview(); } });
  dlg.querySelector('#prn-next').addEventListener('click', () => { if (pageIdx < cachedRows.length - 1) { pageIdx++; renderPreview(); } });

  dlg.querySelector('#prn-refresh').addEventListener('click', async () => {
    if (store.desktop?.listPrinters) {
      const found = await store.desktop.listPrinters();
      store.systemPrinters = (found || []).map((p, idx) => {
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
          stateLabel: p.stateLabel || 'Ready',
          jobCount: p.jobCount || 0,
          isDefault: Boolean(p.isDefault),
          isSimulated: false
        };
      });
      store.emit('printer');
      dlg.close('refresh');
      openPrintPreviewDialog();
      showToast(`Found ${found.length} installed printer(s)`, 'good');
    } else {
      showToast('USB/OS printer auto-discovery runs inside the macOS & Windows Tagmint desktop app.', 'info', 3400);
    }
  });

  dlg.querySelector('#prn-manage').addEventListener('click', () => {
    dlg.close();
    openPrinterManagerDialog();
  });

  dlg.querySelector('#prn-fuzzy').addEventListener('click', () => {
    openQualityDoctorDialog();
  });

  dlg.querySelector('#prn-code').addEventListener('click', async () => {
    const { all } = await renderAllRowsForOutput();
    const lang = ['zpl', 'tspl', 'epl', 'ezpl', 'escpos', 'sbpl', 'dpl', 'cpcl'].includes(localCfg.printMode) ? localCfg.printMode : 'zpl';
    const pkg = compilePrinterStream(lang, all, {
      dpi: localCfg.dpi,
      webWidthMm: all[0]?.webWidthMm || localCfg.width,
      labelHeightMm: localCfg.height,
      gapMm: doc.gapHeight || 2,
      sensorType: doc.sensorType || 'gap',
      darkness: localCfg.darkness,
      speed: localCfg.speed,
      mediaType: localCfg.mediaType,
      postPrint: localCfg.postPrint,
      xOffsetMm: localCfg.xOffset,
      yOffsetMm: localCfg.yOffset,
      zplEncoding: localCfg.zplEncoding
    });
    openCodeViewerDialog(lang.toUpperCase(), pkg, `${doc.name.replace(/\s+/g, '_')}.${pkg.ext}`);
  });

  dlg.querySelector('#prn-pdf').addEventListener('click', async () => {
    const { all } = await renderAllRowsForOutput();
    const pdf = generateExactPDF(all, {
      webWidthMm: all[0]?.webWidthMm || localCfg.width,
      labelHeightMm: localCfg.height,
      sheetMode: doc.sheetMode || 'roll',
      rowsPerSheet: doc.rows || 8,
      rowSpacingMm: doc.rowSpacing || 0
    });
    pdf.save(`${doc.name.replace(/\s+/g, '_')}.pdf`);
    showToast(`Saved exact-size ${all.length}-page crisp PDF`, 'good');
  });

  dlg.querySelector('#prn-cal').addEventListener('click', async () => {
    const cal = await renderCalibrationCanvas(doc, localCfg);
    const lang = ['zpl', 'tspl', 'epl', 'ezpl', 'escpos', 'sbpl', 'dpl', 'cpcl'].includes(localCfg.printMode) ? localCfg.printMode : 'zpl';
    const pkg = compilePrinterStream(lang, [cal], { dpi: localCfg.dpi, webWidthMm: cal.webWidthMm, labelHeightMm: localCfg.height, darkness: localCfg.darkness, speed: localCfg.speed, postPrint: localCfg.postPrint, zplEncoding: localCfg.zplEncoding });
    downloadBlob(pkg.bytes, `calibration_${localCfg.dpi}dpi.${pkg.ext}`, pkg.mime);
    showToast(`Downloaded ${lang.toUpperCase()} calibration test strip (${localCfg.dpi} DPI)`, 'good');
  });

  const executePrint = async (bypassStatusGate = false) => {
    const printer = store.getActivePrinter();
    const goBtn = dlg.querySelector('#prn-go');
    const isFileExport = !localCfg.callSystemPrint && (localCfg.printMode === 'pdf' || localCfg.printMode === 'png');

    // Mandatory Real-Time Printer Status Check before dispatching any physical job
    if (!bypassStatusGate && !isFileExport && !printer.isOfflinePlaceholder && store.isElectron && (printer.host || printer.osName)) {
      const origHtml = goBtn.innerHTML;
      goBtn.disabled = true;
      goBtn.textContent = 'Analyzing printer status…';
      let st;
      try {
        st = await store.checkLivePrinterStatus(printer);
        renderStatusPanel(st);
      } finally {
        goBtn.disabled = false;
        goBtn.innerHTML = origHtml;
      }

      if (!st || !st.canPrint || st.state === 'offline' || st.state === 'error') {
        statusAlertMsgEl.innerHTML = `<strong>Print paused — ${esc(st?.stateLabel || 'Printer Not Ready')}</strong><br/>${esc(st?.details || 'Resolve the printer issue above and re-check, or click Send Anyway to override.')}`;
        statusAlertEl.hidden = false;
        showToast(`Blocked print: ${st?.stateLabel || 'Printer offline / faulted'}`, 'bad', 4200);
        return;
      }
    }

    statusAlertEl.hidden = true;
    const { all, job } = await renderAllRowsForOutput();

    // System print path (Brother / Dymo / Laser / Inkjet / macOS+Windows OS dialog)
    if (localCfg.callSystemPrint || localCfg.printMode === 'system') {
      triggerExactBrowserPrint(all, localCfg);
      return;
    }

    if (localCfg.printMode === 'pdf') {
      const pdf = generateExactPDF(all, {
        webWidthMm: all[0]?.webWidthMm || localCfg.width,
        labelHeightMm: localCfg.height,
        sheetMode: doc.sheetMode || 'roll',
        rowsPerSheet: doc.rows || 8,
        rowSpacingMm: doc.rowSpacing || 0
      });
      pdf.save(`${doc.name.replace(/\s+/g, '_')}.pdf`);
      showToast(`Exported crisp exact-mm PDF (${job.totalLabels} label${job.totalLabels > 1 ? 's' : ''})`, 'good');
      return;
    }

    if (localCfg.printMode === 'png') {
      all[0].canvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, `${doc.name.replace(/\s+/g, '_')}_${localCfg.dpi}dpi.png`, 'image/png');
      });
      showToast(`Exported lossless 1-bit PNG (${all[0].width}×${all[0].height} px)`, 'good');
      return;
    }

    // Native thermal stream v2 (ZPL II / TSPL2 / EPL2 / EZPL / ESC/POS / SBPL / DPL / CPCL)
    const pkg = compilePrinterStream(localCfg.printMode, all, {
      dpi: localCfg.dpi,
      webWidthMm: all[0]?.webWidthMm || localCfg.width,
      labelHeightMm: localCfg.height,
      gapMm: doc.gapHeight || 2,
      sensorType: doc.sensorType || 'gap',
      darkness: localCfg.darkness,
      speed: localCfg.speed,
      mediaType: localCfg.mediaType,
      postPrint: localCfg.postPrint,
      xOffsetMm: localCfg.xOffset,
      yOffsetMm: localCfg.yOffset,
      zplEncoding: localCfg.zplEncoding
    });

    if (store.desktop?.sendRawPrint && (printer.host || printer.osName)) {
      const origHtml = goBtn.innerHTML;
      isSendingPrint = true;
      goBtn.disabled = true;
      goBtn.textContent = 'Sending safely…';
      try {
        const res = await store.desktop.sendRawPrint({
          host: printer.host,
          port: printer.port || 9100,
          printerName: printer.osName,
          data: pkg.bytes
        });
        showToast(`Sent ${res.bytesSent} raw ${localCfg.printMode.toUpperCase()} bytes to ${res.target}!`, 'good', 3500);
        store.recordPrintJob({ templateName: doc.name, printerName: printer.name, mode: localCfg.printMode, dpi: localCfg.dpi, labels: job.totalLabels, bytes: res.bytesSent });
        dlg.close('printed');
      } catch (err) {
        showToast(`Print failed: ${err.message}`, 'bad', 4500);
      } finally {
        isSendingPrint = false;
        goBtn.disabled = false;
        goBtn.innerHTML = origHtml;
      }
      return;
    }

    // Browser preview / Offline fallback: download ready-to-print raw thermal command file
    downloadBlob(pkg.bytes, `${doc.name.replace(/\s+/g, '_')}_${localCfg.dpi}dpi.${pkg.ext}`, pkg.mime);
    showToast(`Downloaded razor-sharp ${localCfg.printMode.toUpperCase()} job (${pkg.bytes.length} bytes, ${job.totalLabels} labels)`, 'good', 3600);
    store.recordPrintJob({ templateName: doc.name, printerName: printer.name, mode: localCfg.printMode, dpi: localCfg.dpi, labels: job.totalLabels, bytes: pkg.bytes.length });
  };

  dlg.querySelector('#prn-go').addEventListener('click', () => executePrint(false));
  dlg.querySelector('#prn-alert-override').addEventListener('click', () => executePrint(true));

  renderPreview();
}

function triggerExactBrowserPrint(renderedRows, cfg) {
  let mount = document.getElementById('print-mount');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'print-mount';
    document.body.appendChild(mount);
  }
  const webW = renderedRows[0]?.webWidthMm || cfg.width;
  const webH = cfg.height;

  // Inject dynamic exact @page rule so browser/OS driver does NOT shrink or add margins
  let styleEl = document.getElementById('dynamic-page-style');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamic-page-style';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@page { size: ${webW}mm ${webH}mm; margin: 0; }`;

  mount.innerHTML = renderedRows.map((row) => `
    <div class="print-sheet-page" style="width:${webW}mm;height:${webH}mm;">
      <img src="${row.canvas.toDataURL('image/png')}" style="width:${webW}mm;height:${webH}mm;" alt="Label print page" />
    </div>
  `).join('');
  window.print();
}

/* ───────────────────────── 3. PRINT QUALITY DOCTOR ───────────────────────── */

export function openQualityDoctorDialog() {
  const doc = store.getActiveDoc();
  const printer = store.getActivePrinter();
  const report = analyzePrintQuality({
    template: doc,
    printer,
    printSettings: store.printSettings,
    sampleRow: store.getActivePreviewRow()
  });

  const dlg = createModal({
    id: 'dlg-doctor',
    title: 'Print Quality & Sharpness Doctor',
    className: 'dialog-narrow',
    bodyHtml: `
      <div class="dlg-body">
        <div class="sharpness-card ${report.grade.tone}" style="padding:14px 16px;">
          <div class="sharpness-row" style="font-size:14px;">
            <span>${esc(report.grade.label)}</span>
            <span class="sharpness-score" style="font-size:18px;">${report.score} / 100</span>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);">
            Target Printer: <strong>${esc(printer.name)}</strong> • Mode: <strong>${report.modeId.toUpperCase()}</strong> • Resolution: <strong>${report.dpi} DPI</strong>
          </div>
        </div>

        ${report.issues.length === 0 ? `
          <div class="doctor-issue" style="background:var(--good-soft);border-color:#a7f3d0;">
            <div class="doctor-issue-head">All sharpness checks passed!</div>
            <p>Your template matches the printhead DPI, uses integer dot-aligned barcodes, and outputs crisp 1-bit dots with zero anti-aliasing blur.</p>
          </div>
        ` : report.issues.map((issue) => `
          <div class="doctor-issue ${issue.severity}">
            <div class="doctor-issue-head">
              <span>${esc(issue.title)}</span>
              ${issue.fixKey ? `<button type="button" class="btn btn-sm" data-fix="${esc(issue.fixKey)}">${esc(issue.fixLabel)}</button>` : ''}
            </div>
            <p>${esc(issue.detail)}</p>
          </div>
        `).join('')}

        <div class="doctor-issue">
          <div class="doctor-issue-head">Why was text fuzzy in OpenLabel+ / PDF Beta?</div>
          <p>Sending anti-aliased PDF pages forces the thermal driver to convert gray edge pixels to jagged dots. Using <strong>Native ZPL II / TSPL2 / EPL2</strong> with <strong>exact DPI match</strong> and <strong>Ultra Sharp Threshold</strong> produces factory-grade crispness on Zebra, TSC, TVS, Xprinter, Godex, and Honeywell printers.</p>
        </div>

        <div class="doctor-issue">
          <div class="doctor-issue-head">Hardware Checklist</div>
          <p>• Match media setting: <strong>Thermal Transfer (Ribbon)</strong> for coated paper/polyester vs <strong>Direct Thermal</strong>.<br/>• Lower print speed to <strong>3–4 ips</strong> for razor-sharp small fonts like <em>(Incl. of All Taxes)</em>.<br/>• Clean the printhead gently with 99% isopropyl alcohol if streaks or pale spots appear.</p>
        </div>
      </div>
      <div class="dlg-footer">
        <button type="button" class="btn" data-close>Close</button>
        <button type="button" class="btn btn-primary" id="doc-auto-fix">${UI_ICONS.sparkles} Auto-Optimize for Sharpest Print</button>
      </div>
    `
  });

  dlg.querySelector('#doc-auto-fix').addEventListener('click', () => {
    const patch = buildAutoOptimizePatch({ template: doc, printer, printSettings: store.printSettings });
    store.updateDoc(patch.templatePatch);
    store.setPrintSettings(patch.printSettingsPatch);
    showToast(`Optimized to ${patch.printSettingsPatch.dpi} DPI • ${patch.printSettingsPatch.printMode.toUpperCase()} • Dot-Aligned`, 'good', 3200);
    dlg.close();
    openQualityDoctorDialog();
  });

  dlg.querySelectorAll('[data-fix]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.fix;
      if (key === 'switch-native-mode') {
        store.setPrintSettings({ printMode: printer.isOfflinePlaceholder ? 'zpl' : printer.language });
      } else if (key === 'sync-dpi') {
        store.updateDoc({ dpi: printer.dpi });
        store.setPrintSettings({ dpi: printer.dpi });
      } else if (key === 'optimize-text-threshold') {
        store.setPrintSettings({ ditherMode: 'threshold', threshold: 168, strokeBoost: printer.dpi <= 203 ? 1 : 0 });
      } else if (key === 'snap-all-dots' || key.startsWith('snap-barcode-')) {
        const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
        const nextEls = doc.elements.map((el) => {
          if (el.type === 'barcode') {
            const s = snapBarcodeModuleMm(Number(el.moduleWidth || 0.25), dpi, 2);
            return { ...el, moduleWidth: Number(s.mm.toFixed(4)), dotSnapped: true };
          }
          return el;
        });
        store.updateDoc({ elements: nextEls });
      }
      showToast('Applied print sharpness fix', 'good');
      dlg.close();
      openQualityDoctorDialog();
    });
  });
}

/* ───────────────────────── 4. BATCH EXCEL / CSV STUDIO ───────────────────────── */

export function openDataStudioDialog() {
  const ds = store.dataset;

  const dlg = createModal({
    id: 'dlg-data',
    title: 'Excel / CSV Batch Data Import',
    bodyHtml: `
      <div class="dlg-body">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
          <div style="display:flex;gap:8px;align-items:center;">
            <label class="btn btn-primary" for="data-file-input">${UI_ICONS.upload} Choose .xlsx / .xls / .csv</label>
            <input id="data-file-input" type="file" accept=".xlsx,.xls,.csv,.tsv,.txt" hidden />
            <button type="button" class="btn" id="data-load-sample">Load PBMC Sample (5 rows)</button>
            ${ds.rows.length ? `<button type="button" class="btn btn-danger" id="data-clear">Clear</button>` : ''}
          </div>
          <span style="font-size:12px;color:var(--text-muted);">${ds.fileName ? `Active: <strong>${esc(ds.fileName)}</strong> (${ds.rows.length} rows)` : 'No dataset loaded'}</span>
        </div>

        <div class="field">
          <label for="data-paste">Or paste directly from Excel / Google Sheets (header row + data rows)</label>
          <textarea id="data-paste" rows="3" placeholder="PRODUCT,BARCODE,MRP,QTY&#10;DOKRA GANESH,1042600102239,3310.00,12"></textarea>
          <div style="display:flex;justify-content:flex-end;margin-top:4px;">
            <button type="button" class="btn btn-sm" id="data-parse-paste">Parse Pasted Data</button>
          </div>
        </div>

        <div id="data-preview-area">
          ${ds.rows.length ? `
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span style="font-weight:600;font-size:12px;">Preview (${ds.columns.length} columns × ${ds.rows.length} rows)</span>
              <button type="button" class="btn btn-sm" id="data-auto-bind">${UI_ICONS.sparkles} Smart-Bind PBMC Columns</button>
            </div>
            <div class="data-table-wrap">
              <table class="data-table">
                <thead><tr><th>#</th>${ds.columns.map((c) => `<th>{{${esc(c)}}}</th>`).join('')}</tr></thead>
                <tbody>
                  ${ds.rows.slice(0, 50).map((r, i) => `<tr><td>${i + 1}</td>${ds.columns.map((c) => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}
                </tbody>
              </table>
            </div>
          ` : `<div class="empty-state-tip" style="border:1px dashed var(--border-strong);border-radius:8px;padding:22px;">Import an Excel spreadsheet or CSV file to batch-print hundreds of unique barcodes, MRPs, product names, and expiry dates in one click.</div>`}
        </div>
      </div>
      <div class="dlg-footer">
        <button type="button" class="btn" data-close>Close</button>
        ${ds.rows.length ? `<button type="button" class="btn btn-primary" id="data-print-all">${UI_ICONS.print} Open Batch Print Preview</button>` : ''}
      </div>
    `
  });

  dlg.querySelector('#data-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const ext = file.name.split('.').pop().toLowerCase();
      if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
        const text = await file.text();
        const parsed = parseDelimitedText(text);
        if (!parsed.rows.length) throw new Error('No rows found');
        store.setDataset({ fileName: file.name, ...parsed });
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json(sheet, { defval: '' });
        if (!json.length) throw new Error('Worksheet is empty');
        const columns = Object.keys(json[0]);
        store.setDataset({ fileName: file.name, columns, rows: json });
      }
      showToast(`Imported ${store.dataset.rows.length} rows from ${file.name}`, 'good');
      dlg.close();
      openDataStudioDialog();
    } catch (err) {
      showToast(`Import failed: ${err.message}`, 'bad');
    }
  });

  dlg.querySelector('#data-load-sample').addEventListener('click', () => {
    store.setDataset(JSON.parse(JSON.stringify(SAMPLE_BATCH_DATA)));
    showToast('Loaded 5 sample PBMC inventory rows', 'good');
    dlg.close();
    openDataStudioDialog();
  });

  dlg.querySelector('#data-parse-paste').addEventListener('click', () => {
    const text = dlg.querySelector('#data-paste').value;
    const parsed = parseDelimitedText(text);
    if (!parsed.rows.length) {
      showToast('Paste a header row plus at least one data row', 'warn');
      return;
    }
    store.setDataset({ fileName: 'pasted-table.csv', ...parsed });
    showToast(`Parsed ${parsed.rows.length} pasted rows`, 'good');
    dlg.close();
    openDataStudioDialog();
  });

  dlg.querySelector('#data-clear')?.addEventListener('click', () => {
    store.setDataset({ fileName: '', columns: [], rows: [] });
    dlg.close();
    openDataStudioDialog();
  });

  dlg.querySelector('#data-auto-bind')?.addEventListener('click', () => {
    const doc = store.getActiveDoc();
    const map = {
      'pbmc-org': 'ORG',
      'pbmc-prod': 'PRODUCT',
      'pbmc-var': 'VARIANT',
      'pbmc-barcode': 'BARCODE',
      'pbmc-mrp': 'MRP',
      'pbmc-tax': 'TAX_NOTE',
      'pbmc-qty': 'QTY'
    };
    const nextEls = doc.elements.map((el) => {
      const col = map[el.id];
      if (!col || !store.dataset.columns.includes(col)) return el;
      if (el.id === 'pbmc-mrp') return { ...el, text: `MRP : {{${col}}}` };
      if (el.type === 'barcode') return { ...el, data: `{{${col}}}`, bindColumn: col };
      return { ...el, text: `{{${col}}}` };
    });
    store.updateDoc({ elements: nextEls });
    store.setPrintSettings({ batchMode: 'all' });
    showToast('Bound PBMC template fields to spreadsheet columns!', 'good');
  });

  dlg.querySelector('#data-print-all')?.addEventListener('click', () => {
    store.setPrintSettings({ batchMode: 'all' });
    dlg.close();
    openPrintPreviewDialog();
  });
}

/* ───────────────────────── 5. TEMPLATE GALLERY ───────────────────────── */

export function openGalleryDialog() {
  const savedLib = store.library || [];
  const dlg = createModal({
    id: 'dlg-gallery',
    title: 'Template Gallery & Saved Library',
    bodyHtml: `
      <div class="dlg-body">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:var(--accent-soft);border:1px solid var(--accent-border);border-radius:10px;">
          <div style="font-size:12px;">
            <strong>Save current label to Tagmint Memory</strong> — instant 1-click reuse across restarts.
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm" id="gal-export-tmint">Export .tmint</button>
            <button type="button" class="btn btn-primary btn-sm" id="gal-save-lib">Save Current</button>
          </div>
        </div>

        ${savedLib.length ? `
          <div>
            <div class="gallery-section-title">Saved in App Memory (${savedLib.length})</div>
            <div class="gallery-grid" id="saved-lib-grid">
              ${savedLib.map((item) => `
                <div class="gallery-card" style="cursor:default;">
                  <div class="gallery-thumb" id="lib-thumb-${esc(item.id)}"></div>
                  <div class="gallery-card-title">${esc(item.name)}</div>
                  <div class="gallery-card-meta">${item.width}×${item.height} mm • ${item.columns || 1}-up • ${item.dpi} DPI</div>
                  <div style="display:flex;gap:5px;margin-top:auto;">
                    <button type="button" class="btn btn-primary btn-sm" data-open-lib="${esc(item.id)}" style="flex:1;">Open</button>
                    <button type="button" class="btn btn-sm" data-exp-lib="${esc(item.id)}" title="Export as .tmint">.tmint</button>
                    <button type="button" class="btn btn-sm btn-danger" data-del-lib="${esc(item.id)}" title="Remove">✕</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div>
          <div class="gallery-section-title">Built-In Presets (${TEMPLATE_GALLERY.length})</div>
          <div class="gallery-grid" id="gallery-grid">
            ${TEMPLATE_GALLERY.map((g, idx) => {
              const tpl = g.factory();
              return `
                <button type="button" class="gallery-card" data-gal="${idx}">
                  <div class="gallery-thumb" id="gal-thumb-${idx}"></div>
                  <div class="gallery-card-title">${esc(tpl.name)}</div>
                  <div class="gallery-card-meta">${tpl.width}×${tpl.height} mm • ${tpl.columns || 1}-up • ${tpl.dpi} DPI</div>
                  <div style="font-size:11.5px;color:var(--text-secondary);">${esc(g.desc)}</div>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `
  });

  dlg.querySelector('#gal-save-lib')?.addEventListener('click', async () => {
    const saved = await store.saveActiveToLibrary();
    showToast(`Saved "${saved.name}" to persistent Tagmint memory`, 'good');
    dlg.close();
    openGalleryDialog();
  });

  dlg.querySelector('#gal-export-tmint')?.addEventListener('click', () => {
    dlg.close();
    openTmintExportDialog();
  });

  savedLib.forEach(async (item) => {
    const holder = dlg.querySelector(`#lib-thumb-${CSS.escape(item.id)}`);
    if (!holder || !item.doc) return;
    const c = await renderLabelCanvas(item.doc, { dpi: 152, clipRounded: true });
    holder.appendChild(c);
  });

  dlg.querySelectorAll('[data-open-lib]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = savedLib.find((x) => x.id === btn.dataset.openLib);
      if (item?.doc) {
        store.addDoc(item.doc);
        showToast(`Opened "${item.name}" from App Memory`, 'good');
        dlg.close();
      }
    });
  });

  dlg.querySelectorAll('[data-exp-lib]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const item = savedLib.find((x) => x.id === btn.dataset.expLib);
      if (!item?.doc) return;
      const pkg = await exportTmintPackage({ templates: [item.doc], name: item.name, printSettings: store.printSettings, printerProfile: store.getActivePrinter() });
      await saveTmintFile(pkg, store.desktop);
      showToast(`Exported ${pkg.filename}`, 'good');
    });
  });

  dlg.querySelectorAll('[data-del-lib]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await store.deleteFromLibrary(btn.dataset.delLib);
      dlg.close();
      openGalleryDialog();
    });
  });

  TEMPLATE_GALLERY.forEach(async (g, idx) => {
    const holder = dlg.querySelector(`#gal-thumb-${idx}`);
    if (!holder) return;
    const tpl = g.factory();
    const c = await renderLabelCanvas(tpl, { dpi: 152, clipRounded: true });
    holder.appendChild(c);
  });

  dlg.querySelectorAll('[data-gal]').forEach((card) => {
    card.addEventListener('click', () => {
      const g = TEMPLATE_GALLERY[Number(card.dataset.gal)];
      const created = store.addDoc(g.factory());
      showToast(`Opened "${created.name}" in a new tab`, 'good');
      dlg.close();
    });
  });
}

/* ───────────────────────── 6. UNIVERSAL PRINTER MANAGER ───────────────────────── */

export function openPrinterManagerDialog({ onOpenWizard = null } = {}) {
  const realPrinters = store.getConfiguredPrinters();
  const refProfiles = store.getDriverReferenceProfiles();

  const dlg = createModal({
    id: 'dlg-printers',
    title: 'Printers & LAN Discovery (macOS / Windows)',
    bodyHtml: `
      <div class="dlg-body">
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;">
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            <button type="button" class="btn btn-sm" id="pm-scan-os">${UI_ICONS.refresh} Search Installed</button>
            <button type="button" class="btn btn-primary btn-sm" id="pm-scan-lan">${UI_ICONS.refresh} Scan LAN (9100)</button>
            ${onOpenWizard ? `<button type="button" class="btn btn-sm" id="pm-wizard">Open Setup Wizard</button>` : ''}
          </div>
          <span style="font-size:11.5px;color:var(--text-muted);">${realPrinters.length} real printer${realPrinters.length === 1 ? '' : 's'} configured</span>
        </div>

        <div style="border:1px solid var(--border);border-radius:10px;padding:12px 14px;background:var(--surface-muted);">
          <div style="font-weight:650;font-size:12.5px;margin-bottom:8px;">Add Network (LAN TCP:9100) or Custom Printer</div>
          <div style="display:grid;grid-template-columns:1.25fr 1fr 0.75fr 0.75fr auto;gap:7px;align-items:end;">
            <div class="field"><label for="cp-name">Printer Name</label><input id="cp-name" type="text" placeholder="Packing Room Zebra" /></div>
            <div class="field"><label for="cp-host">IP Address (optional)</label><input id="cp-host" type="text" placeholder="192.168.1.50" /></div>
            <div class="field"><label for="cp-lang">Language</label>
              <select id="cp-lang">
                ${PRINT_MODES.filter((m) => m.category !== 'export').map((m) => `<option value="${m.id}">${m.shortName}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label for="cp-dpi">DPI</label>
              <select id="cp-dpi">${DPI_OPTIONS.map((d) => `<option value="${d}" ${d === 203 ? 'selected' : ''}>${d}</option>`).join('')}</select>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="cp-add" style="height:31px;">Add</button>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;">
          <div class="insp-sec-title">Configured &amp; Discovered Printers (${realPrinters.length})</div>
          ${realPrinters.length ? realPrinters.map((p) => {
            const stClass = p.state === 'error' || p.state === 'offline' ? 'bad' : p.state === 'warning' ? 'warn' : 'good';
            return `
            <div class="printer-card${p.id === store.activePrinterId ? ' active' : ''}">
              <div>
                <div style="font-weight:650;font-size:12.5px;">${esc(p.name)}</div>
                <div style="font-size:11px;color:var(--text-muted);">
                  ${esc(p.brand)} • ${p.dpi} DPI • Max ${p.maxWidthMm || 108} mm • ${esc(p.connection || 'USB / Driver')}
                  ${p.host ? ` • TCP ${esc(p.host)}:${p.port || 9100}` : ''}
                </div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <span class="rib-badge ${stClass}" id="pm-st-${esc(p.id)}">● ${esc(p.stateLabel || 'Ready')}</span>
                <span class="pill-lang">${esc((p.language || 'pdf').toUpperCase())}</span>
                <button type="button" class="btn btn-sm" data-check-printer="${esc(p.id)}">Status</button>
                <button type="button" class="btn btn-sm" data-use-printer="${esc(p.id)}">${p.id === store.activePrinterId ? 'Active' : 'Use'}</button>
                ${p.isCustom ? `<button type="button" class="btn btn-sm btn-danger" data-del-printer="${esc(p.id)}">Remove</button>` : ''}
              </div>
            </div>
          `;
          }).join('') : `
            <div class="wiz-empty" style="margin:4px 0;">
              No real printers added yet. Click <strong>Search Installed</strong> for USB/CUPS/Windows printers, <strong>Scan LAN</strong> to discover Ethernet/Wi-Fi printers on port 9100, or add an IP address above.
            </div>
          `}
        </div>

        <details class="ref-profiles-details">
          <summary>Driver Reference Profiles (${refProfiles.length} models — manual template only, not installed)</summary>
          <div class="brand-pills" style="margin:8px 0;">
            ${ALL_SUPPORTED_BRANDS.map((b) => `<span class="brand-pill">${esc(b)}</span>`).join('')}
          </div>
          <div style="display:flex;flex-direction:column;gap:5px;max-height:190px;overflow-y:auto;">
            ${refProfiles.map((rp, i) => `
              <div class="printer-card" style="padding:7px 10px;">
                <div style="font-size:12px;"><strong>${esc(rp.name)}</strong> <span style="color:var(--text-muted);">• ${rp.dpi} DPI • ${(rp.language || '').toUpperCase()}</span></div>
                <button type="button" class="btn btn-sm" data-add-ref="${i}">Add Profile</button>
              </div>
            `).join('')}
          </div>
        </details>
      </div>
    `
  });

  dlg.querySelector('#pm-wizard')?.addEventListener('click', () => {
    dlg.close();
    onOpenWizard?.();
  });

  dlg.querySelector('#pm-scan-os')?.addEventListener('click', async () => {
    if (!store.desktop?.listPrinters) {
      showToast('OS/USB printer discovery runs inside the macOS & Windows Tagmint desktop app.', 'info', 3400);
      return;
    }
    const found = await store.desktop.listPrinters();
    store.systemPrinters = (found || []).map((p, idx) => {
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
    store.emit('printer');
    showToast(`Found ${store.systemPrinters.length} installed printer(s)`, store.systemPrinters.length ? 'good' : 'info');
    dlg.close();
    openPrinterManagerDialog({ onOpenWizard });
  });

  dlg.querySelector('#pm-scan-lan')?.addEventListener('click', async () => {
    if (!store.desktop?.discoverLanPrinters) {
      showToast('LAN subnet discovery runs inside the macOS & Windows Tagmint desktop app.', 'info', 3400);
      return;
    }
    const btn = dlg.querySelector('#pm-scan-lan');
    btn.disabled = true;
    btn.textContent = 'Scanning LAN…';
    try {
      const res = await store.desktop.discoverLanPrinters(null);
      store.lanPrinters = (res?.printers || []).map((p) => ({
        id: `lan-${p.host}-${p.port}`,
        name: p.name,
        brand: p.brand,
        host: p.host,
        port: p.port,
        language: p.language,
        dpi: p.dpi,
        maxWidthMm: 108,
        connection: p.connection,
        state: p.state || 'ready',
        stateLabel: p.stateLabel || 'Online',
        latencyMs: p.latencyMs,
        isSimulated: false
      }));
      store.emit('printer');
      showToast(
        store.lanPrinters.length ? `Found ${store.lanPrinters.length} LAN printer(s)` : 'No TCP:9100 printers found on local network',
        store.lanPrinters.length ? 'good' : 'info'
      );
      dlg.close();
      openPrinterManagerDialog({ onOpenWizard });
    } catch (err) {
      showToast(`LAN scan failed: ${err.message}`, 'bad');
      btn.disabled = false;
      btn.textContent = 'Scan LAN (9100)';
    }
  });

  dlg.querySelector('#cp-add').addEventListener('click', async () => {
    const name = dlg.querySelector('#cp-name').value.trim();
    const host = dlg.querySelector('#cp-host').value.trim();
    const lang = dlg.querySelector('#cp-lang').value;
    const dpi = Number(dlg.querySelector('#cp-dpi').value);
    if (!name && !host) {
      showToast('Enter a printer name or IP address', 'warn');
      return;
    }
    let state = 'ready';
    let stateLabel = 'Custom';
    if (host && store.desktop?.probeIpPrinter) {
      const probe = await store.desktop.probeIpPrinter({ host, port: 9100, language: lang });
      state = probe.state;
      stateLabel = probe.stateLabel;
    }
    store.addCustomPrinter({
      name: name || `LAN Printer (${host})`,
      brand: host ? 'Network LAN' : 'Custom',
      host: host || null,
      port: 9100,
      language: lang,
      dpi,
      maxWidthMm: 108,
      connection: host ? `LAN ${host}:9100` : 'Custom / Raw Export',
      state,
      stateLabel,
      darkness: 16,
      speed: 4
    });
    showToast(`Added printer "${name || host}"`, 'good');
    dlg.close();
    openPrinterManagerDialog({ onOpenWizard });
  });

  dlg.querySelectorAll('[data-check-printer]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = realPrinters.find((x) => x.id === btn.dataset.checkPrinter);
      if (!p) return;
      btn.disabled = true;
      btn.textContent = '…';
      const st = await store.checkLivePrinterStatus(p);
      p.state = st.state;
      p.stateLabel = st.stateLabel;
      const badge = dlg.querySelector(`#pm-st-${CSS.escape(p.id)}`);
      if (badge) {
        badge.className = `rib-badge ${st.state === 'error' || st.state === 'offline' ? 'bad' : st.state === 'warning' ? 'warn' : 'good'}`;
        badge.textContent = `● ${st.stateLabel}`;
      }
      showToast(`${p.name}: ${st.stateLabel}`, st.canPrint ? 'good' : st.state === 'warning' ? 'warn' : 'bad');
      btn.disabled = false;
      btn.textContent = 'Status';
    });
  });

  dlg.querySelectorAll('[data-use-printer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.setActivePrinter(btn.dataset.usePrinter);
      showToast(`Selected ${store.getActivePrinter().name}`, 'good');
      dlg.close();
    });
  });

  dlg.querySelectorAll('[data-del-printer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      store.removeCustomPrinter(btn.dataset.delPrinter);
      dlg.close();
      openPrinterManagerDialog({ onOpenWizard });
    });
  });

  dlg.querySelectorAll('[data-add-ref]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rp = refProfiles[Number(btn.dataset.addRef)];
      if (!rp) return;
      store.addCustomPrinter({ ...rp, isSimulated: false, state: 'warning', stateLabel: 'Manual Profile' });
      showToast(`Added manual profile "${rp.name}"`, 'good');
      dlg.close();
      openPrinterManagerDialog({ onOpenWizard });
    });
  });
}

/* ───────────────────────── 7. SYMBOL PICKER / CODE / SHORTCUTS ───────────────────────── */

export function openSymbolPickerDialog() {
  const dlg = createModal({
    id: 'dlg-symbols',
    title: 'Insert Vector Symbol / Icon',
    className: 'dialog-narrow',
    bodyHtml: `
      <div class="dlg-body">
        <div class="symbol-grid">
          ${LABEL_SYMBOLS.map((s) => `
            <button type="button" class="symbol-card" data-sym="${esc(s.id)}">
              ${s.svg}
              <span>${esc(s.name)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `
  });

  dlg.querySelectorAll('[data-sym]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const symId = btn.dataset.sym;
      const doc = store.getActiveDoc();
      const size = Math.max(4, Math.min(12, Math.round(Math.min(doc.width, doc.height) * 0.34)));
      store.addElement({
        type: 'symbol',
        name: symId,
        symbolId: symId,
        x: Math.max(1, (doc.width - size) / 2),
        y: Math.max(1, (doc.height - size) / 2),
        w: size,
        h: size
      });
      dlg.close();
    });
  });
}

export function openCodeViewerDialog(langLabel, pkg, filename) {
  const dlg = createModal({
    id: 'dlg-code',
    title: `Raw ${langLabel} Print Stream (${pkg.bytes.length.toLocaleString()} bytes)`,
    className: 'dialog-narrow',
    bodyHtml: `
      <div class="dlg-body">
        <p style="margin:0;font-size:12px;color:var(--text-secondary);">
          This is the exact dot-level command stream sent directly to your thermal printhead — bypassing blurry OS scaling.
        </p>
        <div class="code-viewer" id="code-preview"></div>
      </div>
      <div class="dlg-footer">
        <button type="button" class="btn" id="code-copy">Copy Commands</button>
        <button type="button" class="btn btn-primary" id="code-dl">${UI_ICONS.download} Download ${esc(filename)}</button>
      </div>
    `
  });

  const previewText = pkg.text.length > 16000
    ? `${pkg.text.slice(0, 12000)}\n\n... (${(pkg.text.length - 12400).toLocaleString()} bytes omitted in preview; full stream copied/downloaded) ...\n\n${pkg.text.slice(-400)}`
    : pkg.text;
  dlg.querySelector('#code-preview').textContent = previewText;

  dlg.querySelector('#code-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pkg.text);
      showToast('Copied print commands to clipboard', 'good');
    } catch {
      showToast('Copy unavailable in this browser context', 'warn');
    }
  });
  dlg.querySelector('#code-dl').addEventListener('click', () => {
    downloadBlob(pkg.bytes, filename, pkg.mime);
    showToast(`Downloaded ${filename}`, 'good');
  });
}

export function openShortcutsDialog() {
  createModal({
    id: 'dlg-shortcuts',
    title: 'Keyboard Shortcuts & Pro Tips',
    className: 'dialog-narrow',
    bodyHtml: `
      <div class="dlg-body">
        <div class="data-table-wrap" style="max-height:none;">
          <table class="data-table">
            <thead><tr><th>Action</th><th>Shortcut</th></tr></thead>
            <tbody>
              <tr><td>Print Preview &amp; Send</td><td><code>Ctrl / ⌘ + P</code></td></tr>
              <tr><td>Template Setting</td><td><code>Ctrl / ⌘ + T</code></td></tr>
              <tr><td>Undo / Redo</td><td><code>Ctrl / ⌘ + Z</code> &nbsp;/&nbsp; <code>Shift + Z</code></td></tr>
              <tr><td>Copy / Paste / Duplicate</td><td><code>Ctrl / ⌘ + C / V / D</code></td></tr>
              <tr><td>Delete Selected</td><td><code>Delete</code> or <code>Backspace</code></td></tr>
              <tr><td>Fine Nudge (0.1 mm / 1 mm)</td><td><code>Arrow Keys</code> &nbsp;/&nbsp; <code>Shift + Arrow</code></td></tr>
              <tr><td>Select All Elements</td><td><code>Ctrl / ⌘ + A</code></td></tr>
              <tr><td>Pan Canvas</td><td>Hold <code>Space</code> + Drag (or Middle-Click)</td></tr>
              <tr><td>Zoom In / Out / Fit</td><td><code>Ctrl / ⌘ + Wheel</code> &nbsp;/&nbsp; <code>Ctrl / ⌘ + 0</code></td></tr>
              <tr><td>Inline Edit Text</td><td>Double-click any text element</td></tr>
              <tr><td>Off-Canvas Parking</td><td>Drag any tag outside white label to park (never printed)</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `
  });
}

/* ───────────────────────── 8. .TMINT EXPORT & IMPORT ───────────────────────── */

export function openTmintExportDialog() {
  const doc = store.getActiveDoc();
  const hasData = store.dataset.rows.length > 0;
  const multiTabs = store.docs.length > 1;

  const dlg = createModal({
    id: 'dlg-tmint',
    title: 'Export .tmint Template Package',
    className: 'dialog-narrow',
    bodyHtml: `
      <div class="dlg-body">
        <div style="display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:10px;background:var(--accent-soft);border:1px solid var(--accent-border);">
          <img src="./tmint-badge.svg" alt=".tmint format" style="height:34px;flex-shrink:0;" />
          <div style="font-size:12px;color:var(--text-secondary);">
            <strong>Portable, checksum-verified Tagmint format.</strong> Stores layout, embedded logos/images, printer calibration, and batch rows in a single file you can share or double-click to open on macOS &amp; Windows.
          </div>
        </div>

        <div class="field">
          <label for="tmint-name">Package Name</label>
          <input id="tmint-name" type="text" value="${esc(doc.name)}" />
        </div>

        <div class="tmint-opt-card">
          <div style="font-weight:650;font-size:12px;">Package Contents</div>
          ${multiTabs ? `<label class="tb-check"><input type="checkbox" id="tmint-all" /> Export all ${store.docs.length} open tabs as a Workspace bundle</label>` : ''}
          <label class="tb-check"><input type="checkbox" id="tmint-settings" checked /> Include print settings (${store.printSettings.dpi} DPI • ${store.printSettings.printMode.toUpperCase()} • Darkness ${store.printSettings.darkness})</label>
          <label class="tb-check"><input type="checkbox" id="tmint-printer" checked /> Include active printer profile (${esc(store.getActivePrinter().name)})</label>
          <label class="tb-check"><input type="checkbox" id="tmint-data" ${hasData ? 'checked' : 'disabled'} /> Include linked batch data (${hasData ? `${store.dataset.rows.length} rows from ${esc(store.dataset.fileName)}` : 'no dataset loaded'})</label>
        </div>

        <div style="font-size:11px;color:var(--text-muted);" class="status-mono">
          Header: TMINT1 • Integrity: SHA-256 • Deduplicated asset table
        </div>
      </div>
      <div class="dlg-footer">
        <button type="button" class="btn" id="tmint-save-lib">Also Save to App Memory</button>
        <button type="button" class="btn btn-primary" id="tmint-export-go">${UI_ICONS.download} Export .tmint File</button>
      </div>
    `
  });

  dlg.querySelector('#tmint-save-lib').addEventListener('click', async () => {
    const name = dlg.querySelector('#tmint-name').value.trim() || doc.name;
    await store.saveActiveToLibrary(name);
    showToast(`Saved "${name}" to persistent App Memory`, 'good');
  });

  dlg.querySelector('#tmint-export-go').addEventListener('click', async () => {
    const name = dlg.querySelector('#tmint-name').value.trim() || doc.name;
    const allTabs = Boolean(dlg.querySelector('#tmint-all')?.checked);
    const includePrintSettings = dlg.querySelector('#tmint-settings').checked;
    const includePrinter = dlg.querySelector('#tmint-printer').checked;
    const includeDataset = Boolean(dlg.querySelector('#tmint-data').checked && hasData);

    const pkg = await exportTmintPackage({
      templates: allTabs ? store.docs : [doc],
      activeDocId: doc.id,
      bundleType: allTabs ? 'workspace' : 'template',
      name,
      printSettings: store.printSettings,
      printerProfile: store.getActivePrinter(),
      dataset: store.dataset,
      includePrinter,
      includeDataset,
      includePrintSettings
    });

    const saved = await saveTmintFile(pkg, store.desktop);
    if (saved?.saved) {
      await store.recordRecentFile({
        name: pkg.filename,
        dimensions: pkg.meta.dimensions,
        columns: pkg.meta.columns,
        rowCount: pkg.meta.rowCount,
        format: 'tmint',
        filePath: saved.filePath || null
      });
      showToast(`Exported ${pkg.filename} (${pkg.bytes.length.toLocaleString()} bytes • SHA-256 verified)`, 'good', 3400);
      dlg.close('exported');
    }
  });
}

/* ───────────────────────── 9. PERSISTENT APP MEMORY MANAGER ───────────────────────── */

export async function openMemoryManagerDialog({ onImportTmint } = {}) {
  const stats = await memoryDB.estimateUsage();
  const mbUsed = stats.usageBytes ? (stats.usageBytes / (1024 * 1024)).toFixed(2) : '0.02';

  const dlg = createModal({
    id: 'dlg-memory',
    title: 'Persistent App Memory & Performance',
    className: 'dialog-narrow',
    bodyHtml: `
      <div class="dlg-body">
        <div class="memory-stat-grid">
          <div class="memory-stat-card">
            <span class="memory-stat-val">${stats.libraryCount}</span>
            <span class="memory-stat-lbl">Saved Templates</span>
          </div>
          <div class="memory-stat-card">
            <span class="memory-stat-val">${stats.recentCount}</span>
            <span class="memory-stat-lbl">Recent .tmint</span>
          </div>
          <div class="memory-stat-card">
            <span class="memory-stat-val">${stats.cache.total}</span>
            <span class="memory-stat-lbl">Cached Renders</span>
          </div>
          <div class="memory-stat-card">
            <span class="memory-stat-val">${mbUsed} MB</span>
            <span class="memory-stat-lbl">Storage Used</span>
          </div>
        </div>

        <div class="tmint-opt-card">
          <div style="font-weight:650;font-size:12px;">Active Memory Tier</div>
          <div style="font-size:12px;color:var(--text-secondary);">
            ${store.isElectron
              ? '<strong>Native Disk Store + IndexedDB + Hot LRU Cache</strong> — atomic .tmp writes with automatic .bak recovery in OS AppData.'
              : '<strong>IndexedDB (`tagmint-memory-v2`) + Hot LRU Cache</strong> — persistent multi-hundred-MB browser storage with fast-boot hydration.'}
          </div>
          <div style="font-size:11px;color:var(--text-muted);" class="status-mono">
            Cache: ${stats.cache.barcodes} barcodes • ${stats.cache.images} images • ${store.printLogs.length} print logs
            ${store.lastSavedAt ? ` • Last saved ${new Date(store.lastSavedAt).toLocaleTimeString()}` : ''}
          </div>
        </div>

        ${store.recentFiles.length ? `
          <div>
            <div class="insp-sec-title" style="margin-bottom:6px;">Recent .tmint Activity</div>
            <div class="data-table-wrap" style="max-height:130px;">
              <table class="data-table">
                <thead><tr><th>File</th><th>Size</th><th>Rows</th><th>Format</th></tr></thead>
                <tbody>
                  ${store.recentFiles.slice(0, 8).map((f) => `
                    <tr><td>${esc(f.name)}</td><td>${esc(f.dimensions || '—')}</td><td>${f.rowCount || 0}</td><td><span class="tmint-pill">.${esc(f.format || 'tmint')}</span></td></tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : ''}

        ${store.printLogs.length ? `
          <div>
            <div class="insp-sec-title" style="margin-bottom:6px;">Recent Print Jobs (${store.printLogs.length})</div>
            <div class="data-table-wrap" style="max-height:125px;">
              <table class="data-table">
                <thead><tr><th>Template</th><th>Mode</th><th>Labels</th><th>Time</th></tr></thead>
                <tbody>
                  ${store.printLogs.slice(0, 8).map((j) => `
                    <tr><td>${esc(j.templateName)}</td><td>${esc(String(j.mode || '').toUpperCase())}</td><td>${j.labels}</td><td>${new Date(j.printedAt).toLocaleTimeString()}</td></tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : ''}
      </div>
      <div class="dlg-footer" style="justify-content:space-between;">
        <button type="button" class="btn btn-sm" id="mem-clear-cache">Clear Render Cache</button>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-sm" id="mem-import">Import .tmint</button>
          <button type="button" class="btn btn-primary btn-sm" id="mem-backup">${UI_ICONS.download} Full Backup .tmint</button>
        </div>
      </div>
    `
  });

  dlg.querySelector('#mem-clear-cache').addEventListener('click', () => {
    hotCache.clearAll();
    showToast('Cleared decoded image and barcode render caches', 'good');
    dlg.close();
    openMemoryManagerDialog({ onImportTmint });
  });

  dlg.querySelector('#mem-import').addEventListener('click', () => {
    dlg.close();
    if (onImportTmint) onImportTmint();
  });

  dlg.querySelector('#mem-backup').addEventListener('click', async () => {
    const pkg = await exportTmintPackage({
      templates: store.docs,
      activeDocId: store.activeDocId,
      bundleType: 'workspace',
      name: `Tagmint_Backup_${new Date().toISOString().slice(0, 10)}`,
      printSettings: store.printSettings,
      printerProfile: store.getActivePrinter(),
      dataset: store.dataset,
      includePrinter: true,
      includeDataset: true,
      includePrintSettings: true
    });
    await saveTmintFile(pkg, store.desktop);
    showToast(`Saved full workspace backup (${pkg.filename})`, 'good');
  });
}

/* ───────────────────────── 10. ABOUT TAGMINT ───────────────────────── */

export function openAboutDialog() {
  createModal({
    id: 'dlg-about',
    title: 'About Tagmint',
    className: 'dialog-narrow',
    bodyHtml: `
      <div class="dlg-body" style="align-items:center;text-align:center;gap:14px;padding:28px 24px;">
        <img src="./tagmint-wordmark.png" alt="Tagmint — Barcode Label Print" class="brand-wordmark-lg" />
        <div style="font-size:13px;color:var(--text-secondary);max-width:450px;">
          Version <strong>1.2.0</strong> • Cross-platform precision barcode label studio for <strong>macOS</strong> and <strong>Windows</strong> powered by <strong>Precision Thermal Engine v2</strong>: per-layer 1-bit rendering, 1:1 integer-dot barcodes, verified ZPL II ACS &amp; Raw Hex, TSPL2 header-once &amp; hardware density mapping, BMP-based EZPL/DPL, untruncated SBPL, band-chunked ESC/POS, serialized chunked spoolers, and real-time printer status gating.
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <img src="./tmint-badge.svg" alt=".tmint format" style="height:30px;" />
          <span class="pill-lang">203 – 1200 DPI</span>
          <span class="pill-lang">OFFLINE READY</span>
        </div>
      </div>
    `
  });
}

// Unused helper export kept for status display
export { formatMeasure };
