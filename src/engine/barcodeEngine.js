/**
 * Universal 1D & 2D Barcode Engine powered by bwip-js.
 * Produces vector SVGs for infinite-resolution canvas editing and exact integer-dot
 * canvases for thermal printheads (203 / 300 / 305 / 406 / 600 DPI).
 */

import bwipjs from 'bwip-js';
import { snapBarcodeModuleMm } from './units.js';
import { hotCache } from '../state/persistence.js';

export const BARCODE_SYMBOLOGIES = [
  { id: 'code128', label: 'Code 128', zpl: 'BC', tspl: '128', kind: '1d', sample: '1042600102239' },
  { id: 'ean13', label: 'EAN-13', zpl: 'BE', tspl: 'EAN13', kind: '1d', sample: '8901234567890' },
  { id: 'ean8', label: 'EAN-8', zpl: 'B8', tspl: 'EAN8', kind: '1d', sample: '96385074' },
  { id: 'upca', label: 'UPC-A', zpl: 'BU', tspl: 'UPCA', kind: '1d', sample: '012345678905' },
  { id: 'upce', label: 'UPC-E', zpl: 'B9', tspl: 'UPCE', kind: '1d', sample: '01234565' },
  { id: 'code39', label: 'Code 39', zpl: 'B3', tspl: '39', kind: '1d', sample: 'PBMC-2026' },
  { id: 'code93', label: 'Code 93', zpl: 'BA', tspl: '93', kind: '1d', sample: 'ART-9081' },
  { id: 'interleaved2of5', label: 'ITF / I2of5', zpl: 'B2', tspl: '25', kind: '1d', sample: '123456789012' },
  { id: 'itf14', label: 'ITF-14', zpl: 'B2', tspl: '25', kind: '1d', sample: '10012345678902' },
  { id: 'rationalizedCodabar', label: 'Codabar', zpl: 'BK', tspl: 'CODA', kind: '1d', sample: 'A123456B' },
  { id: 'gs1-128', label: 'GS1-128', zpl: 'BC', tspl: '128', kind: '1d', sample: '(01)08901234567890' },
  { id: 'pharmacode', label: 'Pharmacode', zpl: null, tspl: null, kind: '1d', sample: '123456' }
];

export const BARCODE_2D_SYMBOLOGIES = [
  { id: 'qrcode', label: 'QR Code', kind: '2d', sample: 'https://tagmint.app/1042600102239' },
  { id: 'datamatrix', label: 'DataMatrix', kind: '2d', sample: 'PBMC-1042600102239' },
  { id: 'pdf417', label: 'PDF417', kind: '2d', sample: 'PBMC|DOKRA|3310.00|1042600102239' },
  { id: 'azteccode', label: 'Aztec Code', kind: '2d', sample: '1042600102239' }
];

function sanitizeCacheKey(opts) {
  return JSON.stringify(opts);
}

/**
 * Generate a crisp SVG string for any supported 1D or 2D barcode.
 * Returns { ok: true, svg } or { ok: false, error }.
 */
export function generateBarcodeSVG(opts) {
  const {
    symbology = 'code128',
    text = '',
    showText = false,
    textSize = 10,
    textAlign = 'center',
    ecLevel = 'M',
    barHeightMm = 8,
    dpi = 203,
    moduleWidthMm = 0.25,
    invert = false,
    includeCheck = false
  } = opts;

  const cleanText = String(text ?? '').trim();
  if (!cleanText) {
    return { ok: false, error: 'Enter barcode value' };
  }

  const is2D = BARCODE_2D_SYMBOLOGIES.some((s) => s.id === symbology);
  const bwipOpts = {
    bcid: symbology,
    text: cleanText,
    scale: 3,
    includetext: Boolean(showText && !is2D),
    textxalign: textAlign,
    textsize: Math.max(6, Number(textSize) || 10),
    barcolor: invert ? 'FFFFFF' : '000000',
    textcolor: invert ? 'FFFFFF' : '000000',
    backgroundcolor: invert ? '000000' : undefined,
    paddingwidth: 0,
    paddingheight: 0
  };

  if (!is2D) {
    bwipOpts.height = Math.max(4, Math.min(40, Number(barHeightMm) || 10));
    if (includeCheck && (symbology === 'code39' || symbology === 'interleaved2of5')) {
      bwipOpts.includecheck = true;
    }
    const snap = snapBarcodeModuleMm(moduleWidthMm, dpi);
    bwipOpts.scaleX = Math.max(1, snap.dots);
    bwipOpts.scaleY = Math.max(2, snap.dots);
  } else if (symbology === 'qrcode') {
    bwipOpts.eclevel = ['L', 'M', 'Q', 'H'].includes(ecLevel) ? ecLevel : 'M';
  }

  const key = sanitizeCacheKey(bwipOpts);
  const cached = hotCache.barcodes.get(key);
  if (cached) return cached;

  try {
    let svg = bwipjs.toSVG(bwipOpts);
    // Force crisp non-anti-aliased vector bar rendering
    svg = svg.replace('<svg ', '<svg shape-rendering="crispEdges" preserveAspectRatio="none" ');
    const result = { ok: true, svg };
    hotCache.barcodes.set(key, result);
    return result;
  } catch (err) {
    return {
      ok: false,
      error: (err && err.message) ? err.message.replace(/^bwipp\.\w+:\s*/i, '') : 'Invalid barcode data'
    };
  }
}

/**
 * Render barcode directly to an HTMLCanvasElement with crisp integer dot scaling
 * (no anti-aliasing!) for thermal print export & preview.
 */
export function renderBarcodeToCanvas(opts, targetWidthPx, targetHeightPx) {
  const {
    symbology = 'code128',
    text = '',
    showText = false,
    textSize = 10,
    ecLevel = 'M',
    invert = false,
    dpi = 203,
    moduleWidthMm = 0.25,
    preserveAspect = false
  } = opts;

  const is2D = BARCODE_2D_SYMBOLOGIES.some((s) => s.id === symbology);
  const wPx = Math.max(16, Math.round(targetWidthPx));
  const hPx = Math.max(16, Math.round(targetHeightPx));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = wPx;
  outCanvas.height = hPx;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = invert ? '#000000' : '#ffffff';
  ctx.fillRect(0, 0, wPx, hPx);

  const cleanText = String(text ?? '').trim();
  if (!cleanText) return outCanvas;

  try {
    if (typeof bwipjs.toCanvas !== 'function') return outCanvas;

    const snap = snapBarcodeModuleMm(moduleWidthMm, dpi);
    const probeCanvas = document.createElement('canvas');
    const baseOpts = {
      bcid: symbology,
      text: cleanText,
      scale: 1,
      includetext: false,
      barcolor: invert ? 'FFFFFF' : '000000',
      paddingwidth: 0,
      paddingheight: 0
    };
    if (!is2D) {
      baseOpts.height = 10;
    } else if (symbology === 'qrcode') {
      baseOpts.eclevel = ['L', 'M', 'Q', 'H'].includes(ecLevel) ? ecLevel : 'M';
    }

    // Measure exact integer module dimensions at 1 dot per module
    bwipjs.toCanvas(probeCanvas, baseOpts);
    const modW = Math.max(1, probeCanvas.width);
    const modH = Math.max(1, probeCanvas.height);

    if (is2D || preserveAspect) {
      // Exact integer module magnification (no fractional anti-aliased squares!)
      const intScale = Math.max(1, Math.floor(Math.min(wPx / modW, hPx / modH)));
      const tmpCanvas = document.createElement('canvas');
      bwipjs.toCanvas(tmpCanvas, { ...baseOpts, scale: intScale });
      const drawW = tmpCanvas.width;
      const drawH = tmpCanvas.height;
      const dx = Math.floor((wPx - drawW) / 2);
      const dy = Math.floor((hPx - drawH) / 2);
      ctx.drawImage(tmpCanvas, dx, dy, drawW, drawH);
    } else {
      // 1D barcode: preserve exact integer dot X-dimension so every bar/space is uniform
      const textGap = showText ? Math.max(2, Math.round(hPx * 0.05)) : 0;
      const desiredFontPx = showText ? Math.max(9, Math.round((textSize * dpi) / 72)) : 0;
      const maxTextBand = showText ? Math.round(hPx * 0.40) : 0;
      const textBand = showText ? Math.min(maxTextBand, Math.max(13, desiredFontPx + textGap)) : 0;
      const barH = Math.max(8, hPx - textBand);
      const maxFitScale = Math.floor(wPx / modW);
      const desiredScale = Math.max(1, snap.dots);
      const intScale = maxFitScale >= 1 ? Math.min(desiredScale, maxFitScale) : 1;

      const tmpCanvas = document.createElement('canvas');
      bwipjs.toCanvas(tmpCanvas, { ...baseOpts, scaleX: intScale, scaleY: 1, height: Math.max(8, barH) });

      if (tmpCanvas.width <= wPx) {
        const dx = Math.floor((wPx - tmpCanvas.width) / 2);
        // Draw 1:1 horizontally (ZERO stretching!), exact barH vertically
        ctx.drawImage(tmpCanvas, 0, 0, tmpCanvas.width, tmpCanvas.height, dx, 0, tmpCanvas.width, barH);
      } else {
        // Box is physically narrower than minimum 1-dot modules: fallback clamped draw
        ctx.drawImage(tmpCanvas, 0, 0, wPx, barH);
      }

      if (showText) {
        const fontPx = Math.max(8, Math.min(textBand - textGap, desiredFontPx));
        ctx.fillStyle = invert ? '#ffffff' : '#000000';
        ctx.font = `700 ${fontPx}px Arial, Helvetica, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        // Draw digits strictly below barH + textGap (zero overlap with bars!)
        ctx.fillText(cleanText, Math.round(wPx / 2), hPx);
      }
    }
  } catch {
    // Draw subtle error mark when data is invalid for chosen symbology
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, wPx - 4, hPx - 4);
  }
  return outCanvas;
}

/**
 * Validate whether text is compatible with the selected barcode symbology.
 */
export function validateBarcodeValue(symbology, value) {
  const res = generateBarcodeSVG({ symbology, text: value, showText: false });
  return res.ok ? { valid: true, message: 'Valid barcode' } : { valid: false, message: res.error };
}
