/**
 * Thermal 1-bit monochrome image processing & dithering engine.
 * Converts RGBA ImageData into crisp thermal dots (0 = white/unprinted, 1 = black/heated).
 */

export const DITHER_MODES = [
  { id: 'threshold', name: 'Ultra Sharp Threshold', desc: 'Zero blur — ideal for text, barcodes, logos' },
  { id: 'atkinson', name: 'Atkinson (Thermal Best)', desc: 'Clean high-contrast photos without muddy midtones' },
  { id: 'floyd', name: 'Floyd-Steinberg', desc: 'Smooth error diffusion for detailed grayscale images' },
  { id: 'bayer', name: 'Ordered Bayer 4×4', desc: 'Consistent halftone pattern for gradients' },
  { id: 'halftone', name: 'Dot Halftone', desc: 'Classic clustered-dot print look for photos' }
];

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5]
];

const HALFTONE_4X4 = [
  [12, 5, 6, 13],
  [4, 0, 1, 7],
  [11, 3, 2, 8],
  [15, 10, 9, 14]
];

/**
 * Compute grayscale luminance buffer (0..255, higher = brighter/whiter) with brightness & contrast.
 */
export function toGrayscaleBuffer(imageData, { brightness = 0, contrast = 0, invert = false } = {}) {
  const { data, width, height } = imageData;
  const len = width * height;
  const gray = new Float32Array(len);
  // Contrast factor (-100..100 -> 0..~4)
  const c = Math.max(-99, Math.min(99, contrast));
  const cFactor = (259 * (c * 2.55 + 255)) / (255 * (259 - c * 2.55));
  const bOffset = brightness * 2.55;

  for (let i = 0; i < len; i++) {
    const p = i * 4;
    const alpha = data[p + 3] / 255;
    // Composite over white paper background
    const r = data[p] * alpha + 255 * (1 - alpha);
    const g = data[p + 1] * alpha + 255 * (1 - alpha);
    const b = data[p + 2] * alpha + 255 * (1 - alpha);
    let lum = 0.299 * r + 0.587 * g + 0.114 * b;
    lum = cFactor * (lum - 128) + 128 + bOffset;
    if (invert) lum = 255 - lum;
    gray[i] = lum < 0 ? 0 : lum > 255 ? 255 : lum;
  }
  return gray;
}

/**
 * Convert ImageData to packed 1-bit binary array (Uint8Array of 0 or 1, 1 = black dot).
 */
export function binarizeImageData(imageData, options = {}) {
  const {
    mode = 'threshold',
    threshold = 158,
    brightness = 0,
    contrast = 0,
    invert = false,
    strokeBoost = 0
  } = options;
  const { width, height } = imageData;
  const gray = toGrayscaleBuffer(imageData, { brightness, contrast, invert });
  const bits = new Uint8Array(width * height);

  if (mode === 'threshold') {
    for (let i = 0; i < gray.length; i++) {
      bits[i] = gray[i] < threshold ? 1 : 0;
    }
  } else if (mode === 'bayer' || mode === 'halftone') {
    const matrix = mode === 'bayer' ? BAYER_4X4 : HALFTONE_4X4;
    const bias = (threshold - 128) * 0.7;
    for (let y = 0; y < height; y++) {
      const row = matrix[y & 3];
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const t = ((row[x & 3] + 0.5) / 16) * 255 + bias;
        bits[idx] = gray[idx] < t ? 1 : 0;
      }
    }
  } else if (mode === 'atkinson') {
    const bias = 128 - threshold;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const oldVal = gray[idx] + bias;
        const newVal = oldVal < 128 ? 0 : 255;
        bits[idx] = newVal === 0 ? 1 : 0;
        const err = (oldVal - newVal) / 8;
        if (x + 1 < width) gray[idx + 1] += err;
        if (x + 2 < width) gray[idx + 2] += err;
        if (y + 1 < height) {
          if (x > 0) gray[idx + width - 1] += err;
          gray[idx + width] += err;
          if (x + 1 < width) gray[idx + width + 1] += err;
        }
        if (y + 2 < height) gray[idx + width * 2] += err;
      }
    }
  } else {
    // Floyd-Steinberg error diffusion
    const bias = 128 - threshold;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const oldVal = gray[idx] + bias;
        const newVal = oldVal < 128 ? 0 : 255;
        bits[idx] = newVal === 0 ? 1 : 0;
        const err = oldVal - newVal;
        if (x + 1 < width) gray[idx + 1] += err * (7 / 16);
        if (y + 1 < height) {
          if (x > 0) gray[idx + width - 1] += err * (3 / 16);
          gray[idx + width] += err * (5 / 16);
          if (x + 1 < width) gray[idx + width + 1] += err * (1 / 16);
        }
      }
    }
  }

  // Optional morphological weight boost for ultra-fine 203 DPI thermal text
  if (strokeBoost > 0) {
    return dilateBits(bits, width, height, strokeBoost);
  }
  return bits;
}

/**
 * Light right/bottom directional dilation so tiny thermal text prints crisp without closing counters.
 */
function dilateBits(src, width, height, level = 1) {
  let current = src;
  for (let pass = 0; pass < level; pass++) {
    const out = new Uint8Array(current);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (current[idx] === 1) {
          if (pass % 2 === 0 && x + 1 < width) out[idx + 1] = 1;
          else if (pass % 2 === 1 && y + 1 < height) out[idx + width] = 1;
        }
      }
    }
    current = out;
  }
  return current;
}

/**
 * Write packed 1-bit dots back into RGBA ImageData for crisp monochrome preview rendering.
 */
export function bitsToImageData(bits, width, height, { inkColor = [15, 23, 42], paperColor = [255, 255, 255] } = {}) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < bits.length; i++) {
    const p = i * 4;
    const c = bits[i] ? inkColor : paperColor;
    out[p] = c[0];
    out[p + 1] = c[1];
    out[p + 2] = c[2];
    out[p + 3] = 255;
  }
  return new ImageData(out, width, height);
}

/**
 * Pack 1-bit array into row-aligned MSB-first bytes (standard for ZPL ^GFA, TSPL BITMAP, EPL GW, ESC/POS GS v 0).
 * @param {boolean} invertPolarity true = 0 means black (TSPL BITMAP / EPL GW)
 */
export function packBitsToBytes(bits, width, height, invertPolarity = false) {
  const bytesPerRow = Math.ceil(width / 8);
  const packed = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    const rowOut = y * bytesPerRow;
    const rowIn = y * width;
    for (let x = 0; x < width; x++) {
      const isBlack = bits[rowIn + x] === 1;
      const bitVal = invertPolarity ? (isBlack ? 0 : 1) : (isBlack ? 1 : 0);
      if (bitVal) {
        packed[rowOut + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  if (invertPolarity) {
    // Pad trailing unused bits in each row as white (1)
    const remainder = width & 7;
    if (remainder !== 0) {
      const padMask = (1 << (8 - remainder)) - 1;
      for (let y = 0; y < height; y++) {
        packed[y * bytesPerRow + (bytesPerRow - 1)] |= padMask;
      }
    }
  }
  return { bytes: packed, bytesPerRow };
}
