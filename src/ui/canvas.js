/**
 * Interactive Label Canvas Engine with dynamic mm/in/dot rulers,
 * off-canvas scratchpad parking, magnetic snap guides, multi-select marquee,
 * 8-handle resize, rotation handle, inline text editing, and live 1-bit thermal preview.
 */

import { store, showToast } from '../state/store.js';
import { generateBarcodeSVG } from '../engine/barcodeEngine.js';
import { resolveElementValue } from '../engine/variableResolver.js';
import { renderLabelCanvas } from '../engine/thermalRenderer.js';
import { getSymbolById } from '../data/icons.js';
import { mmToDotsInt, dotsToMm, MM_PER_INCH, clamp } from '../engine/units.js';

const PX_PER_MM_BASE = 2.6; // ~66dpi base, scaled by zoom (default zoom 3.4 -> crisp large 50×25 label!)

export class LabelCanvasController {
  constructor(mountEl, { onCursorMove, onEditRequest, onOpenData } = {}) {
    this.mountEl = mountEl;
    this.onCursorMove = onCursorMove || (() => {});
    this.onEditRequest = onEditRequest || (() => {});
    this.onOpenData = onOpenData || (() => {});

    this.spaceHeld = false;
    this.dragState = null;
    this.editingId = null;
    this.contextMenuEl = null;
    this.monoToken = 0;

    this.buildDOM();
    this.bindEvents();
    this.render();
  }

  buildDOM() {
    this.mountEl.innerHTML = `
      <div class="ruler-corner" id="ruler-corner" title="Unit">mm</div>
      <canvas class="ruler-x" id="ruler-x" aria-hidden="true"></canvas>
      <canvas class="ruler-y" id="ruler-y" aria-hidden="true"></canvas>
      <div class="canvas-viewport" id="canvas-viewport" tabindex="0" aria-label="Label design canvas">
        <div class="canvas-stage" id="canvas-stage">
          <div class="label-paper" id="label-paper">
            <div class="label-paper-bg" id="label-paper-bg">
              <div class="label-grid-overlay" id="label-grid-overlay"></div>
              <div class="safe-margin-guide" id="safe-margin-guide"></div>
            </div>
            <img class="mono-preview-img" id="mono-preview-img" alt="" hidden />
            <div id="elements-layer"></div>
            <div id="guides-layer"></div>
            <div class="scratchpad-hint" id="scratchpad-hint">Drag items outside the white label to park them off-canvas (never printed)</div>
          </div>
        </div>
        <div class="marquee-box" id="marquee-box" hidden></div>
      </div>
    `;

    this.cornerEl = this.mountEl.querySelector('#ruler-corner');
    this.rulerX = this.mountEl.querySelector('#ruler-x');
    this.rulerY = this.mountEl.querySelector('#ruler-y');
    this.viewport = this.mountEl.querySelector('#canvas-viewport');
    this.stage = this.mountEl.querySelector('#canvas-stage');
    this.paper = this.mountEl.querySelector('#label-paper');
    this.paperBg = this.mountEl.querySelector('#label-paper-bg');
    this.gridOverlay = this.mountEl.querySelector('#label-grid-overlay');
    this.safeGuide = this.mountEl.querySelector('#safe-margin-guide');
    this.monoImg = this.mountEl.querySelector('#mono-preview-img');
    this.elLayer = this.mountEl.querySelector('#elements-layer');
    this.guidesLayer = this.mountEl.querySelector('#guides-layer');
    this.marqueeEl = this.mountEl.querySelector('#marquee-box');
    this.scratchHint = this.mountEl.querySelector('#scratchpad-hint');

    this.ro = new ResizeObserver(() => {
      if (store.autoFitPending) {
        this.fitToScreen();
      } else {
        this.drawRulers();
      }
    });
    this.ro.observe(this.viewport);
  }

  pxPerMm() {
    return PX_PER_MM_BASE * store.zoom;
  }

  mmToScreen(mm) {
    return mm * this.pxPerMm();
  }

  screenToLabelMm(clientX, clientY) {
    const vpRect = this.viewport.getBoundingClientRect();
    const scale = this.pxPerMm();
    const xPx = clientX - vpRect.left - store.panX;
    const yPx = clientY - vpRect.top - store.panY;
    return { x: xPx / scale, y: yPx / scale };
  }

  fitToScreen() {
    const doc = store.getActiveDoc();
    const vpW = this.viewport.clientWidth || 720;
    const vpH = this.viewport.clientHeight || 480;
    // Fit label plus any off-canvas parked items cleanly with comfortable breathing room
    const bounds = { minX: 0, minY: 0, maxX: doc.width, maxY: doc.height };
    for (const el of doc.elements || []) {
      if (el.hidden) continue;
      bounds.minX = Math.min(bounds.minX, el.x);
      bounds.minY = Math.min(bounds.minY, el.y);
      bounds.maxX = Math.max(bounds.maxX, el.x + el.w);
      bounds.maxY = Math.max(bounds.maxY, el.y + el.h);
    }
    const contentW = bounds.maxX - bounds.minX;
    const contentH = bounds.maxY - bounds.minY;
    const padX = Math.max(56, vpW * 0.09);
    const padY = Math.max(54, vpH * 0.11);
    const scaleX = (vpW - padX) / (contentW * PX_PER_MM_BASE);
    const scaleY = (vpH - padY) / (contentH * PX_PER_MM_BASE);
    store.zoom = clamp(Math.min(scaleX, scaleY), 0.35, 6.0);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    store.panX = Math.round(vpW / 2 - centerX * this.pxPerMm());
    store.panY = Math.round(vpH / 2 - centerY * this.pxPerMm());
    store.autoFitPending = false;
    this.applyTransform();
    this.renderElements();
    this.drawRulers();
    store.emit('zoom');
  }

  setZoom(nextZoom, anchorClientX = null, anchorClientY = null) {
    const clamped = clamp(nextZoom, 0.35, 8.0);
    const vpRect = this.viewport.getBoundingClientRect();
    const ax = anchorClientX !== null ? anchorClientX - vpRect.left : vpRect.width / 2;
    const ay = anchorClientY !== null ? anchorClientY - vpRect.top : vpRect.height / 2;
    const oldScale = this.pxPerMm();
    const labelX = (ax - store.panX) / oldScale;
    const labelY = (ay - store.panY) / oldScale;
    store.zoom = clamped;
    const newScale = this.pxPerMm();
    store.panX = ax - labelX * newScale;
    store.panY = ay - labelY * newScale;
    this.applyTransform();
    this.renderElements();
    this.drawRulers();
    store.emit('zoom');
  }

  applyTransform() {
    const doc = store.getActiveDoc();
    const wPx = doc.width * this.pxPerMm();
    const hPx = doc.height * this.pxPerMm();
    const radPx = (Number(doc.cornerRadius || 0)) * this.pxPerMm();

    this.stage.style.transform = `translate(${store.panX}px, ${store.panY}px)`;
    this.paper.style.width = `${wPx}px`;
    this.paper.style.height = `${hPx}px`;
    this.paper.style.borderRadius = `${radPx}px`;
    this.paper.style.transform = store.viewRotation ? `rotate(${store.viewRotation}deg)` : '';
    this.paperBg.style.borderRadius = `${radPx}px`;
    this.paperBg.style.background = doc.background || '#ffffff';

    if (store.showGrid) {
      const step = this.pxPerMm() * (doc.width >= 80 ? 5 : 2);
      const major = step * 5;
      this.gridOverlay.style.backgroundImage = `
        linear-gradient(to right, rgba(29,92,229,0.09) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(29,92,229,0.09) 1px, transparent 1px),
        linear-gradient(to right, rgba(29,92,229,0.18) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(29,92,229,0.18) 1px, transparent 1px)
      `;
      this.gridOverlay.style.backgroundSize = `${step}px ${step}px, ${step}px ${step}px, ${major}px ${major}px, ${major}px ${major}px`;
    } else if (store.showDotGrid) {
      const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
      const dotMm = 25.4 / dpi;
      const dotPx = dotMm * this.pxPerMm();
      if (dotPx >= 2.8) {
        this.gridOverlay.style.backgroundImage = 'radial-gradient(rgba(15,23,42,0.18) 0.8px, transparent 0.8px)';
        this.gridOverlay.style.backgroundSize = `${dotPx}px ${dotPx}px`;
      } else {
        this.gridOverlay.style.backgroundImage = '';
      }
    } else {
      this.gridOverlay.style.backgroundImage = '';
    }

    const safe = Number(doc.safeMargin || 0) * this.pxPerMm();
    if (store.showAuxiliary && safe > 0) {
      this.safeGuide.style.display = 'block';
      this.safeGuide.style.inset = `${safe}px`;
      this.safeGuide.style.borderRadius = `${Math.max(0, radPx - safe * 0.5)}px`;
    } else {
      this.safeGuide.style.display = 'none';
    }

    this.scratchHint.style.display = store.showAuxiliary ? 'block' : 'none';
  }

  drawRulers(cursorMm = null) {
    const doc = store.getActiveDoc();
    const unit = doc.unit || 'mm';
    const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
    this.cornerEl.textContent = unit;

    const dpr = window.devicePixelRatio || 1;
    const scale = this.pxPerMm();

    const drawAxis = (canvas, isHorizontal, lengthPx, panPx) => {
      const w = isHorizontal ? lengthPx : 22;
      const h = isHorizontal ? 22 : lengthPx;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);

      // Compute friendly tick spacing
      let unitPerMm = 1;
      if (unit === 'in') unitPerMm = 1 / MM_PER_INCH;
      else if (unit === 'dots') unitPerMm = dpi / MM_PER_INCH;
      const pxPerUnit = scale / unitPerMm;

      let stepUnit = 10;
      if (unit === 'in') stepUnit = pxPerUnit > 90 ? 0.25 : pxPerUnit > 40 ? 0.5 : 1;
      else if (unit === 'dots') stepUnit = pxPerUnit > 2 ? 40 : pxPerUnit > 0.9 ? 80 : 160;
      else stepUnit = pxPerUnit > 14 ? 5 : pxPerUnit > 6 ? 10 : pxPerUnit > 2.5 ? 20 : 50;

      const subDiv = unit === 'in' ? 4 : stepUnit >= 5 ? 5 : 2;
      const minorUnit = stepUnit / subDiv;
      const startUnit = Math.floor((-panPx / scale) * unitPerMm / minorUnit) * minorUnit;
      const endUnit = Math.ceil(((lengthPx - panPx) / scale) * unitPerMm / minorUnit) * minorUnit;

      ctx.strokeStyle = '#94a3b8';
      ctx.fillStyle = '#475569';
      ctx.font = '500 9px "JetBrains Mono", monospace';

      for (let u = startUnit; u <= endUnit; u += minorUnit) {
        const mm = u / unitPerMm;
        const pos = Math.round(mm * scale + panPx) + 0.5;
        if (pos < -10 || pos > lengthPx + 10) continue;
        const isMajor = Math.abs(Math.round(u / stepUnit) * stepUnit - u) < minorUnit * 0.05;
        const tickLen = isMajor ? 11 : 5;
        ctx.beginPath();
        if (isHorizontal) {
          ctx.moveTo(pos, h);
          ctx.lineTo(pos, h - tickLen);
        } else {
          ctx.moveTo(w, pos);
          ctx.lineTo(w - tickLen, pos);
        }
        ctx.stroke();

        if (isMajor) {
          const label = Number.isInteger(u) ? String(u) : u.toFixed(2).replace(/\.?0+$/, '');
          if (isHorizontal) {
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(label, pos + 2, 2);
          } else {
            ctx.save();
            ctx.translate(2, pos + 2);
            ctx.rotate(Math.PI / 2);
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(label, 0, -9);
            ctx.restore();
          }
        }
      }

      // Highlight label span softly
      const spanLen = isHorizontal ? doc.width * scale : doc.height * scale;
      ctx.fillStyle = 'rgba(29,92,229,0.12)';
      if (isHorizontal) ctx.fillRect(panPx, h - 3, spanLen, 3);
      else ctx.fillRect(w - 3, panPx, 3, spanLen);

      // Cursor hairline
      if (cursorMm) {
        const cp = (isHorizontal ? cursorMm.x : cursorMm.y) * scale + panPx;
        ctx.strokeStyle = '#1d5ce5';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (isHorizontal) { ctx.moveTo(cp, 0); ctx.lineTo(cp, h); }
        else { ctx.moveTo(0, cp); ctx.lineTo(w, cp); }
        ctx.stroke();
      }
    };

    const show = store.showRulers;
    this.rulerX.style.display = show ? 'block' : 'none';
    this.rulerY.style.display = show ? 'block' : 'none';
    this.cornerEl.style.display = show ? 'grid' : 'none';
    this.mountEl.style.gridTemplateColumns = show ? '22px minmax(0, 1fr)' : '0 minmax(0, 1fr)';
    this.mountEl.style.gridTemplateRows = show ? '22px minmax(0, 1fr)' : '0 minmax(0, 1fr)';

    if (show) {
      drawAxis(this.rulerX, true, this.viewport.clientWidth, store.panX);
      drawAxis(this.rulerY, false, this.viewport.clientHeight, store.panY);
    }
  }

  async updateMonoPreview() {
    if (!store.previewMono) {
      this.monoImg.hidden = true;
      return;
    }
    const token = ++this.monoToken;
    const doc = store.getActiveDoc();
    const row = store.getActivePreviewRow();
    const canvas = await renderLabelCanvas(doc, {
      dpi: Number(store.printSettings.dpi || doc.dpi || 203),
      row,
      serialIndex: Math.max(0, store.previewRowIndex),
      monochrome: true,
      ditherMode: store.printSettings.ditherMode || 'threshold',
      threshold: Number(store.printSettings.threshold ?? 168),
      strokeBoost: Number(store.printSettings.strokeBoost ?? 0),
      clipRounded: true
    });
    if (token !== this.monoToken) return;
    this.monoImg.src = canvas.toDataURL('image/png');
    this.monoImg.hidden = false;
  }

  render() {
    if (store.autoFitPending) {
      this.fitToScreen();
      return;
    }
    this.applyTransform();
    this.renderElements();
    this.drawRulers();
    this.updateMonoPreview();
  }

  renderElements() {
    const doc = store.getActiveDoc();
    const scale = this.pxPerMm();
    const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
    const previewRow = store.getActivePreviewRow();
    const serialIndex = Math.max(0, store.previewRowIndex);

    this.elLayer.innerHTML = '';
    const fragment = document.createDocumentFragment();

    for (const el of doc.elements) {
      if (el.hidden) continue;
      const isSelected = store.selectedIds.includes(el.id);
      const isOffCanvas =
        el.x >= doc.width || el.y >= doc.height || el.x + el.w <= 0 || el.y + el.h <= 0;

      const node = document.createElement('div');
      node.className = `canvas-el${isSelected ? ' selected' : ''}${isOffCanvas ? ' off-canvas' : ''}${el.locked ? ' locked' : ''}`;
      node.dataset.id = el.id;
      node.style.left = `${el.x * scale}px`;
      node.style.top = `${el.y * scale}px`;
      node.style.width = `${el.w * scale}px`;
      node.style.height = `${el.h * scale}px`;
      if (el.rotation) {
        node.style.transform = `rotate(${el.rotation}deg)`;
        node.style.transformOrigin = 'center center';
      }

      const inner = document.createElement('div');
      inner.className = 'canvas-el-inner';

      if (el.type === 'text' || el.type === 'date') {
        const value = resolveElementValue(el, { row: previewRow, serialIndex });
        if (this.editingId === el.id) {
          const ta = document.createElement('textarea');
          ta.className = 'canvas-inline-editor';
          ta.value = el.text || el.data || '';
          const fontPx = Math.max(7, (Number(el.fontSize || 7) * 25.4 / 72) * scale);
          ta.style.fontFamily = el.fontFamily || 'Inter, Arial, sans-serif';
          ta.style.fontSize = `${fontPx}px`;
          ta.style.fontWeight = el.bold ? '700' : '500';
          ta.style.textAlign = el.align || 'left';
          ta.style.lineHeight = String(el.lineHeight || 1.1);
          ta.addEventListener('blur', () => this.finishInlineEdit(el.id, ta.value));
          ta.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') this.finishInlineEdit(el.id, el.text || '');
            e.stopPropagation();
          });
          inner.appendChild(ta);
          requestAnimationFrame(() => { ta.focus(); ta.select(); });
        } else {
          const fontPx = Math.max(5, ((Number(el.fontSize || 7) * 25.4) / 72) * scale);
          inner.style.fontFamily = el.fontFamily || 'Inter, Arial, sans-serif';
          inner.style.fontSize = `${fontPx}px`;
          inner.style.fontWeight = el.bold ? '700' : '500';
          inner.style.fontStyle = el.italic ? 'italic' : 'normal';
          const dec = [];
          if (el.underline) dec.push('underline');
          if (el.strikethrough) dec.push('line-through');
          inner.style.textDecoration = dec.join(' ');
          inner.style.lineHeight = String(el.lineHeight || 1.12);
          inner.style.letterSpacing = `${Number(el.letterSpacing || 0) * scale}px`;
          inner.style.textAlign = el.align || 'left';
          inner.style.whiteSpace = el.wordWrap ? 'pre-wrap' : 'pre';
          inner.style.justifyContent = el.vAlign === 'middle' ? 'center' : el.vAlign === 'bottom' ? 'flex-end' : 'flex-start';
          inner.style.color = el.invert ? '#ffffff' : (el.color || '#000000');
          inner.style.background = el.invert ? '#000000' : (el.fill || 'transparent');
          if (el.padding) inner.style.padding = `${el.padding * scale}px`;
          if (el.borderRadius) inner.style.borderRadius = `${el.borderRadius * scale}px`;
          if (el.borderWidth > 0) inner.style.border = `${Math.max(1, el.borderWidth * scale)}px solid ${el.borderColor || '#000'}`;
          inner.textContent = value;
        }
      } else if (el.type === 'barcode') {
        const value = resolveElementValue(el, { row: previewRow, serialIndex });
        const svgRes = generateBarcodeSVG({
          symbology: el.symbology || 'code128',
          text: value,
          showText: false,
          barHeightMm: 10,
          dpi,
          moduleWidthMm: el.moduleWidth || 0.25,
          invert: Boolean(el.invert)
        });
        if (svgRes.ok) {
          inner.style.background = el.invert ? '#000' : 'transparent';
          const barWrap = document.createElement('div');
          barWrap.style.cssText = `flex:1;min-height:0;width:100%;display:flex;`;
          barWrap.innerHTML = svgRes.svg;
          inner.appendChild(barWrap);
          if (el.showText !== false) {
            const caption = document.createElement('div');
            const capPx = Math.max(6, ((Number(el.textSize || 6.5) * 25.4) / 72) * scale);
            caption.style.cssText = `font-size:${capPx}px;font-weight:700;line-height:1.05;text-align:${el.textAlign || 'center'};color:${el.invert ? '#fff' : '#000'};padding-top:${Math.max(1, 0.25 * scale)}px;white-space:nowrap;`;
            caption.textContent = value;
            inner.appendChild(caption);
          }
        } else {
          inner.style.cssText = 'background:#fef2f2;border:1px dashed #dc2626;color:#dc2626;font-size:10px;display:grid;place-items:center;text-align:center;padding:2px;';
          inner.textContent = svgRes.error;
        }
      } else if (el.type === 'qrcode') {
        const value = resolveElementValue(el, { row: previewRow, serialIndex });
        const svgRes = generateBarcodeSVG({
          symbology: el.symbology || 'qrcode',
          text: value,
          showText: false,
          ecLevel: el.ecLevel || 'M',
          invert: Boolean(el.invert)
        });
        if (svgRes.ok) {
          inner.style.background = el.invert ? '#000' : 'transparent';
          inner.innerHTML = svgRes.svg.replace('preserveAspectRatio="none"', 'preserveAspectRatio="xMidYMid meet"');
        } else {
          inner.style.cssText = 'background:#fef2f2;border:1px dashed #dc2626;color:#dc2626;font-size:9px;display:grid;place-items:center;padding:2px;';
          inner.textContent = svgRes.error;
        }
      } else if (el.type === 'image') {
        const img = document.createElement('img');
        img.src = el.src;
        img.alt = el.name || 'Label image';
        img.style.objectFit = el.fit === 'stretch' ? 'fill' : (el.fit || 'contain');
        if (el.invert) img.style.filter = 'grayscale(100%) contrast(180%) invert(1)';
        else img.style.filter = `grayscale(100%) contrast(${100 + Number(el.contrast || 12)}%) brightness(${100 + Number(el.brightness || 0)}%)`;
        inner.appendChild(img);
      } else if (el.type === 'symbol') {
        const sym = getSymbolById(el.symbolId);
        inner.innerHTML = sym.svg;
        if (el.invert) {
          inner.style.background = '#000';
          inner.style.filter = 'invert(1)';
        }
      } else if (el.type === 'line') {
        const strokePx = Math.max(1, Number(el.strokeWidth || 0.35) * scale);
        const style = el.dashStyle === 'dashed' ? 'dashed' : el.dashStyle === 'dotted' ? 'dotted' : 'solid';
        const line = document.createElement('div');
        if (el.orientation === 'vertical') {
          line.style.cssText = `height:100%;width:0;margin:0 auto;border-left:${strokePx}px ${style} ${el.color || '#000'};`;
        } else {
          line.style.cssText = `width:100%;height:0;margin:auto 0;border-top:${strokePx}px ${style} ${el.color || '#000'};`;
        }
        inner.style.justifyContent = 'center';
        inner.appendChild(line);
      } else if (el.type === 'shape') {
        const lw = Math.max(0, Number(el.strokeWidth ?? 0.35) * scale);
        const fill = el.fill && el.fill !== 'none' ? el.fill : 'transparent';
        const stroke = el.strokeColor || '#000';
        const kind = el.shapeKind || 'rect';
        if (kind === 'circle' || kind === 'ellipse') {
          inner.style.borderRadius = '50%';
          inner.style.background = fill;
          if (lw > 0) inner.style.border = `${lw}px solid ${stroke}`;
        } else if (kind === 'triangle') {
          inner.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="50,3 97,97 3,97" fill="${fill === 'transparent' ? 'none' : fill}" stroke="${stroke}" stroke-width="${Math.max(1.5, lw * 2)}"/></svg>`;
        } else if (kind === 'diamond') {
          inner.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="50,3 97,50 50,97 3,50" fill="${fill === 'transparent' ? 'none' : fill}" stroke="${stroke}" stroke-width="${Math.max(1.5, lw * 2)}"/></svg>`;
        } else {
          const rad = (kind === 'rounded' ? (el.borderRadius ?? 2) : (el.borderRadius ?? 0)) * scale;
          inner.style.borderRadius = `${rad}px`;
          inner.style.background = fill;
          if (lw > 0) inner.style.border = `${lw}px solid ${stroke}`;
        }
      } else if (el.type === 'table') {
        const rows = el.cells || [['A', 'B'], ['1', '2']];
        const tbl = document.createElement('table');
        const lw = Math.max(1, (el.strokeWidth || 0.25) * scale * 0.7);
        const fpx = Math.max(5, ((Number(el.fontSize || 6) * 25.4) / 72) * scale);
        tbl.style.cssText = `width:100%;height:100%;border-collapse:collapse;table-layout:fixed;font-size:${fpx}px;font-weight:600;`;
        rows.forEach((r, ri) => {
          const tr = document.createElement('tr');
          r.forEach((c) => {
            const td = document.createElement('td');
            td.style.cssText = `border:${lw}px solid ${el.strokeColor || '#000'};text-align:center;vertical-align:middle;padding:0 2px;overflow:hidden;${ri === 0 && el.headerInvert ? 'background:#000;color:#fff;' : ''}`;
            td.textContent = resolveElementValue({ data: String(c ?? '') }, { row: previewRow, serialIndex });
            tr.appendChild(td);
          });
          tbl.appendChild(tr);
        });
        inner.appendChild(tbl);
      }

      node.appendChild(inner);

      // Show resize & rotate handles on primary selection when single element selected
      if (isSelected && store.selectedIds.length === 1 && !el.locked && this.editingId !== el.id) {
        const handles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
        for (const h of handles) {
          const hd = document.createElement('div');
          hd.className = 'resize-handle';
          hd.dataset.handle = h;
          hd.dataset.id = el.id;
          node.appendChild(hd);
        }
        const rot = document.createElement('div');
        rot.className = 'rotate-handle';
        rot.dataset.rotate = el.id;
        rot.title = 'Drag to rotate';
        node.appendChild(rot);
      }

      fragment.appendChild(node);
    }

    this.elLayer.appendChild(fragment);
  }

  finishInlineEdit(id, newValue) {
    if (this.editingId !== id) return;
    this.editingId = null;
    store.updateElements([id], (el) => {
      if (el.type === 'text') el.text = newValue;
      else el.data = newValue;
    });
  }

  showGuides(guides) {
    const scale = this.pxPerMm();
    this.guidesLayer.innerHTML = '';
    for (const g of guides) {
      const div = document.createElement('div');
      div.className = `snap-guide ${g.axis}`;
      if (g.axis === 'v') div.style.left = `${g.pos * scale}px`;
      else div.style.top = `${g.pos * scale}px`;
      this.guidesLayer.appendChild(div);
    }
  }

  computeSnap(movingIds, targetX, targetY, w, h) {
    const guides = [];
    if (!store.showAuxiliary) return { x: targetX, y: targetY, guides };
    const doc = store.getActiveDoc();
    const threshold = 0.7; // mm snap magnetism

    const vTargets = [0, doc.width / 2, doc.width];
    const hTargets = [0, doc.height / 2, doc.height];
    for (const other of doc.elements) {
      if (movingIds.includes(other.id) || other.hidden) continue;
      vTargets.push(other.x, other.x + other.w / 2, other.x + other.w);
      hTargets.push(other.y, other.y + other.h / 2, other.y + other.h);
    }

    let x = targetX;
    let y = targetY;

    const xChecks = [
      { edge: 0, val: targetX },
      { edge: w / 2, val: targetX + w / 2 },
      { edge: w, val: targetX + w }
    ];
    let bestDx = threshold;
    let bestVx = null;
    for (const chk of xChecks) {
      for (const t of vTargets) {
        const d = Math.abs(chk.val - t);
        if (d < bestDx) {
          bestDx = d;
          x = t - chk.edge;
          bestVx = t;
        }
      }
    }
    if (bestVx !== null) guides.push({ axis: 'v', pos: bestVx });

    const yChecks = [
      { edge: 0, val: targetY },
      { edge: h / 2, val: targetY + h / 2 },
      { edge: h, val: targetY + h }
    ];
    let bestDy = threshold;
    let bestHy = null;
    for (const chk of yChecks) {
      for (const t of hTargets) {
        const d = Math.abs(chk.val - t);
        if (d < bestDy) {
          bestDy = d;
          y = t - chk.edge;
          bestHy = t;
        }
      }
    }
    if (bestHy !== null) guides.push({ axis: 'h', pos: bestHy });

    if (store.showGrid) {
      const step = doc.width >= 80 ? 2.5 : 1;
      if (bestVx === null) x = Math.round(x / step) * step;
      if (bestHy === null) y = Math.round(y / step) * step;
    }

    return { x, y, guides };
  }

  closeContextMenu() {
    if (this.contextMenuEl) {
      this.contextMenuEl.remove();
      this.contextMenuEl = null;
    }
  }

  openContextMenu(clientX, clientY, elId) {
    this.closeContextMenu();
    const doc = store.getActiveDoc();
    const el = doc.elements.find((e) => e.id === elId);
    if (!el) return;
    const menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.setAttribute('role', 'menu');
    menu.style.left = `${Math.min(clientX, window.innerWidth - 205)}px`;
    menu.style.top = `${Math.min(clientY, window.innerHeight - 260)}px`;

    const items = [
      { label: 'Duplicate', kbd: '⌘D', act: () => store.duplicateSelected() },
      { label: el.locked ? 'Unlock Element' : 'Lock Element', kbd: '', act: () => store.updateElements(store.selectedIds, { locked: !el.locked }) },
      { label: 'Center on Label', kbd: '', act: () => { store.alignSelected('hcenter'); store.alignSelected('vcenter'); } },
      { sep: true },
      { label: 'Bring to Front', kbd: '', act: () => store.reorderLayer(elId, 'front') },
      { label: 'Send to Back', kbd: '', act: () => store.reorderLayer(elId, 'back') },
      ...(el.type === 'barcode' ? [{
        label: 'Snap Bars to Exact Dots',
        kbd: '',
        act: () => {
          const dpi = Number(store.printSettings.dpi || doc.dpi || 203);
          const dots = Math.max(2, mmToDotsInt(el.moduleWidth || 0.25, dpi));
          store.updateElements([elId], { moduleWidth: Number(dotsToMm(dots, dpi).toFixed(4)), dotSnapped: true });
          showToast(`Snapped barcode to ${dots} exact dots at ${dpi} DPI`, 'good');
        }
      }] : []),
      { sep: true },
      { label: 'Delete', kbd: 'Del', danger: true, act: () => store.deleteSelected() }
    ];

    for (const item of items) {
      if (item.sep) {
        menu.appendChild(document.createElement('hr'));
        continue;
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      if (item.danger) btn.className = 'ctx-danger';
      btn.innerHTML = `<span>${item.label}</span><span class="kbd">${item.kbd}</span>`;
      btn.addEventListener('click', () => {
        item.act();
        this.closeContextMenu();
      });
      menu.appendChild(btn);
    }
    document.body.appendChild(menu);
    this.contextMenuEl = menu;
  }

  bindEvents() {
    this.viewport.addEventListener('pointerdown', (e) => {
      this.closeContextMenu();
      if (this.editingId && !e.target.classList.contains('canvas-inline-editor')) {
        const activeTa = this.elLayer.querySelector('.canvas-inline-editor');
        if (activeTa) activeTa.blur();
      }
      if (e.button === 1 || this.spaceHeld) {
        this.dragState = {
          mode: 'pan',
          startX: e.clientX,
          startY: e.clientY,
          originPanX: store.panX,
          originPanY: store.panY
        };
        this.viewport.classList.add('panning');
        this.viewport.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;

      const handleEl = e.target.closest('.resize-handle');
      if (handleEl) {
        const id = handleEl.dataset.id;
        const el = store.getActiveDoc().elements.find((item) => item.id === id);
        if (!el || el.locked) return;
        store.pushHistory();
        this.dragState = {
          mode: 'resize',
          handle: handleEl.dataset.handle,
          id,
          startMm: this.screenToLabelMm(e.clientX, e.clientY),
          orig: { x: el.x, y: el.y, w: el.w, h: el.h }
        };
        this.viewport.setPointerCapture(e.pointerId);
        return;
      }

      const rotEl = e.target.closest('.rotate-handle');
      if (rotEl) {
        const id = rotEl.dataset.rotate;
        const el = store.getActiveDoc().elements.find((item) => item.id === id);
        if (!el || el.locked) return;
        store.pushHistory();
        const cx = el.x + el.w / 2;
        const cy = el.y + el.h / 2;
        this.dragState = { mode: 'rotate', id, cx, cy };
        this.viewport.setPointerCapture(e.pointerId);
        return;
      }

      const elNode = e.target.closest('.canvas-el');
      if (elNode) {
        const id = elNode.dataset.id;
        if (e.shiftKey) {
          const next = store.selectedIds.includes(id)
            ? store.selectedIds.filter((i) => i !== id)
            : [...store.selectedIds, id];
          store.setSelection(next);
        } else if (!store.selectedIds.includes(id)) {
          store.setSelection([id]);
        }

        const doc = store.getActiveDoc();
        const moving = doc.elements.filter((item) => store.selectedIds.includes(item.id) && !item.locked);
        if (!moving.length) return;
        this.dragState = {
          mode: 'move',
          historySaved: false,
          startMm: this.screenToLabelMm(e.clientX, e.clientY),
          origins: moving.map((item) => ({ id: item.id, x: item.x, y: item.y, w: item.w, h: item.h }))
        };
        this.viewport.setPointerCapture(e.pointerId);
        return;
      }

      // Click empty canvas -> marquee drag or clear selection
      if (!e.shiftKey) store.setSelection([]);
      const vpRect = this.viewport.getBoundingClientRect();
      this.dragState = {
        mode: 'marquee',
        startX: e.clientX - vpRect.left,
        startY: e.clientY - vpRect.top,
        startMm: this.screenToLabelMm(e.clientX, e.clientY)
      };
      this.marqueeEl.hidden = false;
      this.marqueeEl.style.left = `${this.dragState.startX}px`;
      this.marqueeEl.style.top = `${this.dragState.startY}px`;
      this.marqueeEl.style.width = '0px';
      this.marqueeEl.style.height = '0px';
      this.viewport.setPointerCapture(e.pointerId);
    });

    this.viewport.addEventListener('pointermove', (e) => {
      const mm = this.screenToLabelMm(e.clientX, e.clientY);
      this.onCursorMove(mm);
      if (store.showRulers) this.drawRulers(mm);

      if (!this.dragState) return;
      const ds = this.dragState;

      if (ds.mode === 'pan') {
        store.panX = ds.originPanX + (e.clientX - ds.startX);
        store.panY = ds.originPanY + (e.clientY - ds.startY);
        this.applyTransform();
        this.drawRulers(mm);
        return;
      }

      if (ds.mode === 'move') {
        const dx = mm.x - ds.startMm.x;
        const dy = mm.y - ds.startMm.y;
        if (!ds.historySaved && (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1)) {
          store.pushHistory();
          ds.historySaved = true;
        }
        if (!ds.historySaved) return;
        const primary = ds.origins[0];
        const snapped = this.computeSnap(
          ds.origins.map((o) => o.id),
          primary.x + dx,
          primary.y + dy,
          primary.w,
          primary.h
        );
        const effDx = snapped.x - primary.x;
        const effDy = snapped.y - primary.y;
        const doc = store.getActiveDoc();
        for (const o of ds.origins) {
          const el = doc.elements.find((item) => item.id === o.id);
          if (el) {
            el.x = Number((o.x + effDx).toFixed(2));
            el.y = Number((o.y + effDy).toFixed(2));
          }
        }
        this.renderElements();
        this.showGuides(snapped.guides);
        return;
      }

      if (ds.mode === 'resize') {
        const dx = mm.x - ds.startMm.x;
        const dy = mm.y - ds.startMm.y;
        const { x: ox, y: oy, w: ow, h: oh } = ds.orig;
        let nx = ox, ny = oy, nw = ow, nh = oh;
        const h = ds.handle;
        if (h.includes('e')) nw = Math.max(2, ow + dx);
        if (h.includes('s')) nh = Math.max(1.2, oh + dy);
        if (h.includes('w')) { nw = Math.max(2, ow - dx); nx = ox + (ow - nw); }
        if (h.includes('n')) { nh = Math.max(1.2, oh - dy); ny = oy + (oh - nh); }
        if (e.shiftKey) {
          const ratio = ow / Math.max(0.1, oh);
          nh = nw / ratio;
        }
        const el = store.getActiveDoc().elements.find((item) => item.id === ds.id);
        if (el) {
          el.x = Number(nx.toFixed(2));
          el.y = Number(ny.toFixed(2));
          el.w = Number(nw.toFixed(2));
          el.h = Number(nh.toFixed(2));
          this.renderElements();
        }
        return;
      }

      if (ds.mode === 'rotate') {
        let deg = (Math.atan2(mm.y - ds.cy, mm.x - ds.cx) * 180) / Math.PI + 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        const el = store.getActiveDoc().elements.find((item) => item.id === ds.id);
        if (el) {
          el.rotation = Math.round(((deg % 360) + 360) % 360);
          this.renderElements();
        }
        return;
      }

      if (ds.mode === 'marquee') {
        const vpRect = this.viewport.getBoundingClientRect();
        const cx = e.clientX - vpRect.left;
        const cy = e.clientY - vpRect.top;
        const left = Math.min(ds.startX, cx);
        const top = Math.min(ds.startY, cy);
        const w = Math.abs(cx - ds.startX);
        const h = Math.abs(cy - ds.startY);
        this.marqueeEl.style.left = `${left}px`;
        this.marqueeEl.style.top = `${top}px`;
        this.marqueeEl.style.width = `${w}px`;
        this.marqueeEl.style.height = `${h}px`;
      }
    });

    const endPointer = (e) => {
      if (!this.dragState) return;
      const ds = this.dragState;
      this.dragState = null;
      this.viewport.classList.remove('panning');
      this.showGuides([]);

      if (ds.mode === 'marquee') {
        this.marqueeEl.hidden = true;
        const endMm = this.screenToLabelMm(e.clientX, e.clientY);
        const minX = Math.min(ds.startMm.x, endMm.x);
        const maxX = Math.max(ds.startMm.x, endMm.x);
        const minY = Math.min(ds.startMm.y, endMm.y);
        const maxY = Math.max(ds.startMm.y, endMm.y);
        if (maxX - minX > 0.6 || maxY - minY > 0.6) {
          const doc = store.getActiveDoc();
          const hit = doc.elements
            .filter((el) => !el.hidden && el.x + el.w >= minX && el.x <= maxX && el.y + el.h >= minY && el.y <= maxY)
            .map((el) => el.id);
          store.setSelection(hit);
        }
      } else if (ds.mode === 'move' && ds.historySaved) {
        store.emit('doc');
      } else if (ds.mode === 'resize' || ds.mode === 'rotate') {
        store.emit('doc');
      }
    };

    this.viewport.addEventListener('pointerup', endPointer);
    this.viewport.addEventListener('pointercancel', endPointer);

    // Double-click inline text editing
    this.viewport.addEventListener('dblclick', (e) => {
      const elNode = e.target.closest('.canvas-el');
      if (!elNode) return;
      const el = store.getActiveDoc().elements.find((item) => item.id === elNode.dataset.id);
      if (!el || el.locked) return;
      if (el.type === 'text') {
        this.editingId = el.id;
        this.renderElements();
      } else if (el.type === 'barcode' || el.type === 'qrcode') {
        const next = window.prompt(`Update ${el.type === 'qrcode' ? 'QR' : 'Barcode'} value:`, el.data || '');
        if (next !== null) store.updateElements([el.id], { data: next });
      }
    });

    // Right-click context menu
    this.viewport.addEventListener('contextmenu', (e) => {
      const elNode = e.target.closest('.canvas-el');
      if (!elNode) return;
      e.preventDefault();
      const id = elNode.dataset.id;
      if (!store.selectedIds.includes(id)) store.setSelection([id]);
      this.openContextMenu(e.clientX, e.clientY, id);
    });

    document.addEventListener('pointerdown', (e) => {
      if (this.contextMenuEl && !this.contextMenuEl.contains(e.target)) {
        this.closeContextMenu();
      }
    });

    // Smooth wheel zoom / trackpad pan
    this.viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaY < 0 ? 1.12 : 0.89;
        this.setZoom(store.zoom * delta, e.clientX, e.clientY);
      } else {
        store.panX -= e.deltaX * 0.85;
        store.panY -= e.deltaY * 0.85;
        this.applyTransform();
        this.drawRulers();
      }
    }, { passive: false });

    // Spacebar pan cursor
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        this.spaceHeld = true;
        this.viewport.classList.add('space-held');
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.spaceHeld = false;
        this.viewport.classList.remove('space-held');
      }
    });
  }
}
