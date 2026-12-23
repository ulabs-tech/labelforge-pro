/**
 * High-Precision Offscreen Label & Sheet Thermal Renderer.
 * Renders any label template at exact printer physical dot resolution (152–1200 DPI)
 * with integer dot-snapping, crisp 1-bit monochrome binarization, and multi-column layouts.
 */

import { mmToDots, mmToDotsInt, dotsPerMm } from './units.js';
import { binarizeImageData, bitsToImageData } from './dither.js';
import { renderBarcodeToCanvas } from './barcodeEngine.js';
import { resolveElementValue } from './variableResolver.js';
import { getSymbolById } from '../data/icons.js';
import { hotCache } from '../state/persistence.js';

/**
 * Preload an image or inline SVG data URL into an HTMLImageElement via bounded LRU cache.
 */
function loadImage(src) {
  if (!src) return Promise.resolve(null);
  const cached = hotCache.images.get(src);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      hotCache.images.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function svgToDataUrl(svgString) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
}

/**
 * Wrap text into lines respecting explicit newlines and maxWidthPx.
 */
function wrapTextLines(ctx, text, maxWidthPx, wordWrap = true) {
  const paragraphs = String(text ?? '').split(/\r?\n/);
  if (!wordWrap) return paragraphs;
  const lines = [];
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidthPx || !line) {
        line = test;
      } else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/**
 * Draw rounded rectangle path.
 */
function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Render a single label at exact physical DPI onto an HTMLCanvasElement.
 */
export async function renderLabelCanvas(template, options = {}) {
  const {
    dpi = template.dpi || 203,
    row = null,
    serialIndex = 0,
    monochrome = false,
    ditherMode = 'threshold',
    threshold = 162,
    strokeBoost = 0,
    mirror = template.mirror || false,
    invert = template.invert || false,
    rotate180 = false,
    inkColor = [0, 0, 0],
    paperColor = [255, 255, 255],
    clipRounded = false
  } = options;

  const wDots = Math.max(32, mmToDotsInt(template.width, dpi));
  const hDots = Math.max(32, mmToDotsInt(template.height, dpi));
  const dpmm = dotsPerMm(dpi);

  const canvas = document.createElement('canvas');
  canvas.width = wDots;
  canvas.height = hDots;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Clean paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, wDots, hDots);

  if (clipRounded && Number(template.cornerRadius || 0) > 0) {
    roundedRectPath(ctx, 0, 0, wDots, hDots, mmToDots(template.cornerRadius, dpi));
    ctx.clip();
  }

  ctx.save();
  if (rotate180) {
    ctx.translate(wDots / 2, hDots / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-wDots / 2, -hDots / 2);
  }
  if (mirror) {
    ctx.translate(wDots, 0);
    ctx.scale(-1, 1);
  }

  // Only print elements that intersect the printable label area
  const printable = (template.elements || []).filter((el) => {
    if (el.hidden) return false;
    return (
      el.x < template.width &&
      el.y < template.height &&
      el.x + el.w > 0 &&
      el.y + el.h > 0
    );
  });

  for (const el of printable) {
    const x = Math.round(el.x * dpmm);
    const y = Math.round(el.y * dpmm);
    const w = Math.max(1, Math.round(el.w * dpmm));
    const h = Math.max(1, Math.round(el.h * dpmm));
    const rotRad = ((Number(el.rotation) || 0) * Math.PI) / 180;

    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    if (rotRad) ctx.rotate(rotRad);
    ctx.translate(-w / 2, -h / 2);

    if (el.type === 'text' || el.type === 'date') {
      const value = resolveElementValue(el, { row, serialIndex });
      const bgInvert = Boolean(el.invert);
      if (bgInvert) {
        ctx.fillStyle = '#000000';
        roundedRectPath(ctx, 0, 0, w, h, mmToDots(el.borderRadius || 0, dpi));
        ctx.fill();
      } else if (el.fill && el.fill !== 'transparent' && el.fill !== 'none') {
        ctx.fillStyle = el.fill;
        roundedRectPath(ctx, 0, 0, w, h, mmToDots(el.borderRadius || 0, dpi));
        ctx.fill();
      }
      if (el.borderWidth > 0) {
        ctx.strokeStyle = el.borderColor || '#000000';
        ctx.lineWidth = Math.max(1, Math.round(el.borderWidth * dpmm));
        roundedRectPath(ctx, 0, 0, w, h, mmToDots(el.borderRadius || 0, dpi));
        ctx.stroke();
      }

      const padPx = Math.round((el.padding || 0) * dpmm);
      const innerW = Math.max(4, w - padPx * 2);
      const innerH = Math.max(4, h - padPx * 2);
      const weight = el.bold ? 700 : 500;
      const italic = el.italic ? 'italic ' : '';
      const family = el.fontFamily || 'Inter, Arial, Helvetica, sans-serif';
      let fontPx = Math.max(6, (Number(el.fontSize || 7) * dpi) / 72);

      // Optional auto-fit text to box width
      if (el.autoFit && value.length > 0) {
        let testPx = Math.min(fontPx * 1.4, innerH * 0.92);
        while (testPx > 6) {
          ctx.font = `${italic}${weight} ${testPx}px ${family}`;
          const lines = wrapTextLines(ctx, value, innerW, el.wordWrap !== false);
          const lh = testPx * Number(el.lineHeight || 1.12);
          const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
          if (maxLineW <= innerW && lines.length * lh <= innerH + 2) {
            fontPx = testPx;
            break;
          }
          testPx -= 0.75;
        }
      }

      ctx.font = `${italic}${weight} ${fontPx}px ${family}`;
      ctx.fillStyle = bgInvert ? '#ffffff' : (el.color || '#000000');
      ctx.textBaseline = 'top';

      const lineHeightPx = fontPx * Number(el.lineHeight || 1.12);
      const lines = wrapTextLines(ctx, value, innerW, el.wordWrap !== false);
      const align = el.align || 'left';
      const vAlign = el.vAlign || 'top';
      const totalTextH = lines.length * lineHeightPx;
      let startY = padPx;
      if (vAlign === 'middle') startY = padPx + (innerH - totalTextH) / 2;
      else if (vAlign === 'bottom') startY = padPx + (innerH - totalTextH);

      const letterSp = Number(el.letterSpacing || 0) * dpmm;

      lines.forEach((line, idx) => {
        const lineY = Math.round(startY + idx * lineHeightPx);
        let lineX = padPx;
        ctx.textAlign = align;
        if (align === 'center') lineX = w / 2;
        else if (align === 'right') lineX = w - padPx;

        if ('letterSpacing' in ctx) ctx.letterSpacing = `${letterSp}px`;
        ctx.fillText(line, Math.round(lineX), lineY);

        if (el.underline || el.strikethrough) {
          const metrics = ctx.measureText(line);
          let ux = lineX;
          if (align === 'center') ux = lineX - metrics.width / 2;
          else if (align === 'right') ux = lineX - metrics.width;
          const lw = Math.max(1, Math.round(fontPx * 0.08));
          ctx.fillRect(Math.round(ux), el.underline ? Math.round(lineY + fontPx * 1.02) : Math.round(lineY + fontPx * 0.54), Math.round(metrics.width), lw);
        }
      });
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    } else if (el.type === 'barcode') {
      const value = resolveElementValue(el, { row, serialIndex });
      const bcCanvas = renderBarcodeToCanvas({
        symbology: el.symbology || 'code128',
        text: value,
        showText: el.showText !== false,
        textSize: el.textSize || 7,
        ecLevel: el.ecLevel || 'M',
        invert: Boolean(el.invert),
        dpi,
        moduleWidthMm: el.moduleWidth || 0.25
      }, w, h);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bcCanvas, 0, 0, w, h);
    } else if (el.type === 'qrcode') {
      const value = resolveElementValue(el, { row, serialIndex });
      const qrCanvas = renderBarcodeToCanvas({
        symbology: el.symbology || 'qrcode',
        text: value,
        showText: false,
        ecLevel: el.ecLevel || 'M',
        invert: Boolean(el.invert),
        dpi,
        preserveAspect: true
      }, w, h);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(qrCanvas, 0, 0, w, h);
    } else if (el.type === 'image') {
      const img = await loadImage(el.src);
      if (img) {
        const tmp = document.createElement('canvas');
        tmp.width = w;
        tmp.height = h;
        const tctx = tmp.getContext('2d', { willReadFrequently: true });
        tctx.fillStyle = '#ffffff';
        tctx.fillRect(0, 0, w, h);

        const fit = el.fit || 'contain';
        if (fit === 'stretch') {
          tctx.drawImage(img, 0, 0, w, h);
        } else {
          const ir = img.width / Math.max(1, img.height);
          const br = w / Math.max(1, h);
          let dw = w, dh = h, dx = 0, dy = 0;
          if ((fit === 'contain' && ir > br) || (fit === 'cover' && ir < br)) {
            dh = w / ir;
            dy = (h - dh) / 2;
          } else {
            dw = h * ir;
            dx = (w - dw) / 2;
          }
          tctx.drawImage(img, dx, dy, dw, dh);
        }
        const imgData = tctx.getImageData(0, 0, w, h);
        const bits = binarizeImageData(imgData, {
          mode: el.ditherMode || 'atkinson',
          threshold: el.threshold ?? 150,
          brightness: el.brightness ?? 0,
          contrast: el.contrast ?? 12,
          invert: Boolean(el.invert)
        });
        tctx.putImageData(bitsToImageData(bits, w, h, { inkColor: [0, 0, 0], paperColor: [255, 255, 255] }), 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tmp, 0, 0, w, h);
      }
    } else if (el.type === 'symbol') {
      const sym = getSymbolById(el.symbolId);
      const url = svgToDataUrl(sym.svg);
      const img = await loadImage(url);
      if (img) {
        if (el.invert) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, w, h);
          ctx.filter = 'invert(1)';
        }
        ctx.drawImage(img, 0, 0, w, h);
        ctx.filter = 'none';
      }
    } else if (el.type === 'line') {
      ctx.strokeStyle = el.color || '#000000';
      const lw = Math.max(1, Math.round((el.strokeWidth || 0.35) * dpmm));
      ctx.lineWidth = lw;
      if (el.dashStyle === 'dashed') ctx.setLineDash([lw * 4, lw * 2.5]);
      else if (el.dashStyle === 'dotted') ctx.setLineDash([lw, lw * 2]);
      ctx.beginPath();
      if (el.orientation === 'vertical') {
        const cx = Math.round(w / 2);
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, h);
      } else {
        const cy = Math.round(h / 2);
        ctx.moveTo(0, cy);
        ctx.lineTo(w, cy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (el.type === 'shape') {
      const lw = Math.max(0, Math.round((el.strokeWidth ?? 0.35) * dpmm));
      const shapeKind = el.shapeKind || 'rect';
      ctx.fillStyle = el.fill && el.fill !== 'none' ? el.fill : 'transparent';
      ctx.strokeStyle = el.strokeColor || '#000000';
      ctx.lineWidth = lw;
      if (shapeKind === 'circle' || shapeKind === 'ellipse') {
        ctx.beginPath();
        ctx.ellipse(w / 2, h / 2, Math.max(1, w / 2 - lw / 2), Math.max(1, h / 2 - lw / 2), 0, 0, Math.PI * 2);
      } else if (shapeKind === 'triangle') {
        ctx.beginPath();
        ctx.moveTo(w / 2, lw);
        ctx.lineTo(w - lw, h - lw);
        ctx.lineTo(lw, h - lw);
        ctx.closePath();
      } else if (shapeKind === 'diamond') {
        ctx.beginPath();
        ctx.moveTo(w / 2, lw);
        ctx.lineTo(w - lw, h / 2);
        ctx.lineTo(w / 2, h - lw);
        ctx.lineTo(lw, h / 2);
        ctx.closePath();
      } else {
        const rad = shapeKind === 'rounded' ? mmToDots(el.borderRadius ?? 2, dpi) : mmToDots(el.borderRadius ?? 0, dpi);
        roundedRectPath(ctx, lw / 2, lw / 2, Math.max(1, w - lw), Math.max(1, h - lw), rad);
      }
      if (el.fill && el.fill !== 'none' && el.fill !== 'transparent') ctx.fill();
      if (lw > 0) ctx.stroke();
    } else if (el.type === 'table') {
      const rows = el.cells || [['Item', 'Qty'], ['Dokra', '12']];
      const nRows = rows.length;
      const nCols = Math.max(...rows.map((r) => r.length), 1);
      const cellW = w / nCols;
      const cellH = h / nRows;
      const lw = Math.max(1, Math.round((el.strokeWidth || 0.25) * dpmm));
      ctx.strokeStyle = el.strokeColor || '#000000';
      ctx.lineWidth = lw;
      ctx.strokeRect(lw / 2, lw / 2, w - lw, h - lw);
      const fontPx = Math.max(6, (Number(el.fontSize || 6) * dpi) / 72);
      ctx.font = `600 ${fontPx}px ${el.fontFamily || 'Inter, Arial, sans-serif'}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      for (let r = 0; r < nRows; r++) {
        for (let c = 0; c < nCols; c++) {
          const cx = c * cellW;
          const cy = r * cellH;
          if (r === 0 && el.headerInvert) {
            ctx.fillStyle = '#000000';
            ctx.fillRect(cx, cy, cellW, cellH);
            ctx.fillStyle = '#ffffff';
          } else {
            ctx.fillStyle = '#000000';
          }
          ctx.strokeRect(cx, cy, cellW, cellH);
          const rawVal = String(rows[r][c] ?? '');
          const cellText = resolveElementValue({ data: rawVal }, { row, serialIndex });
          ctx.fillText(cellText, Math.round(cx + cellW / 2), Math.round(cy + cellH / 2), cellW - 4);
        }
      }
    }

    ctx.restore();
  }

  ctx.restore();

  if (monochrome || invert) {
    const imgData = ctx.getImageData(0, 0, wDots, hDots);
    const bits = binarizeImageData(imgData, {
      mode: ditherMode,
      threshold,
      invert,
      strokeBoost
    });
    ctx.putImageData(bitsToImageData(bits, wDots, hDots, { inkColor, paperColor }), 0, 0);
  }

  return canvas;
}

/**
 * Render an entire multi-column thermal row (e.g. 2-up across a roll) as a single print-width canvas.
 * Returns { canvas, bits, width, height }.
 */
export async function renderThermalRowCanvas(template, items, settings = {}) {
  const dpi = Number(settings.dpi || template.dpi || 203);
  const cols = Math.max(1, Number(settings.columns ?? template.columns ?? 1));
  const colGapMm = Number(settings.colSpacing ?? template.colSpacing ?? 0);
  const xOffMm = Number(settings.xOffset ?? template.xOffset ?? 0);
  const yOffMm = Number(settings.yOffset ?? template.yOffset ?? 0);
  const labelW = Number(settings.width ?? template.width);
  const labelH = Number(settings.height ?? template.height);

  const webWidthMm = cols * labelW + Math.max(0, cols - 1) * colGapMm;
  const webDotsW = Math.max(32, mmToDotsInt(webWidthMm, dpi));
  const webDotsH = Math.max(32, mmToDotsInt(labelH, dpi));

  const rowCanvas = document.createElement('canvas');
  rowCanvas.width = webDotsW;
  rowCanvas.height = webDotsH;
  const rctx = rowCanvas.getContext('2d', { willReadFrequently: true });
  rctx.fillStyle = '#ffffff';
  rctx.fillRect(0, 0, webDotsW, webDotsH);

  for (let c = 0; c < cols; c++) {
    const slot = items[c];
    if (!slot || slot.skip) continue;
    const single = await renderLabelCanvas(
      { ...template, width: labelW, height: labelH },
      {
        dpi,
        row: slot.row || null,
        serialIndex: slot.serialIndex ?? 0,
        monochrome: false,
        mirror: Boolean(template.mirror),
        rotate180: Boolean(settings.rotate180)
      }
    );
    const dx = Math.round(mmToDots(c * (labelW + colGapMm) + xOffMm, dpi));
    const dy = Math.round(mmToDots(yOffMm, dpi));
    rctx.imageSmoothingEnabled = false;
    rctx.drawImage(single, dx, dy);
  }

  const rawData = rctx.getImageData(0, 0, webDotsW, webDotsH);
  const bits = binarizeImageData(rawData, {
    mode: settings.ditherMode || 'threshold',
    threshold: Number(settings.threshold ?? 168),
    invert: Boolean(template.invert),
    strokeBoost: Number(settings.strokeBoost ?? 0)
  });

  // Write crisp 1-bit dots back so exports/PNG/preview are identical to thermal output
  rctx.putImageData(bitsToImageData(bits, webDotsW, webDotsH, { inkColor: [0, 0, 0], paperColor: [255, 255, 255] }), 0, 0);

  return {
    canvas: rowCanvas,
    bits,
    width: webDotsW,
    height: webDotsH,
    webWidthMm,
    webHeightMm: labelH
  };
}

/**
 * Render a precision Calibration & Alignment Test Strip to verify X/Y offsets,
 * darkness/density, barcode scannability, and printhead dead-dot detection.
 */
export async function renderCalibrationCanvas(template, settings = {}) {
  const dpi = Number(settings.dpi || template.dpi || 203);
  const testTemplate = {
    ...template,
    elements: [
      { id: 'cal-border', type: 'shape', shapeKind: 'rect', x: 0.5, y: 0.5, w: template.width - 1, h: template.height - 1, fill: 'none', strokeColor: '#000', strokeWidth: 0.25 },
      { id: 'cal-title', type: 'text', x: 2, y: 1.5, w: template.width - 4, h: 4, text: `TAGMINT CAL • ${dpi} DPI`, fontSize: 6.5, bold: true, align: 'left' },
      { id: 'cal-sub', type: 'text', x: 2, y: 5.5, w: template.width - 4, h: 3.5, text: `${template.width}x${template.height}mm • ${template.columns || 1}-up • Gap ${template.colSpacing || 0}mm`, fontSize: 5.2, align: 'left' },
      { id: 'cal-line', type: 'line', x: 2, y: 9.2, w: template.width - 4, h: 0.5, strokeWidth: 0.3, orientation: 'horizontal' },
      { id: 'cal-bc', type: 'barcode', x: 3, y: Math.min(10.5, template.height * 0.42), w: template.width - 6, h: Math.min(9.5, template.height * 0.38), symbology: 'code128', data: 'CAL-2026-OK', showText: true, textSize: 6, moduleWidth: (25.4 / dpi) * 2 },
      { id: 'cal-foot', type: 'text', x: 2, y: Math.max(template.height - 4.2, template.height * 0.8), w: template.width - 4, h: 3, text: '1-dot  2-dot  3-dot  EDGE CHECK', fontSize: 4.8, align: 'center' }
    ]
  };
  return renderThermalRowCanvas(testTemplate, Array.from({ length: template.columns || 1 }, () => ({ row: null, serialIndex: 0 })), settings);
}
