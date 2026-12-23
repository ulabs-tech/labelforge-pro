/**
 * Print Quality & Sharpness Doctor ("Printed text is fuzzy?").
 * Diagnoses DPI mismatches, fractional barcode dot widths, suboptimal print modes,
 * unreadable micro-text, quiet-zone issues, and overflow/clipping.
 */

import { mmToDots, snapBarcodeModuleMm } from './units.js';
import { getPrintModeMeta } from './printerProfiles.js';
import { resolveElementValue } from './variableResolver.js';

export function analyzePrintQuality({ template, printer, printSettings, sampleRow = null }) {
  const dpi = Number(printSettings?.dpi || printer?.dpi || template.dpi || 203);
  const modeId = printSettings?.printMode || printer?.language || 'zpl';
  const mode = getPrintModeMeta(modeId);
  const issues = [];
  let score = 100;

  // 1. Check Print Mode (biggest cause of fuzzy text on thermal printers!)
  if (printer && printer.language && printer.language !== 'pdf' && (modeId === 'pdf' || modeId === 'system')) {
    score -= 22;
    issues.push({
      id: 'mode-mismatch',
      severity: 'critical',
      title: `Using ${mode.shortName} instead of native ${printer.language.toUpperCase()}`,
      detail: `PDF / System drivers often apply anti-aliasing and scaling that make thermal text & barcodes fuzzy on ${printer.brand} printers. Switching to Native ${printer.language.toUpperCase()} sends razor-sharp 1-bit dots directly to the printhead.`,
      fixLabel: `Switch to Native ${printer.language.toUpperCase()}`,
      fixKey: 'switch-native-mode'
    });
  }

  // 2. Check Template/Job DPI vs Printer DPI match
  if (printer && Number(dpi) !== Number(printer.dpi)) {
    score -= 18;
    issues.push({
      id: 'dpi-mismatch',
      severity: 'critical',
      title: `Print DPI (${dpi}) ≠ Printer Printhead (${printer.dpi} DPI)`,
      detail: `When job resolution differs from the physical printhead (${printer.dpi} dpi), text and barcodes must be resampled, causing jagged edges and blurry bars.`,
      fixLabel: `Sync DPI to ${printer.dpi}`,
      fixKey: 'sync-dpi'
    });
  } else if (printer && template.dpi && Number(template.dpi) !== Number(printer.dpi)) {
    score -= 14;
    issues.push({
      id: 'template-dpi-mismatch',
      severity: 'warning',
      title: `Template DPI (${template.dpi}) ≠ Printer DPI (${printer.dpi})`,
      detail: `Syncing template DPI to ${printer.dpi} ensures barcode bar widths and dot grids match your printer exactly.`,
      fixLabel: `Sync DPI to ${printer.dpi}`,
      fixKey: 'sync-dpi'
    });
  }

  // 3. Check Multi-column total web width vs printer max width
  const cols = Number(template.columns || 1);
  const colGap = Number(template.colSpacing || 0);
  const totalWebWidth = cols * Number(template.width) + Math.max(0, cols - 1) * colGap;
  if (printer?.maxWidthMm && totalWebWidth > printer.maxWidthMm + 0.5) {
    score -= 16;
    issues.push({
      id: 'web-width-overflow',
      severity: 'warning',
      title: `Total roll width (${totalWebWidth.toFixed(1)} mm) exceeds printer max (${printer.maxWidthMm} mm)`,
      detail: `Right-side labels on multi-column rolls may clip or fail to print. Reduce column count, width, or switch to a wider printer.`,
      fixLabel: null,
      fixKey: null
    });
  }

  // 4. Inspect printable elements on canvas
  const visibleElements = (template.elements || []).filter((el) => {
    if (el.hidden) return false;
    // Ignore intentionally parked off-canvas scratchpad items
    const onCanvas =
      el.x < template.width &&
      el.y < template.height &&
      el.x + el.w > 0 &&
      el.y + el.h > 0;
    return onCanvas;
  });

  let unalignedBarcodes = 0;
  let clippedCount = 0;
  let microTextCount = 0;
  let narrowQuietZone = 0;

  for (const el of visibleElements) {
    // Clipping check
    if (
      el.x < -0.2 ||
      el.y < -0.2 ||
      el.x + el.w > template.width + 0.2 ||
      el.y + el.h > template.height + 0.2
    ) {
      clippedCount++;
    }

    // Barcode checks
    if (el.type === 'barcode') {
      const val = resolveElementValue(el, { row: sampleRow, serialIndex: 0 });
      const desiredMod = Number(el.moduleWidth || 0.25);
      const snap = snapBarcodeModuleMm(desiredMod, dpi);
      if (!snap.isExact && !el.dotSnapped) {
        unalignedBarcodes++;
      }
      if (snap.dots < 1 || (val.length > 10 && el.w < 24 && dpi <= 203)) {
        score -= 10;
        issues.push({
          id: `barcode-dense-${el.id}`,
          severity: 'warning',
          title: `Dense barcode "${val.slice(0, 16)}" at ${dpi} DPI`,
          detail: `At ${dpi} DPI (1 dot = ${(25.4 / dpi).toFixed(3)} mm), narrow bars need at least 2 dots (${((25.4 / dpi) * 2).toFixed(2)} mm) for reliable smartphone and laser scanning.`,
          fixLabel: 'Widen to 2-dot X-dim',
          fixKey: `snap-barcode-${el.id}`
        });
      }
      if (el.x < 1.5 || el.x + el.w > template.width - 1.5) {
        narrowQuietZone++;
      }
    }

    // Micro text check
    if (el.type === 'text' || el.type === 'date') {
      const ptSize = Number(el.fontSize || 7);
      const pxHeight = mmToDots((ptSize * 25.4) / 72, dpi);
      if (pxHeight < 12) {
        microTextCount++;
      }
    }
  }

  if (unalignedBarcodes > 0) {
    score -= Math.min(18, unalignedBarcodes * 9);
    issues.push({
      id: 'barcode-fractional-dots',
      severity: 'warning',
      title: `${unalignedBarcodes} barcode${unalignedBarcodes > 1 ? 's have' : ' has'} fractional dot bar widths`,
      detail: `Non-integer bar widths make some bars thicker than others on ${dpi} DPI printheads, causing scan failures.`,
      fixLabel: 'Snap all barcodes to integer dots',
      fixKey: 'snap-all-dots'
    });
  }

  if (microTextCount > 0) {
    score -= Math.min(12, microTextCount * 4);
    issues.push({
      id: 'micro-text',
      severity: 'info',
      title: `${microTextCount} text element${microTextCount > 1 ? 's are' : ' is'} very small (<12 dots tall at ${dpi} DPI)`,
      detail: `Small captions like "(Incl. of All Taxes)" print much crisper with "Ultra Sharp Threshold" mode and +1 stroke weight boost or 300 DPI media.`,
      fixLabel: 'Enable Ultra Sharp text threshold',
      fixKey: 'optimize-text-threshold'
    });
  }

  if (narrowQuietZone > 0) {
    score -= 6;
    issues.push({
      id: 'quiet-zone',
      severity: 'info',
      title: `${narrowQuietZone} barcode${narrowQuietZone > 1 ? 's sit' : ' sits'} close to the label edge`,
      detail: `Leave at least 1.5–2.0 mm white quiet zone on both sides of 1D barcodes so scanners read instantaneously.`,
      fixLabel: null,
      fixKey: null
    });
  }

  if (clippedCount > 0) {
    score -= 6;
    issues.push({
      id: 'edge-clipping',
      severity: 'info',
      title: `${clippedCount} element${clippedCount > 1 ? 's extend' : ' extends'} slightly past the cut edge`,
      detail: `Content outside the ${template.width}×${template.height} mm die-cut boundary will be clipped when printed.`,
      fixLabel: null,
      fixKey: null
    });
  }

  // 5. Darkness & threshold check
  if ((printSettings?.ditherMode || 'threshold') !== 'threshold') {
    score -= 6;
    issues.push({
      id: 'dither-text',
      severity: 'info',
      title: `Global dithering is set to "${printSettings.ditherMode}"`,
      detail: `Error-diffusion dithering is awesome for photos, but adds speckle to sharp text and barcodes. Use "Ultra Sharp Threshold" for crisp retail labels.`,
      fixLabel: 'Use Ultra Sharp Threshold',
      fixKey: 'optimize-text-threshold'
    });
  }

  score = Math.max(20, Math.min(100, score));
  const grade =
    score >= 92 ? { label: 'Razor Sharp', tone: 'good' }
      : score >= 75 ? { label: 'Good (Minor Tweaks)', tone: 'warn' }
        : { label: 'Fuzzy Risk — Fix Recommended', tone: 'bad' };

  return {
    score,
    grade,
    dpi,
    modeId,
    totalWebWidth,
    visibleCount: visibleElements.length,
    issues
  };
}

/**
 * Apply 1-click Auto-Optimize recommendations without altering visual layout.
 */
export function buildAutoOptimizePatch({ template, printer, printSettings }) {
  const nextDpi = Number(printer?.dpi || template.dpi || 203);
  const nextMode = printer?.language || printSettings?.printMode || 'zpl';
  const nextElements = (template.elements || []).map((el) => {
    if (el.type === 'barcode') {
      const snap = snapBarcodeModuleMm(Number(el.moduleWidth || 0.25), nextDpi, nextDpi >= 300 ? 2 : 2);
      return {
        ...el,
        moduleWidth: Number(snap.mm.toFixed(4)),
        dotSnapped: true
      };
    }
    return el;
  });

  return {
    templatePatch: {
      dpi: nextDpi,
      elements: nextElements
    },
    printSettingsPatch: {
      dpi: nextDpi,
      printMode: nextMode,
      ditherMode: 'threshold',
      threshold: 168,
      strokeBoost: nextDpi <= 203 ? 1 : 0,
      speed: Math.min(Number(printSettings?.speed || 4), 4)
    }
  };
}
