/**
 * Precision unit conversion and dot-alignment utilities.
 * Thermal printers operate on integer physical dots (e.g., 203 dpi = 8 dots/mm).
 * Avoiding fractional dot dimensions eliminates sub-pixel blur and unreadable barcodes.
 */

export const MM_PER_INCH = 25.4;
export const PT_PER_INCH = 72;
export const MM_PER_PT = MM_PER_INCH / PT_PER_INCH;

export function mmToIn(mm) {
  return mm / MM_PER_INCH;
}

export function inToMm(inches) {
  return inches * MM_PER_INCH;
}

export function mmToDots(mm, dpi) {
  return (mm * dpi) / MM_PER_INCH;
}

export function dotsToMm(dots, dpi) {
  return (dots * MM_PER_INCH) / dpi;
}

export function mmToDotsInt(mm, dpi) {
  return Math.round(mmToDots(mm, dpi));
}

export function snapMmToDot(mm, dpi) {
  return dotsToMm(mmToDotsInt(mm, dpi), dpi);
}

export function mmToPt(mm) {
  return mm / MM_PER_PT;
}

export function ptToMm(pt) {
  return pt * MM_PER_PT;
}

/**
 * Format a mm measurement into the active display unit ('mm' | 'in' | 'dots').
 */
export function formatMeasure(mm, unit = 'mm', dpi = 203, decimals = 1) {
  if (unit === 'in') return `${mmToIn(mm).toFixed(3)} in`;
  if (unit === 'dots') return `${mmToDotsInt(mm, dpi)} dots`;
  return `${Number(mm).toFixed(decimals)} mm`;
}

export function parseToMm(value, unit = 'mm', dpi = 203) {
  const num = Number.parseFloat(value);
  if (!Number.isFinite(num)) return 0;
  if (unit === 'in') return inToMm(num);
  if (unit === 'dots') return dotsToMm(num, dpi);
  return num;
}

export function roundMm(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function dotsPerMm(dpi) {
  return dpi / MM_PER_INCH;
}

/**
 * Given a desired barcode narrow-bar X-dimension in mm, snap it to an exact integer
 * dot width at the target printer DPI for maximum laser/camera scanner readability.
 */
export function snapBarcodeModuleMm(desiredMm, dpi, minDots = 1) {
  const rawDots = mmToDots(desiredMm, dpi);
  const snappedDots = Math.max(minDots, Math.round(rawDots));
  return {
    dots: snappedDots,
    mm: dotsToMm(snappedDots, dpi),
    isExact: Math.abs(rawDots - snappedDots) < 0.06,
    driftPct: Math.abs(rawDots - snappedDots) / Math.max(rawDots, 0.001) * 100
  };
}
