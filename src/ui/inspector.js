/**
 * Contextual Right Inspector Panel.
 * Displays Sharpness Score, Layers tree, Batch Data row stepper when nothing is selected,
 * and deep element customization controls (text, barcode dot-snapping, QR, image dithering,
 * date/serial counters, lines, shapes, tables) when an element is selected.
 */

import { store, showToast } from '../state/store.js';
import { UI_ICONS } from '../data/icons.js';
import { THERMAL_FONTS } from '../data/presets.js';
import { BARCODE_SYMBOLOGIES, BARCODE_2D_SYMBOLOGIES, validateBarcodeValue } from '../engine/barcodeEngine.js';
import { DITHER_MODES } from '../engine/dither.js';
import { analyzePrintQuality } from '../engine/qualityDoctor.js';
import { mmToDotsInt, dotsToMm, snapBarcodeModuleMm } from '../engine/units.js';

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class InspectorController {
  constructor(mountEl, { onOpenDoctor, onOpenTemplate, onOpenData } = {}) {
    this.mountEl = mountEl;
    this.onOpenDoctor = onOpenDoctor || (() => {});
    this.onOpenTemplate = onOpenTemplate || (() => {});
    this.onOpenData = onOpenData || (() => {});
    this.render();
  }

  render() {
    const doc = store.getActiveDoc();
    const sel = store.getSelectedElements();

    if (sel.length === 0) {
      this.renderEmptyState(doc);
    } else if (sel.length > 1) {
      this.renderMultiSelection(sel);
    } else {
      this.renderSingleElement(doc, sel[0]);
    }
  }

  renderEmptyState(doc) {
    const printer = store.getActivePrinter();
    const report = analyzePrintQuality({
      template: doc,
      printer,
      printSettings: store.printSettings,
      sampleRow: store.getActivePreviewRow()
    });
    const layers = [...doc.elements].reverse();
    const hasData = store.dataset.rows.length > 0;

    const printerLabel = printer.isOfflinePlaceholder
      ? 'Offline / PDF Mode'
      : `${esc(printer.name)} (${esc((printer.language || 'zpl').toUpperCase())})`;

    this.mountEl.innerHTML = `
      <div class="insp-head">
        <div>
          <h2 class="insp-title">${layers.length === 0 ? 'Blank Barcode Tag' : 'No element selected'}</h2>
          <div class="insp-subtitle">${esc(doc.name)} • ${doc.width}×${doc.height} mm</div>
        </div>
      </div>
      <div class="insp-body">
        <div class="sharpness-card ${report.grade.tone}">
          <div class="sharpness-row">
            <span>Print Sharpness</span>
            <span class="sharpness-score">${report.score}/100</span>
          </div>
          <div style="font-size:11.5px;color:var(--text-secondary);">
            ${esc(report.grade.label)} • ${report.dpi} DPI (${mmToDotsInt(doc.width, report.dpi)}×${mmToDotsInt(doc.height, report.dpi)} dots)
          </div>
          <button type="button" class="btn btn-sm" id="insp-doctor-btn">
            ${UI_ICONS.sparkles} ${report.issues.length ? `Inspect ${report.issues.length} Tip${report.issues.length > 1 ? 's' : ''}` : 'Run Quality Check'}
          </button>
        </div>

        ${hasData ? `
          <div class="data-preview-bar">
            <span style="font-weight:600;">Row ${store.previewRowIndex + 1} / ${store.dataset.rows.length}</span>
            <div style="display:flex;gap:3px;">
              <button type="button" class="btn btn-sm" id="row-prev" style="padding:2px 6px;">‹</button>
              <button type="button" class="btn btn-sm" id="row-next" style="padding:2px 6px;">›</button>
              <button type="button" class="btn btn-sm" id="row-design" style="padding:2px 6px;">Edit</button>
            </div>
          </div>
        ` : ''}

        <div class="insp-section">
          <div class="insp-sec-title">
            <span>Template</span>
            <button type="button" class="btn-link" id="insp-tpl-btn" style="font-size:11px;">Settings</button>
          </div>
          <div style="font-size:11.5px;color:var(--text-secondary);line-height:1.55;">
            Layout: <strong>${doc.columns || 1}-up ${doc.sheetMode === 'a4' ? 'A4 Sheet' : 'Roll'}</strong>
            ${doc.columns > 1 ? `(${doc.colSpacing || 0} mm gap)` : ''}<br/>
            Sensor: <strong>${doc.sensorType || 'gap'}</strong> • Radius: <strong>${doc.cornerRadius || 0} mm</strong><br/>
            Printer: <strong>${printerLabel}</strong>
          </div>
        </div>

        <div class="insp-section">
          <div class="insp-sec-title">
            <span>Layers (${layers.length})</span>
            ${layers.length ? `<span style="font-weight:400;text-transform:none;font-size:10px;">Off-canvas = Parked</span>` : ''}
          </div>
          <div class="layer-list" role="list">
            ${layers.length ? layers.map((el) => {
              const parked = el.x >= doc.width || el.y >= doc.height || el.x + el.w <= 0 || el.y + el.h <= 0;
              return `
                <div class="layer-row${parked ? ' parked' : ''}" data-layer-id="${esc(el.id)}" role="listitem">
                  <span class="layer-name">${esc(el.name || el.text || el.data || el.type)}</span>
                  ${parked ? '<span class="layer-tag">Park</span>' : ''}
                  <button type="button" class="layer-act" data-vis="${esc(el.id)}" title="${el.hidden ? 'Show' : 'Hide'}" aria-label="Toggle visibility">${el.hidden ? UI_ICONS.eyeOff : UI_ICONS.eye}</button>
                  <button type="button" class="layer-act" data-lock="${esc(el.id)}" title="${el.locked ? 'Unlock' : 'Lock'}" aria-label="Toggle lock">${el.locked ? UI_ICONS.lock : UI_ICONS.unlock}</button>
                </div>
              `;
            }).join('') : `
              <div class="empty-state-tip" style="border:1px dashed var(--border-strong);border-radius:7px;padding:12px 10px;">
                Use the <strong>left toolbar</strong> to add Text, Barcode, QR Code, Image, Symbol, Date, Line, or Table onto your blank tag.
              </div>
            `}
          </div>
        </div>

        <div class="empty-state-tip">
          The print quality depends on matching <strong>printer DPI</strong> and using <strong>native ZPL II / TSPL2</strong> instead of fuzzy scaled PDFs.
        </div>
      </div>
    `;

    this.mountEl.querySelector('#insp-doctor-btn')?.addEventListener('click', this.onOpenDoctor);
    this.mountEl.querySelector('#insp-tpl-btn')?.addEventListener('click', this.onOpenTemplate);
    this.mountEl.querySelector('#row-prev')?.addEventListener('click', () => {
      store.previewRowIndex = Math.max(0, store.previewRowIndex - 1);
      store.emit('data');
    });
    this.mountEl.querySelector('#row-next')?.addEventListener('click', () => {
      store.previewRowIndex = Math.min(store.dataset.rows.length - 1, store.previewRowIndex + 1);
      store.emit('data');
    });
    this.mountEl.querySelector('#row-design')?.addEventListener('click', this.onOpenData);
    this.bindLayerEvents();
  }

  renderMultiSelection(sel) {
    this.mountEl.innerHTML = `
      <div class="insp-head">
        <div>
          <h2 class="insp-title">${sel.length} elements selected</h2>
          <div class="insp-subtitle">Use the alignment rail or actions below</div>
        </div>
      </div>
      <div class="insp-body">
        <div class="field-grid-2">
          <button type="button" class="btn btn-sm" id="multi-dup">${UI_ICONS.copy} Duplicate</button>
          <button type="button" class="btn btn-sm btn-danger" id="multi-del">${UI_ICONS.trash} Delete</button>
          <button type="button" class="btn btn-sm" id="multi-hcenter">Center H</button>
          <button type="button" class="btn btn-sm" id="multi-vcenter">Center V</button>
          <button type="button" class="btn btn-sm" id="multi-lock">Toggle Lock</button>
          <button type="button" class="btn btn-sm" id="multi-snap">Snap to Dots</button>
        </div>
      </div>
    `;
    this.mountEl.querySelector('#multi-dup')?.addEventListener('click', () => store.duplicateSelected());
    this.mountEl.querySelector('#multi-del')?.addEventListener('click', () => store.deleteSelected());
    this.mountEl.querySelector('#multi-hcenter')?.addEventListener('click', () => store.alignSelected('hcenter'));
    this.mountEl.querySelector('#multi-vcenter')?.addEventListener('click', () => store.alignSelected('vcenter'));
    this.mountEl.querySelector('#multi-lock')?.addEventListener('click', () => {
      const allLocked = sel.every((e) => e.locked);
      store.updateElements(store.selectedIds, { locked: !allLocked });
    });
    this.mountEl.querySelector('#multi-snap')?.addEventListener('click', () => {
      const dpi = Number(store.printSettings.dpi || store.getActiveDoc().dpi || 203);
      store.updateElements(store.selectedIds, (el) => {
        el.x = Number(dotsToMm(mmToDotsInt(el.x, dpi), dpi).toFixed(2));
        el.y = Number(dotsToMm(mmToDotsInt(el.y, dpi), dpi).toFixed(2));
        if (el.type === 'barcode') {
          const s = snapBarcodeModuleMm(el.moduleWidth || 0.25, dpi);
          el.moduleWidth = Number(s.mm.toFixed(4));
          el.dotSnapped = true;
        }
      });
      showToast(`Aligned selection to ${dpi} DPI integer dots`, 'good');
    });
  }

  renderSingleElement(doc, el) {
    const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
    const cols = store.dataset.columns || [];
    const dataChips = cols.length ? cols : ['PRODUCT', 'BARCODE', 'MRP', 'QTY'];
    const isParked = el.x >= doc.width || el.y >= doc.height || el.x + el.w <= 0 || el.y + el.h <= 0;

    let specificHtml = '';

    if (el.type === 'text') {
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>Text Content</span></div>
          <div class="field">
            <label for="f-text">Text (supports {{VARIABLE}})</label>
            <textarea id="f-text" rows="2">${esc(el.text || '')}</textarea>
          </div>
          <div class="chip-row" aria-label="Insert dynamic token">
            ${dataChips.slice(0, 6).map((c) => `<button type="button" class="chip-btn" data-insert="{{${esc(c)}}}">+{{${esc(c)}}}</button>`).join('')}
            <button type="button" class="chip-btn" data-insert="{{DATE}}">+Date</button>
            <button type="button" class="chip-btn" data-insert="{{SERIAL}}">+Serial</button>
          </div>
        </div>
        <div class="insp-section">
          <div class="insp-sec-title"><span>Typography</span></div>
          <div class="field">
            <label for="f-font">Font Family</label>
            <select id="f-font">
              ${THERMAL_FONTS.map((f) => `<option value="${esc(f.id)}" ${el.fontFamily === f.id ? 'selected' : ''}>${esc(f.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field-grid-2">
            <div class="field">
              <label for="f-fsize">Size (pt)</label>
              <input id="f-fsize" type="number" step="0.2" min="3" max="120" value="${Number(el.fontSize || 7).toFixed(1)}" />
            </div>
            <div class="field">
              <label for="f-lh">Line Height</label>
              <input id="f-lh" type="number" step="0.05" min="0.8" max="2.5" value="${Number(el.lineHeight || 1.12).toFixed(2)}" />
            </div>
            <div class="field">
              <label for="f-ls">Letter Space (mm)</label>
              <input id="f-ls" type="number" step="0.02" min="-0.5" max="3" value="${Number(el.letterSpacing || 0).toFixed(2)}" />
            </div>
            <div class="field">
              <label for="f-valign">Vertical Align</label>
              <select id="f-valign">
                <option value="top" ${el.vAlign === 'top' || !el.vAlign ? 'selected' : ''}>Top</option>
                <option value="middle" ${el.vAlign === 'middle' ? 'selected' : ''}>Middle</option>
                <option value="bottom" ${el.vAlign === 'bottom' ? 'selected' : ''}>Bottom</option>
              </select>
            </div>
          </div>
          <div class="field-grid-2">
            <label class="tb-check"><input type="checkbox" id="f-wrap" ${el.wordWrap ? 'checked' : ''} /> Word Wrap</label>
            <label class="tb-check"><input type="checkbox" id="f-invert" ${el.invert ? 'checked' : ''} /> Reverse (W/B)</label>
            <label class="tb-check"><input type="checkbox" id="f-autofit" ${el.autoFit ? 'checked' : ''} /> Auto-Fit Box</label>
            <label class="tb-check"><input type="checkbox" id="f-bold" ${el.bold ? 'checked' : ''} /> Bold</label>
          </div>
        </div>
        <div class="insp-section">
          <div class="insp-sec-title"><span>Box Style</span></div>
          <div class="field-grid-2">
            <div class="field"><label for="f-borderw">Border (mm)</label><input id="f-borderw" type="number" step="0.1" min="0" max="4" value="${Number(el.borderWidth || 0)}" /></div>
            <div class="field"><label for="f-rad">Radius (mm)</label><input id="f-rad" type="number" step="0.2" min="0" max="15" value="${Number(el.borderRadius || 0)}" /></div>
            <div class="field"><label for="f-pad">Padding (mm)</label><input id="f-pad" type="number" step="0.2" min="0" max="8" value="${Number(el.padding || 0)}" /></div>
            <div class="field"><label for="f-align">Text Align</label>
              <select id="f-align">
                <option value="left" ${el.align === 'left' || !el.align ? 'selected' : ''}>Left</option>
                <option value="center" ${el.align === 'center' ? 'selected' : ''}>Center</option>
                <option value="right" ${el.align === 'right' ? 'selected' : ''}>Right</option>
              </select>
            </div>
          </div>
        </div>
      `;
    } else if (el.type === 'barcode') {
      const check = validateBarcodeValue(el.symbology || 'code128', el.data || '');
      const snap = snapBarcodeModuleMm(Number(el.moduleWidth || 0.25), dpi);
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>1D Barcode</span></div>
          <div class="field">
            <label for="f-bc-type">Symbology</label>
            <select id="f-bc-type">
              ${BARCODE_SYMBOLOGIES.map((s) => `<option value="${s.id}" ${el.symbology === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="f-bc-data">Data Value (supports {{BARCODE}})</label>
            <input id="f-bc-data" type="text" value="${esc(el.data || '')}" autocorrect="off" autocapitalize="none" spellcheck="false" />
            <span style="font-size:10.5px;color:${check.valid ? 'var(--good)' : 'var(--bad)'};">${check.valid ? '✓ Ready to scan' : esc(check.message)}</span>
          </div>
          ${cols.length ? `<div class="field"><label for="f-bind">Bind CSV Column</label><select id="f-bind"><option value="">— Static / Token —</option>${cols.map((c) => `<option value="${esc(c)}" ${el.bindColumn === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>` : ''}
          <div class="field-grid-2">
            <div class="field">
              <label for="f-bc-mod">X-Dim (mm) • ${snap.dots} dots</label>
              <input id="f-bc-mod" type="number" step="0.02" min="0.1" max="1.2" value="${Number(el.moduleWidth || 0.25).toFixed(3)}" />
            </div>
            <div class="field">
              <label for="f-bc-ts">Text Size (pt)</label>
              <input id="f-bc-ts" type="number" step="0.2" min="4" max="20" value="${Number(el.textSize || 6.8).toFixed(1)}" />
            </div>
          </div>
          <button type="button" class="btn btn-sm" id="btn-snap-bc">
            ${UI_ICONS.sparkles} Snap to Exact ${dpi} DPI Dots (${snap.dots} dot)
          </button>
          <div class="field-grid-2">
            <label class="tb-check"><input type="checkbox" id="f-bc-show" ${el.showText !== false ? 'checked' : ''} /> Show Human Text</label>
            <label class="tb-check"><input type="checkbox" id="f-invert" ${el.invert ? 'checked' : ''} /> Invert White/Black</label>
          </div>
        </div>
      `;
    } else if (el.type === 'qrcode') {
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>2D Code</span></div>
          <div class="field">
            <label for="f-qr-type">Symbology</label>
            <select id="f-qr-type">
              ${BARCODE_2D_SYMBOLOGIES.map((s) => `<option value="${s.id}" ${el.symbology === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="f-qr-data">Data / URL / Token</label>
            <textarea id="f-qr-data" rows="3">${esc(el.data || '')}</textarea>
          </div>
          <div class="field-grid-2">
            <div class="field">
              <label for="f-qr-ec">Error Correction</label>
              <select id="f-qr-ec">
                ${['L', 'M', 'Q', 'H'].map((lv) => `<option value="${lv}" ${(el.ecLevel || 'M') === lv ? 'selected' : ''}>${lv} (${lv === 'L' ? '7%' : lv === 'M' ? '15%' : lv === 'Q' ? '25%' : '30%'})</option>`).join('')}
              </select>
            </div>
            <label class="tb-check" style="margin-top:16px;"><input type="checkbox" id="f-invert" ${el.invert ? 'checked' : ''} /> Invert</label>
          </div>
        </div>
      `;
    } else if (el.type === 'image') {
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>Thermal Image Tuning</span></div>
          <div class="field">
            <label for="f-dither">Dithering Algorithm</label>
            <select id="f-dither">
              ${DITHER_MODES.map((m) => `<option value="${m.id}" ${(el.ditherMode || 'atkinson') === m.id ? 'selected' : ''}>${m.name}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="f-thresh">Threshold: <strong id="lbl-thresh">${el.threshold ?? 150}</strong></label>
            <input id="f-thresh" type="range" min="30" max="230" value="${el.threshold ?? 150}" />
          </div>
          <div class="field">
            <label for="f-contrast">Contrast: <strong>${el.contrast ?? 12}</strong></label>
            <input id="f-contrast" type="range" min="-60" max="80" value="${el.contrast ?? 12}" />
          </div>
          <div class="field">
            <label for="f-bright">Brightness: <strong>${el.brightness ?? 0}</strong></label>
            <input id="f-bright" type="range" min="-60" max="60" value="${el.brightness ?? 0}" />
          </div>
          <div class="field-grid-2">
            <div class="field"><label for="f-fit">Fit Mode</label>
              <select id="f-fit">
                <option value="contain" ${el.fit === 'contain' || !el.fit ? 'selected' : ''}>Contain</option>
                <option value="cover" ${el.fit === 'cover' ? 'selected' : ''}>Cover</option>
                <option value="stretch" ${el.fit === 'stretch' ? 'selected' : ''}>Stretch</option>
              </select>
            </div>
            <label class="tb-check" style="margin-top:16px;"><input type="checkbox" id="f-invert" ${el.invert ? 'checked' : ''} /> Invert</label>
          </div>
        </div>
      `;
    } else if (el.type === 'date') {
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>Dynamic Date / Serial</span></div>
          <div class="field">
            <label for="f-submode">Mode</label>
            <select id="f-submode">
              <option value="date" ${el.subMode !== 'serial' ? 'selected' : ''}>Date / Expiry</option>
              <option value="serial" ${el.subMode === 'serial' ? 'selected' : ''}>Auto Serial Counter</option>
            </select>
          </div>
          <div class="field-grid-2">
            <div class="field"><label for="f-prefix">Prefix</label><input id="f-prefix" type="text" value="${esc(el.prefix || '')}" /></div>
            <div class="field"><label for="f-suffix">Suffix</label><input id="f-suffix" type="text" value="${esc(el.suffix || '')}" /></div>
          </div>
          ${el.subMode === 'serial' ? `
            <div class="field-grid-2">
              <div class="field"><label for="f-sstart">Start #</label><input id="f-sstart" type="number" value="${el.serialStart ?? 1}" /></div>
              <div class="field"><label for="f-sstep">Step</label><input id="f-sstep" type="number" value="${el.serialStep ?? 1}" /></div>
              <div class="field"><label for="f-spad">Zero-Pad</label><input id="f-spad" type="number" min="1" max="12" value="${el.serialPad ?? 4}" /></div>
              <div class="field"><label for="f-fsize">Size (pt)</label><input id="f-fsize" type="number" step="0.2" value="${el.fontSize || 7}" /></div>
            </div>
          ` : `
            <div class="field">
              <label for="f-datefmt">Format</label>
              <select id="f-datefmt">
                ${['DD/MM/YYYY', 'DD-MM-YYYY', 'MM/YYYY', 'YYYY-MM-DD', 'DD/MM/YY HH:mm', 'HH:mm:ss'].map((fm) => `<option value="${fm}" ${(el.dateFormat || 'DD/MM/YYYY') === fm ? 'selected' : ''}>${fm}</option>`).join('')}
              </select>
            </div>
            <div class="field-grid-2">
              <div class="field"><label for="f-odays">+/- Days</label><input id="f-odays" type="number" value="${el.offsetDays || 0}" /></div>
              <div class="field"><label for="f-omonths">+/- Months</label><input id="f-omonths" type="number" value="${el.offsetMonths || 0}" /></div>
              <div class="field"><label for="f-fsize">Size (pt)</label><input id="f-fsize" type="number" step="0.2" value="${el.fontSize || 7}" /></div>
              <label class="tb-check" style="margin-top:16px;"><input type="checkbox" id="f-bold" ${el.bold ? 'checked' : ''} /> Bold</label>
            </div>
          `}
        </div>
      `;
    } else if (el.type === 'line') {
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>Line / Divider</span></div>
          <div class="field-grid-2">
            <div class="field"><label for="f-strokew">Thickness (mm)</label><input id="f-strokew" type="number" step="0.05" min="0.1" max="5" value="${Number(el.strokeWidth || 0.35)}" /></div>
            <div class="field"><label for="f-dash">Style</label>
              <select id="f-dash">
                <option value="solid" ${el.dashStyle !== 'dashed' && el.dashStyle !== 'dotted' ? 'selected' : ''}>Solid</option>
                <option value="dashed" ${el.dashStyle === 'dashed' ? 'selected' : ''}>Dashed</option>
                <option value="dotted" ${el.dashStyle === 'dotted' ? 'selected' : ''}>Dotted</option>
              </select>
            </div>
          </div>
          <div class="field"><label for="f-orient">Orientation</label>
            <select id="f-orient">
              <option value="horizontal" ${el.orientation !== 'vertical' ? 'selected' : ''}>Horizontal</option>
              <option value="vertical" ${el.orientation === 'vertical' ? 'selected' : ''}>Vertical</option>
            </select>
          </div>
        </div>
      `;
    } else if (el.type === 'shape') {
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>Shape Style</span></div>
          <div class="field-grid-2">
            <div class="field"><label for="f-shape">Shape</label>
              <select id="f-shape">
                ${['rect', 'rounded', 'ellipse', 'triangle', 'diamond'].map((k) => `<option value="${k}" ${(el.shapeKind || 'rect') === k ? 'selected' : ''}>${k}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label for="f-strokew">Stroke (mm)</label><input id="f-strokew" type="number" step="0.05" min="0" max="6" value="${Number(el.strokeWidth ?? 0.35)}" /></div>
            <div class="field"><label for="f-fill">Fill</label>
              <select id="f-fill">
                <option value="none" ${!el.fill || el.fill === 'none' ? 'selected' : ''}>Transparent</option>
                <option value="#000000" ${el.fill === '#000000' ? 'selected' : ''}>Solid Black</option>
                <option value="#ffffff" ${el.fill === '#ffffff' ? 'selected' : ''}>Solid White</option>
              </select>
            </div>
            <div class="field"><label for="f-rad">Radius (mm)</label><input id="f-rad" type="number" step="0.2" min="0" max="20" value="${Number(el.borderRadius || 0)}" /></div>
          </div>
        </div>
      `;
    } else if (el.type === 'table') {
      const csvLines = (el.cells || []).map((r) => r.join(' | ')).join('\n');
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>Table Cells</span></div>
          <div class="field">
            <label for="f-tbl-data">Rows (separate cells with | )</label>
            <textarea id="f-tbl-data" rows="4" style="font-family:var(--font-mono);font-size:11px;">${esc(csvLines)}</textarea>
          </div>
          <div class="field-grid-2">
            <div class="field"><label for="f-fsize">Text Size (pt)</label><input id="f-fsize" type="number" step="0.2" min="3.5" max="18" value="${el.fontSize || 6}" /></div>
            <label class="tb-check" style="margin-top:16px;"><input type="checkbox" id="f-thinv" ${el.headerInvert ? 'checked' : ''} /> Invert Header</label>
          </div>
        </div>
      `;
    } else if (el.type === 'symbol') {
      specificHtml = `
        <div class="insp-section">
          <div class="insp-sec-title"><span>Vector Symbol</span></div>
          <label class="tb-check"><input type="checkbox" id="f-invert" ${el.invert ? 'checked' : ''} /> Invert (White on Black)</label>
        </div>
      `;
    }

    this.mountEl.innerHTML = `
      <div class="insp-head">
        <div>
          <h2 class="insp-title">${esc(el.name || el.type.toUpperCase())}</h2>
          <div class="insp-subtitle">${el.type.toUpperCase()}${isParked ? ' • Parked Off-Canvas' : ''} • ${el.locked ? 'Locked' : 'Editable'}</div>
        </div>
        <button type="button" class="layer-act" id="insp-lock-btn" title="${el.locked ? 'Unlock' : 'Lock'}">
          ${el.locked ? UI_ICONS.lock : UI_ICONS.unlock}
        </button>
      </div>
      <div class="insp-body">
        <div class="insp-section">
          <div class="insp-sec-title">
            <span>Position &amp; Size (mm)</span>
            <button type="button" class="btn-link" id="insp-dot-snap" style="font-size:10.5px;">Dot-Snap</button>
          </div>
          <div class="field-grid-2">
            <div class="field"><label for="f-x">X (mm)</label><input id="f-x" type="number" step="0.1" value="${Number(el.x).toFixed(2)}" /></div>
            <div class="field"><label for="f-y">Y (mm)</label><input id="f-y" type="number" step="0.1" value="${Number(el.y).toFixed(2)}" /></div>
            <div class="field"><label for="f-w">Width (mm)</label><input id="f-w" type="number" step="0.1" min="1" value="${Number(el.w).toFixed(2)}" /></div>
            <div class="field"><label for="f-h">Height (mm)</label><input id="f-h" type="number" step="0.1" min="0.5" value="${Number(el.h).toFixed(2)}" /></div>
            <div class="field"><label for="f-rot">Rotate (°)</label><input id="f-rot" type="number" step="1" min="0" max="359" value="${Math.round(el.rotation || 0)}" /></div>
            <div class="field"><label>Pixels @ ${dpi}</label><input type="text" readonly value="${mmToDotsInt(el.w, dpi)}×${mmToDotsInt(el.h, dpi)} dots" style="background:#f8fafc;color:var(--text-muted);" /></div>
          </div>
        </div>
        ${specificHtml}
        <div class="insp-section">
          <div class="insp-sec-title"><span>Quick Actions</span></div>
          <div class="field-grid-2">
            <button type="button" class="btn btn-sm" id="insp-dup">${UI_ICONS.copy} Duplicate</button>
            <button type="button" class="btn btn-sm btn-danger" id="insp-del">${UI_ICONS.trash} Delete</button>
            ${isParked ? `<button type="button" class="btn btn-sm btn-primary" id="insp-bring-in" style="grid-column:span 2;">Move onto Label</button>` : ''}
          </div>
        </div>
      </div>
    `;

    // Helper for clean two-way binding
    const bindNum = (sel, key) => {
      const inp = this.mountEl.querySelector(sel);
      if (!inp) return;
      inp.addEventListener('change', () => {
        const val = Number.parseFloat(inp.value);
        if (Number.isFinite(val)) store.updateElements([el.id], { [key]: val });
      });
    };
    const bindVal = (sel, key, evt = 'change') => {
      const inp = this.mountEl.querySelector(sel);
      if (!inp) return;
      inp.addEventListener(evt, () => store.updateElements([el.id], { [key]: inp.value }));
    };
    const bindChk = (sel, key) => {
      const inp = this.mountEl.querySelector(sel);
      if (!inp) return;
      inp.addEventListener('change', () => store.updateElements([el.id], { [key]: inp.checked }));
    };

    bindNum('#f-x', 'x');
    bindNum('#f-y', 'y');
    bindNum('#f-w', 'w');
    bindNum('#f-h', 'h');
    bindNum('#f-rot', 'rotation');
    bindNum('#f-fsize', 'fontSize');
    bindNum('#f-lh', 'lineHeight');
    bindNum('#f-ls', 'letterSpacing');
    bindNum('#f-borderw', 'borderWidth');
    bindNum('#f-rad', 'borderRadius');
    bindNum('#f-pad', 'padding');
    bindNum('#f-bc-mod', 'moduleWidth');
    bindNum('#f-bc-ts', 'textSize');
    bindNum('#f-sstart', 'serialStart');
    bindNum('#f-sstep', 'serialStep');
    bindNum('#f-spad', 'serialPad');
    bindNum('#f-odays', 'offsetDays');
    bindNum('#f-omonths', 'offsetMonths');
    bindNum('#f-strokew', 'strokeWidth');

    bindVal('#f-text', 'text', 'input');
    bindVal('#f-font', 'fontFamily');
    bindVal('#f-valign', 'vAlign');
    bindVal('#f-align', 'align');
    bindVal('#f-bc-type', 'symbology');
    bindVal('#f-bc-data', 'data', 'change');
    bindVal('#f-bind', 'bindColumn');
    bindVal('#f-qr-type', 'symbology');
    bindVal('#f-qr-data', 'data', 'change');
    bindVal('#f-qr-ec', 'ecLevel');
    bindVal('#f-dither', 'ditherMode');
    bindVal('#f-fit', 'fit');
    bindVal('#f-submode', 'subMode');
    bindVal('#f-prefix', 'prefix', 'change');
    bindVal('#f-suffix', 'suffix', 'change');
    bindVal('#f-datefmt', 'dateFormat');
    bindVal('#f-dash', 'dashStyle');
    bindVal('#f-orient', 'orientation');
    bindVal('#f-shape', 'shapeKind');
    bindVal('#f-fill', 'fill');

    bindChk('#f-wrap', 'wordWrap');
    bindChk('#f-invert', 'invert');
    bindChk('#f-autofit', 'autoFit');
    bindChk('#f-bold', 'bold');
    bindChk('#f-bc-show', 'showText');
    bindChk('#f-thinv', 'headerInvert');

    const threshEl = this.mountEl.querySelector('#f-thresh');
    if (threshEl) threshEl.addEventListener('change', () => store.updateElements([el.id], { threshold: Number(threshEl.value) }));
    const conEl = this.mountEl.querySelector('#f-contrast');
    if (conEl) conEl.addEventListener('change', () => store.updateElements([el.id], { contrast: Number(conEl.value) }));
    const briEl = this.mountEl.querySelector('#f-bright');
    if (briEl) briEl.addEventListener('change', () => store.updateElements([el.id], { brightness: Number(briEl.value) }));

    const tblEl = this.mountEl.querySelector('#f-tbl-data');
    if (tblEl) {
      tblEl.addEventListener('change', () => {
        const parsed = tblEl.value.split(/\r?\n/).filter(Boolean).map((line) => line.split('|').map((c) => c.trim()));
        if (parsed.length) store.updateElements([el.id], { cells: parsed });
      });
    }

    this.mountEl.querySelectorAll('[data-insert]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const token = btn.dataset.insert;
        store.updateElements([el.id], (item) => {
          item.text = `${item.text || ''}${item.text ? ' ' : ''}${token}`;
        });
      });
    });

    this.mountEl.querySelector('#btn-snap-bc')?.addEventListener('click', () => {
      const snap = snapBarcodeModuleMm(Number(el.moduleWidth || 0.25), dpi, 2);
      store.updateElements([el.id], { moduleWidth: Number(snap.mm.toFixed(4)), dotSnapped: true });
      showToast(`Barcode X-dim snapped to ${snap.dots} exact dots (${snap.mm.toFixed(3)} mm)`, 'good');
    });

    this.mountEl.querySelector('#insp-dot-snap')?.addEventListener('click', () => {
      store.updateElements([el.id], (item) => {
        item.x = Number(dotsToMm(mmToDotsInt(item.x, dpi), dpi).toFixed(2));
        item.y = Number(dotsToMm(mmToDotsInt(item.y, dpi), dpi).toFixed(2));
      });
      showToast(`Snapped position to ${dpi} DPI dot grid`, 'good');
    });

    this.mountEl.querySelector('#insp-lock-btn')?.addEventListener('click', () => {
      store.updateElements([el.id], { locked: !el.locked });
    });
    this.mountEl.querySelector('#insp-dup')?.addEventListener('click', () => store.duplicateSelected());
    this.mountEl.querySelector('#insp-del')?.addEventListener('click', () => store.deleteSelected());
    this.mountEl.querySelector('#insp-bring-in')?.addEventListener('click', () => {
      store.updateElements([el.id], { x: 2, y: 2 });
    });
  }

  bindLayerEvents() {
    this.mountEl.querySelectorAll('[data-layer-id]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        store.setSelection([row.dataset.layerId]);
      });
    });
    this.mountEl.querySelectorAll('[data-vis]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.vis;
        store.updateElements([id], (item) => { item.hidden = !item.hidden; });
      });
    });
    this.mountEl.querySelectorAll('[data-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.lock;
        store.updateElements([id], (item) => { item.locked = !item.locked; });
      });
    });
  }
}
