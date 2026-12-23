/**
 * Tagmint First-Run Full-Screen Setup Wizard (2 Steps, ZERO dummy defaults):
 * Step 1: Printer Setup — auto-search installed OS/USB printers + scan LAN (TCP 9100) + manual IP probe.
 * Step 2: Barcode Tag Setup — physical label dimensions, columns, gap, sensor, DPI, print language -> clean blank canvas.
 */

import { store, showToast } from '../state/store.js';
import { UI_ICONS } from '../data/icons.js';
import { SIZE_PRESETS, makeId } from '../data/presets.js';
import { PRINT_MODES, DPI_OPTIONS, detectProfileFromName } from '../engine/printerProfiles.js';
import { mmToDotsInt } from '../engine/units.js';

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class SetupWizardController {
  constructor(mountEl, { onComplete, onImportTmint, onCancel } = {}) {
    this.mountEl = mountEl;
    this.onComplete = onComplete || (() => {});
    this.onImportTmint = onImportTmint || (() => {});
    this.onCancel = onCancel || null;

    this.step = 1;
    this.scanningOs = false;
    this.scanningLan = false;
    this.lanSubnets = [];
    this.lanError = '';
    this.osError = '';
    this.manualIp = '';
    this.manualPort = 9100;
    this.manualLang = 'zpl';
    this.manualDpi = 203;
    this.manualTesting = false;

    this.selectedPrinter = store.getActivePrinter()?.isOfflinePlaceholder ? null : store.getActivePrinter();
    this.useOffline = false;

    const activeDoc = store.getActiveDoc();
    this.tagConfig = {
      name: '',
      width: Number(activeDoc?.width || 50),
      height: Number(activeDoc?.height || 25),
      columns: Number(activeDoc?.columns || 1),
      colSpacing: Number(activeDoc?.colSpacing ?? 2),
      rows: Number(activeDoc?.rows || 1),
      rowSpacing: Number(activeDoc?.rowSpacing ?? 2),
      sheetMode: activeDoc?.sheetMode || 'roll',
      sensorType: activeDoc?.sensorType || 'gap',
      gapHeight: Number(activeDoc?.gapHeight ?? 2.5),
      cornerRadius: Number(activeDoc?.cornerRadius ?? 1.5),
      dpi: Number(this.selectedPrinter?.dpi || store.printSettings.dpi || 203),
      printMode: this.selectedPrinter?.language || store.printSettings.printMode || 'zpl',
      mediaType: this.selectedPrinter?.mediaType || 'transfer',
      unit: 'mm'
    };
  }

  open() {
    this.step = 1;
    this.mountEl.hidden = false;
    this.render();
    this.scanInstalledPrinters();
    if (store.desktop?.getLocalSubnets) {
      store.desktop.getLocalSubnets().then((subs) => {
        this.lanSubnets = subs || [];
        if (this.step === 1) this.renderLanHint();
      }).catch(() => {});
    }
  }

  hide() {
    this.mountEl.hidden = true;
  }

  async scanInstalledPrinters() {
    this.scanningOs = true;
    this.osError = '';
    if (this.step === 1) this.render();

    if (!store.desktop?.listPrinters) {
      this.scanningOs = false;
      this.osError = 'Automatic OS/USB printer search runs inside the macOS & Windows Tagmint desktop app.';
      if (this.step === 1) this.render();
      return;
    }

    try {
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
          connection: p.connection || 'USB / OS Driver',
          state: p.state || 'ready',
          stateLabel: p.stateLabel || 'Installed',
          jobCount: p.jobCount || 0,
          isDefault: Boolean(p.isDefault),
          isSimulated: false
        };
      });
      if (!this.selectedPrinter && store.systemPrinters.length) {
        const def = store.systemPrinters.find((p) => p.isDefault) || store.systemPrinters[0];
        this.selectPrinter(def, false);
      }
      store.emit('printer', { skipSave: true });
    } catch (err) {
      this.osError = err.message || 'Could not enumerate OS printers.';
    }
    this.scanningOs = false;
    if (this.step === 1) this.render();
  }

  async scanLanPrinters(subnetOverride = null) {
    this.scanningLan = true;
    this.lanError = '';
    if (this.step === 1) this.render();

    if (!store.desktop?.discoverLanPrinters) {
      this.scanningLan = false;
      this.lanError = 'LAN subnet discovery requires the macOS or Windows Tagmint desktop app.';
      if (this.step === 1) this.render();
      return;
    }

    try {
      const res = await store.desktop.discoverLanPrinters(subnetOverride);
      const hits = res?.printers || [];
      store.lanPrinters = hits.map((p) => ({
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
        identityRaw: p.identityRaw,
        isSimulated: false
      }));
      if (store.lanPrinters.length) {
        showToast(`Found ${store.lanPrinters.length} network printer(s) over LAN`, 'good');
      } else {
        showToast(`No TCP:9100 printers found on ${(res?.subnets || []).join(', ') || 'local network'}`, 'info', 3400);
      }
      store.emit('printer', { skipSave: true });
    } catch (err) {
      this.lanError = err.message || 'LAN scan failed.';
    }
    this.scanningLan = false;
    if (this.step === 1) this.render();
  }

  async testAndAddManualIp() {
    const host = this.manualIp.trim();
    if (!host) {
      showToast('Enter a printer IP address (e.g. 192.168.1.50)', 'warn');
      return;
    }
    this.manualTesting = true;
    this.render();

    if (!store.desktop?.probeIpPrinter) {
      // Allow adding offline LAN record when configuring manually
      const p = {
        id: makeId('lan'),
        name: `LAN Printer (${host})`,
        brand: 'Network LAN',
        host,
        port: Number(this.manualPort || 9100),
        language: this.manualLang,
        dpi: Number(this.manualDpi || 203),
        maxWidthMm: 108,
        connection: `LAN ${host}:${this.manualPort || 9100}`,
        state: 'warning',
        stateLabel: 'Unverified (Web)',
        isCustom: true
      };
      store.lanPrinters.unshift(p);
      this.selectPrinter(p, false);
      this.manualTesting = false;
      this.render();
      showToast(`Saved ${host}:${this.manualPort}. Live status works inside the desktop app.`, 'info');
      return;
    }

    try {
      const res = await store.desktop.probeIpPrinter({
        host,
        port: Number(this.manualPort || 9100),
        language: this.manualLang
      });
      const p = {
        id: `lan-${host}-${this.manualPort || 9100}`,
        name: res.identityRaw ? `${res.identityRaw.split(',')[0]} (${host})` : `LAN Printer (${host})`,
        brand: res.identityRaw ? 'Zebra' : 'Network LAN',
        host,
        port: Number(this.manualPort || 9100),
        language: res.identityRaw ? 'zpl' : this.manualLang,
        dpi: Number(this.manualDpi || 203),
        maxWidthMm: 108,
        connection: `LAN ${host}:${this.manualPort || 9100}`,
        state: res.state,
        stateLabel: res.stateLabel,
        latencyMs: res.latencyMs,
        isCustom: true
      };
      store.lanPrinters = [p, ...store.lanPrinters.filter((x) => x.id !== p.id)];
      this.selectPrinter(p, false);
      if (res.reachable) showToast(`Connected to ${p.name} — ${res.stateLabel} (${res.latencyMs} ms)`, 'good', 3400);
      else showToast(`${host}:${this.manualPort} unreachable — added anyway for later`, 'warn', 3600);
    } catch (err) {
      showToast(`Probe failed: ${err.message}`, 'bad');
    }
    this.manualTesting = false;
    this.render();
  }

  selectPrinter(printer, rerender = true) {
    this.selectedPrinter = printer;
    this.useOffline = false;
    if (printer) {
      this.tagConfig.dpi = Number(printer.dpi || 203);
      this.tagConfig.printMode = printer.language || 'zpl';
      this.tagConfig.mediaType = printer.mediaType === 'sheet' ? 'direct' : (printer.mediaType || 'transfer');
    }
    if (rerender) this.render();
  }

  renderLanHint() {
    const el = this.mountEl.querySelector('#wiz-lan-hint');
    if (el) {
      el.textContent = this.lanSubnets.length
        ? `Detected local subnet(s): ${this.lanSubnets.map((s) => `${s.prefix}.0/24`).join(', ')}`
        : 'Scans TCP port 9100 (Zebra, TSC, Godex, Sato, Honeywell, Xprinter, Epson LAN printers)';
    }
  }

  render() {
    const osList = store.systemPrinters || [];
    const lanList = store.lanPrinters || [];
    const savedCustom = (store.customPrinters || []).filter((p) => !osList.some((x) => x.id === p.id) && !lanList.some((x) => x.id === p.id));

    this.mountEl.innerHTML = `
      <div class="wizard-shell" role="dialog" aria-modal="true" aria-labelledby="wiz-title">
        <header class="wizard-topbar">
          <div class="wizard-brand">
            <img src="./tagmint-wordmark.png" alt="Tagmint — Barcode Label Print" class="brand-wordmark-hero" />
          </div>
          <ol class="wizard-steps" aria-label="Setup steps">
            <li class="${this.step === 1 ? 'active' : 'done'}"><span class="step-num">1</span> Printer Setup</li>
            <li class="step-sep" aria-hidden="true"></li>
            <li class="${this.step === 2 ? 'active' : ''}"><span class="step-num">2</span> Barcode Tag Setup</li>
          </ol>
          <div class="wizard-top-actions">
            <button type="button" class="btn btn-sm" id="wiz-open-tmint">${UI_ICONS.upload} Open .tmint</button>
            ${this.onCancel && store.setupComplete ? `<button type="button" class="btn btn-sm" id="wiz-close">Back to Editor</button>` : ''}
          </div>
        </header>

        <main class="wizard-body">
          ${this.step === 1 ? this.renderStep1(osList, lanList, savedCustom) : this.renderStep2()}
        </main>

        <footer class="wizard-footer">
          <div class="wizard-foot-left" id="wiz-foot-summary">
            ${this.step === 1
              ? (this.selectedPrinter
                ? `<span class="printer-dot ${this.selectedPrinter.state === 'error' ? 'bad' : this.selectedPrinter.state === 'warning' || this.selectedPrinter.state === 'offline' ? 'warn' : ''}"></span> Selected: <strong>${esc(this.selectedPrinter.name)}</strong> (${esc((this.selectedPrinter.language || 'pdf').toUpperCase())} • ${this.selectedPrinter.dpi} DPI)`
                : this.useOffline
                  ? `<span class="printer-dot warn"></span> <strong>Offline Design Mode</strong> (PDF / .tmint export)`
                  : `No printer selected yet — choose one above or continue in Offline Mode`)
              : `Next: opens a <strong>clean blank ${this.tagConfig.width}×${this.tagConfig.height} mm</strong> tag canvas`}
          </div>
          <div class="wizard-foot-right">
            ${this.step === 1 ? `
              <button type="button" class="btn" id="wiz-offline">Skip (Offline / PDF)</button>
              <button type="button" class="btn btn-primary" id="wiz-next" ${!this.selectedPrinter && !this.useOffline ? 'disabled' : ''}>
                Continue to Barcode Tag Setup →
              </button>
            ` : `
              <button type="button" class="btn" id="wiz-back">← Back to Printer Setup</button>
              <button type="button" class="btn btn-primary" id="wiz-finish">
                Launch Tagmint Editor →
              </button>
            `}
          </div>
        </footer>
      </div>
    `;

    this.bindEvents(osList, lanList, savedCustom);
  }

  renderStep1(osList, lanList, savedCustom) {
    const badgeClass = (st) => st === 'error' || st === 'offline' ? 'bad' : st === 'warning' ? 'warn' : 'good';

    const printerCard = (p) => {
      const sel = !this.useOffline && this.selectedPrinter?.id === p.id;
      return `
        <button type="button" class="wiz-printer-card${sel ? ' selected' : ''}" data-pick="${esc(p.id)}">
          <div class="wiz-printer-info">
            <div class="wiz-printer-name">${esc(p.name)}</div>
            <div class="wiz-printer-meta">
              ${esc(p.connection || 'USB / Driver')} • ${esc(p.brand || 'Thermal')} • ${p.dpi} DPI
              ${p.jobCount ? ` • ${p.jobCount} queued` : ''}
            </div>
          </div>
          <div class="wiz-printer-badges">
            <span class="rib-badge ${badgeClass(p.state)}">● ${esc(p.stateLabel || 'Ready')}</span>
            <span class="pill-lang">${esc((p.language || 'pdf').toUpperCase())}</span>
          </div>
        </button>
      `;
    };

    return `
      <div class="wiz-intro">
        <h1 id="wiz-title">Connect Your Label Printer</h1>
        <p>Tagmint searches your installed USB/system printers and scans your local LAN network. Nothing is pre-configured with dummy data.</p>
      </div>

      <div class="wiz-grid-2">
        <!-- Installed OS / USB Printers -->
        <section class="wiz-panel">
          <div class="wiz-panel-head">
            <div>
              <h2>Installed Printers (USB / System)</h2>
              <span class="wiz-sub">Discovered from macOS CUPS / Windows Spooler</span>
            </div>
            <button type="button" class="btn btn-sm" id="wiz-scan-os" ${this.scanningOs ? 'disabled' : ''}>
              ${UI_ICONS.refresh} ${this.scanningOs ? 'Searching…' : 'Search Again'}
            </button>
          </div>
          <div class="wiz-list">
            ${this.scanningOs ? `<div class="wiz-empty">Scanning installed printers…</div>`
              : osList.length ? osList.map(printerCard).join('')
                : `<div class="wiz-empty">${this.osError ? esc(this.osError) : 'No installed printers found. Plug in your USB printer, install its driver, and click <strong>Search Again</strong>.'}</div>`}
            ${savedCustom.length ? `<div class="wiz-group-lbl">Saved Printers</div>${savedCustom.map(printerCard).join('')}` : ''}
          </div>
        </section>

        <!-- Find Printers Over LAN -->
        <section class="wiz-panel">
          <div class="wiz-panel-head">
            <div>
              <h2>Find Printers Over LAN</h2>
              <span class="wiz-sub" id="wiz-lan-hint">${this.lanSubnets.length ? `Detected local subnet(s): ${this.lanSubnets.map((s) => `${s.prefix}.0/24`).join(', ')}` : 'Scans TCP port 9100 on your local network'}</span>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="wiz-scan-lan" ${this.scanningLan ? 'disabled' : ''}>
              ${UI_ICONS.refresh} ${this.scanningLan ? 'Scanning LAN…' : 'Scan LAN'}
            </button>
          </div>
          <div class="wiz-list">
            ${this.scanningLan ? `<div class="wiz-empty">Scanning subnet port 9100 &amp; probing thermal printers…</div>`
              : lanList.length ? lanList.map(printerCard).join('')
                : `<div class="wiz-empty">${this.lanError ? esc(this.lanError) : 'Click <strong>Scan LAN</strong> to auto-discover Wi-Fi / Ethernet thermal printers, or add an IP address below.'}</div>`}
          </div>

          <div class="wiz-manual-ip">
            <div class="wiz-group-lbl" style="margin-top:0;">Add Printer by IP Address</div>
            <div class="wiz-ip-row">
              <input id="wiz-ip" type="text" placeholder="192.168.1.50" value="${esc(this.manualIp)}" aria-label="Printer IP address" />
              <input id="wiz-port" type="number" value="${this.manualPort}" aria-label="Port" style="width:74px;" />
              <select id="wiz-lang" aria-label="Language" style="width:94px;">
                ${PRINT_MODES.filter((m) => m.category !== 'export').map((m) => `<option value="${m.id}" ${this.manualLang === m.id ? 'selected' : ''}>${m.shortName}</option>`).join('')}
              </select>
              <select id="wiz-dpi" aria-label="DPI" style="width:78px;">
                ${DPI_OPTIONS.map((d) => `<option value="${d}" ${Number(this.manualDpi) === d ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-sm" id="wiz-add-ip" ${this.manualTesting ? 'disabled' : ''}>${this.manualTesting ? 'Probing…' : 'Test & Add'}</button>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  renderStep2() {
    const p = this.selectedPrinter;
    const totalW = this.tagConfig.columns * this.tagConfig.width + Math.max(0, this.tagConfig.columns - 1) * this.tagConfig.colSpacing;
    const wDots = mmToDotsInt(this.tagConfig.width, this.tagConfig.dpi);
    const hDots = mmToDotsInt(this.tagConfig.height, this.tagConfig.dpi);

    return `
      <div class="wiz-intro">
        <h1 id="wiz-title">Barcode Tag Setup</h1>
        <p>
          ${p ? `Printer: <strong>${esc(p.name)}</strong> (${esc((p.language || 'zpl').toUpperCase())} • ${p.dpi} DPI) — ` : 'Offline Mode — '}
          set your real label roll dimensions to open a clean, dot-aligned workspace.
        </p>
      </div>

      <div class="wiz-grid-2 wiz-step2-grid">
        <section class="wiz-panel">
          <div class="field">
            <label for="wt-name">Tag Template Name (optional)</label>
            <input id="wt-name" type="text" placeholder="e.g. Store MRP 50x25" value="${esc(this.tagConfig.name)}" autofocus />
          </div>

          <div class="field-grid-2">
            <div class="field"><label for="wt-w">Tag Width (mm)</label><input id="wt-w" type="number" step="0.5" min="8" max="220" value="${this.tagConfig.width}" /></div>
            <div class="field"><label for="wt-h">Tag Height (mm)</label><input id="wt-h" type="number" step="0.5" min="6" max="320" value="${this.tagConfig.height}" /></div>
          </div>

          <div class="field">
            <label>Standard Tag Sizes</label>
            <div class="chip-row">
              ${SIZE_PRESETS.slice(0, 9).map((s, idx) => `<button type="button" class="chip-btn" data-wpreset="${idx}">${esc(s.name)}</button>`).join('')}
            </div>
          </div>

          <div class="field-grid-2">
            <div class="field"><label for="wt-cols">Columns Across (Up)</label><input id="wt-cols" type="number" step="1" min="1" max="10" value="${this.tagConfig.columns}" /></div>
            <div class="field"><label for="wt-cgap">Column Spacing (mm)</label><input id="wt-cgap" type="number" step="0.5" min="0" max="20" value="${this.tagConfig.colSpacing}" /></div>
            <div class="field"><label for="wt-sensor">Media Sensor</label>
              <select id="wt-sensor">
                <option value="gap" ${this.tagConfig.sensorType === 'gap' ? 'selected' : ''}>Die-Cut Gap</option>
                <option value="blackmark" ${this.tagConfig.sensorType === 'blackmark' ? 'selected' : ''}>Black Mark</option>
                <option value="continuous" ${this.tagConfig.sensorType === 'continuous' ? 'selected' : ''}>Continuous Roll</option>
              </select>
            </div>
            <div class="field"><label for="wt-gap">Gap Height (mm)</label><input id="wt-gap" type="number" step="0.5" min="0" max="15" value="${this.tagConfig.gapHeight}" /></div>
            <div class="field"><label for="wt-dpi">Printhead DPI</label>
              <select id="wt-dpi">${DPI_OPTIONS.map((d) => `<option value="${d}" ${Number(this.tagConfig.dpi) === d ? 'selected' : ''}>${d} DPI</option>`).join('')}</select>
            </div>
            <div class="field"><label for="wt-mode">Print Engine Mode</label>
              <select id="wt-mode">${PRINT_MODES.filter((m) => m.category !== 'export').map((m) => `<option value="${m.id}" ${this.tagConfig.printMode === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>
            </div>
            <div class="field"><label for="wt-media">Media Type</label>
              <select id="wt-media">
                <option value="transfer" ${this.tagConfig.mediaType === 'transfer' ? 'selected' : ''}>Ribbon (Thermal Transfer)</option>
                <option value="direct" ${this.tagConfig.mediaType === 'direct' ? 'selected' : ''}>Direct Thermal (No Ribbon)</option>
              </select>
            </div>
            <div class="field"><label for="wt-rad">Corner Radius (mm)</label><input id="wt-rad" type="number" step="0.5" min="0" max="12" value="${this.tagConfig.cornerRadius}" /></div>
          </div>
        </section>

        <section class="wiz-panel" style="align-items:center;justify-content:center;">
          <div style="width:100%;display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);">
            <span>Live Liner &amp; Die-Cut Preview</span>
            <span class="status-mono" id="wiz-dots">${wDots} × ${hDots} dots @ ${this.tagConfig.dpi} DPI</span>
          </div>
          <div class="template-preview-box" id="wiz-diagram" style="width:100%;min-height:280px;"></div>
          <div style="font-size:12px;color:var(--text-muted);text-align:center;" id="wiz-web-info">
            Total roll web width: <strong>${totalW.toFixed(1)} mm</strong> • ${this.tagConfig.columns}-up • Sensor: ${this.tagConfig.sensorType}
          </div>
        </section>
      </div>
    `;
  }

  renderDiagram() {
    const diag = this.mountEl.querySelector('#wiz-diagram');
    if (!diag) return;
    const c = this.tagConfig;
    const totalW = c.columns * c.width + Math.max(0, c.columns - 1) * c.colSpacing;
    const showCols = Math.min(c.columns, 4);
    const previewWmm = showCols * c.width + Math.max(0, showCols - 1) * c.colSpacing;
    const scale = Math.min(360 / Math.max(1, previewWmm), 200 / Math.max(1, c.height));
    const lw = c.width * scale;
    const lh = c.height * scale;
    const gap = c.colSpacing * scale;
    const rad = Math.min(c.cornerRadius * scale, Math.min(lw, lh) / 3);
    const padL = 44, padT = 38, padR = 24, padB = 26;

    let rects = '';
    for (let i = 0; i < showCols; i++) {
      const rx = padL + i * (lw + gap);
      rects += `<rect x="${rx}" y="${padT}" width="${lw}" height="${lh}" rx="${rad}" fill="#ffffff" stroke="#cfe6dc" stroke-width="1.2"/>`;
      if (i === 1 && c.colSpacing > 0) {
        rects += `<line x1="${padL + lw}" y1="${padT - 12}" x2="${rx}" y2="${padT - 12}" stroke="#239660" stroke-width="1.2"/>`;
        rects += `<text x="${padL + lw + gap / 2}" y="${padT - 16}" text-anchor="middle" font-size="10" fill="#239660" font-family="JetBrains Mono,monospace">${c.colSpacing}</text>`;
      }
    }

    diag.innerHTML = `
      <svg viewBox="0 0 ${padL + previewWmm * scale + padR} ${padT + lh + padB}" style="width:100%;max-height:280px;">
        <rect x="${padL - 5}" y="${padT - 5}" width="${previewWmm * scale + 10}" height="${lh + 10}" rx="5" fill="#dff2ec"/>
        ${rects}
        <line x1="${padL}" y1="${padT - 12}" x2="${padL + lw}" y2="${padT - 12}" stroke="#435266" stroke-width="1"/>
        <text x="${padL + lw / 2}" y="${padT - 18}" text-anchor="middle" font-size="12" fill="#212a3a" font-family="Inter,sans-serif" font-weight="600">${c.width} mm</text>
        <line x1="${padL - 12}" y1="${padT}" x2="${padL - 12}" y2="${padT + lh}" stroke="#435266" stroke-width="1"/>
        <text x="${padL - 20}" y="${padT + lh / 2}" text-anchor="middle" font-size="12" fill="#212a3a" font-family="Inter,sans-serif" font-weight="600" transform="rotate(-90 ${padL - 20} ${padT + lh / 2})">${c.height} mm</text>
      </svg>
    `;
    const dotsEl = this.mountEl.querySelector('#wiz-dots');
    if (dotsEl) dotsEl.textContent = `${mmToDotsInt(c.width, c.dpi)} × ${mmToDotsInt(c.height, c.dpi)} dots @ ${c.dpi} DPI`;
    const webEl = this.mountEl.querySelector('#wiz-web-info');
    if (webEl) webEl.innerHTML = `Total roll web width: <strong>${totalW.toFixed(1)} mm</strong> • ${c.columns}-up • Sensor: ${c.sensorType}`;
  }

  bindEvents(osList, lanList, savedCustom) {
    this.mountEl.querySelector('#wiz-open-tmint')?.addEventListener('click', () => this.onImportTmint());
    this.mountEl.querySelector('#wiz-close')?.addEventListener('click', () => { this.hide(); this.onCancel?.(); });

    if (this.step === 1) {
      const all = [...osList, ...lanList, ...savedCustom];
      this.mountEl.querySelectorAll('[data-pick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const p = all.find((x) => x.id === btn.dataset.pick);
          if (p) this.selectPrinter(p, true);
        });
      });

      this.mountEl.querySelector('#wiz-scan-os')?.addEventListener('click', () => this.scanInstalledPrinters());
      this.mountEl.querySelector('#wiz-scan-lan')?.addEventListener('click', () => this.scanLanPrinters());

      const ipEl = this.mountEl.querySelector('#wiz-ip');
      const portEl = this.mountEl.querySelector('#wiz-port');
      const langEl = this.mountEl.querySelector('#wiz-lang');
      const dpiEl = this.mountEl.querySelector('#wiz-dpi');
      if (ipEl) ipEl.addEventListener('input', () => { this.manualIp = ipEl.value; });
      if (portEl) portEl.addEventListener('change', () => { this.manualPort = Number(portEl.value) || 9100; });
      if (langEl) langEl.addEventListener('change', () => { this.manualLang = langEl.value; });
      if (dpiEl) dpiEl.addEventListener('change', () => { this.manualDpi = Number(dpiEl.value) || 203; });
      this.mountEl.querySelector('#wiz-add-ip')?.addEventListener('click', () => this.testAndAddManualIp());

      this.mountEl.querySelector('#wiz-offline')?.addEventListener('click', () => {
        this.selectedPrinter = null;
        this.useOffline = true;
        this.tagConfig.printMode = 'pdf';
        this.step = 2;
        this.render();
      });
      this.mountEl.querySelector('#wiz-next')?.addEventListener('click', () => {
        if (!this.selectedPrinter && !this.useOffline) return;
        this.step = 2;
        this.render();
      });
    } else {
      this.renderDiagram();
      const bindCfg = (sel, key, isNum = true) => {
        const el = this.mountEl.querySelector(sel);
        if (!el) return;
        const handler = () => {
          this.tagConfig[key] = isNum ? (Number(el.value) || 0) : el.value;
          this.renderDiagram();
        };
        el.addEventListener('input', handler);
        el.addEventListener('change', handler);
      };
      bindCfg('#wt-name', 'name', false);
      bindCfg('#wt-w', 'width');
      bindCfg('#wt-h', 'height');
      bindCfg('#wt-cols', 'columns');
      bindCfg('#wt-cgap', 'colSpacing');
      bindCfg('#wt-sensor', 'sensorType', false);
      bindCfg('#wt-gap', 'gapHeight');
      bindCfg('#wt-dpi', 'dpi');
      bindCfg('#wt-mode', 'printMode', false);
      bindCfg('#wt-media', 'mediaType', false);
      bindCfg('#wt-rad', 'cornerRadius');

      this.mountEl.querySelectorAll('[data-wpreset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const s = SIZE_PRESETS[Number(btn.dataset.wpreset)];
          this.tagConfig.width = s.width;
          this.tagConfig.height = s.height;
          this.tagConfig.columns = s.columns;
          this.tagConfig.colSpacing = s.colSpacing;
          this.tagConfig.cornerRadius = s.cornerRadius ?? 1.5;
          this.tagConfig.sheetMode = s.sheetMode || 'roll';
          this.render();
        });
      });

      this.mountEl.querySelector('#wiz-back')?.addEventListener('click', () => {
        this.step = 1;
        this.render();
      });
      this.mountEl.querySelector('#wiz-finish')?.addEventListener('click', () => {
        if (this.tagConfig.width < 8 || this.tagConfig.height < 6) {
          showToast('Tag dimensions must be at least 8 × 6 mm', 'warn');
          return;
        }
        store.completeSetup({
          printer: this.useOffline ? null : this.selectedPrinter,
          tagConfig: { ...this.tagConfig }
        });
        this.hide();
        this.onComplete();
        showToast(
          this.selectedPrinter
            ? `Ready! Configured ${this.selectedPrinter.name} • ${this.tagConfig.width}×${this.tagConfig.height} mm`
            : `Opened clean ${this.tagConfig.width}×${this.tagConfig.height} mm tag canvas`,
          'good',
          3200
        );
      });
    }
  }
}
