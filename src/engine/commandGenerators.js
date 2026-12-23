/**
 * Tagmint Precision Printer Command Engine v2 & Exact-Size Vector PDF Exporter.
 * Eliminates blank, hazy, truncated, and printer-hanging payloads across:
 *   Zebra (ZPL II, EPL2), TSC/TVS/Xprinter/Rollo/Munbyn (TSPL2),
 *   Godex (EZPL BMP), Epson/Star/Bixolon (Band-Chunked ESC/POS),
 *   Sato (Full-Hex SBPL), Honeywell/Datamax (DPL BMP), Mobile BT (CPCL),
 *   and Exact-mm PDF via jsPDF.
 */

import { jsPDF } from 'jspdf';
import { packBitsToBytes } from './dither.js';
import { mmToDotsInt } from './units.js';

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).toUpperCase().padStart(2, '0');
  }
  return hex;
}

function fmtMm(v) {
  const n = Number(v || 0);
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

/**
 * Normalize Tagmint's universal 1..30 darkness slider onto each printer language's native hardware scale.
 * Prevents TSPL2 / EPL2 clamping to max burn (15) which causes hazy/bleeding text and printhead overheating!
 */
export function mapDarknessForMode(darkness, mode = 'zpl') {
  const d = Math.max(1, Math.min(30, Number(darkness ?? 16)));
  if (mode === 'tspl' || mode === 'epl') {
    return { value: Math.max(1, Math.min(15, Math.round((d / 30) * 15))), max: 15, label: 'DENSITY' };
  }
  if (mode === 'ezpl') {
    return { value: Math.max(1, Math.min(19, Math.round((d / 30) * 19))), max: 19, label: '^H' };
  }
  if (mode === 'sbpl') {
    return { value: Math.max(1, Math.min(10, Math.round((d / 30) * 10))), max: 10, label: '#F' };
  }
  return { value: Math.round(d), max: 30, label: '~SD' };
}

/**
 * Build a genuine, uncompressed 1-bit Windows Monochrome BMP (top-down height < 0 OR bottom-up).
 * Used by Godex EZPL (~Eb) and Honeywell/Datamax DPL (<STX>IGB) for 100% spec-compliant image printing.
 * Palette: index 0 = white (255,255,255), index 1 = black (0,0,0) matching bits[] polarity (1 = black dot).
 */
export function createMonochromeBmp(bits, width, height, { bottomUp = true } = {}) {
  const rowBytes = Math.ceil(width / 8);
  const stride = Math.ceil(rowBytes / 4) * 4; // BMP rows are 4-byte aligned
  const pixelBytes = stride * height;
  const headerSize = 14 + 40 + 8; // BITMAPFILEHEADER + BITMAPINFOHEADER + 2-entry palette
  const totalSize = headerSize + pixelBytes;

  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);

  // BITMAPFILEHEADER (14 bytes)
  out[0] = 0x42; // 'B'
  out[1] = 0x4d; // 'M'
  dv.setUint32(2, totalSize, true);
  dv.setUint32(10, headerSize, true);

  // BITMAPINFOHEADER (40 bytes)
  dv.setUint32(14, 40, true);
  dv.setInt32(18, width, true);
  dv.setInt32(22, bottomUp ? height : -height, true);
  dv.setUint16(26, 1, true); // planes
  dv.setUint16(28, 1, true); // 1 bpp
  dv.setUint32(30, 0, true); // BI_RGB (uncompressed)
  dv.setUint32(34, pixelBytes, true);
  dv.setInt32(38, 7992, true); // ~203 DPI in px/m
  dv.setInt32(42, 7992, true);
  dv.setUint32(46, 2, true); // colors used
  dv.setUint32(50, 2, true); // important colors

  // Color palette (BGRA): index 0 = white, index 1 = black
  dv.setUint32(54, 0x00ffffff, true);
  dv.setUint32(58, 0x00000000, true);

  // Pixel data (MSB first per byte)
  for (let y = 0; y < height; y++) {
    const srcY = bottomUp ? height - 1 - y : y;
    const dstOff = headerSize + y * stride;
    const srcOff = srcY * width;
    for (let x = 0; x < width; x++) {
      if (bits[srcOff + x] === 1) {
        out[dstOff + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
  }
  return out;
}

/**
 * Zebra ZPL II ACS (Alternative Data Compression) run-length encoder for a single row.
 * Spec: G=1..Y=19, g=20..y=380, z=400. Trailing 0s compress to ',' and all-F rows to '!'.
 */
function compressZplHexRow(hexRow) {
  if (/^0+$/.test(hexRow)) return ',';
  if (/^F+$/.test(hexRow)) return '!';

  // Trim trailing '0' run so Zebra fills the rest of the row via ',' (saves bytes, stops overflows)
  const trimmed = hexRow.replace(/0+$/, '');
  const hasTrailingZeros = trimmed.length < hexRow.length;

  let out = '';
  let i = 0;
  while (i < trimmed.length) {
    const ch = trimmed[i];
    let count = 1;
    while (i + count < trimmed.length && trimmed[i + count] === ch) count++;
    if (count > 2) {
      let rem = count;
      while (rem >= 400) {
        out += 'z';
        rem -= 400;
      }
      if (rem >= 20) {
        const hi = Math.floor(rem / 20);
        out += String.fromCharCode(102 + hi); // g=20..y=380
        rem %= 20;
      }
      if (rem >= 1) {
        out += String.fromCharCode(70 + rem); // G=1..Y=19
      }
      out += ch;
    } else {
      out += ch.repeat(count);
    }
    i += count;
  }
  if (hasTrailingZeros) out += ',';
  return out;
}

/**
 * Reference ZPL II ACS decoder (used by unit tests to prove 100% bit-for-bit lossless encoding).
 */
export function decodeZplAcs(encoded, bytesPerRow, height) {
  const rowHexLen = bytesPerRow * 2;
  const rows = [];
  let cur = '';
  let repeat = 0;

  for (let i = 0; i < encoded.length; i++) {
    const ch = encoded[i];
    if (ch === '\r' || ch === '\n' || ch === ' ') continue;
    if (ch === ':') {
      const prev = rows.length ? rows[rows.length - 1] : '0'.repeat(rowHexLen);
      rows.push(prev);
      cur = '';
      repeat = 0;
      continue;
    }
    if (ch === ',') {
      rows.push(cur.padEnd(rowHexLen, '0').slice(0, rowHexLen));
      cur = '';
      repeat = 0;
      continue;
    }
    if (ch === '!') {
      rows.push(cur.padEnd(rowHexLen, 'F').slice(0, rowHexLen));
      cur = '';
      repeat = 0;
      continue;
    }
    const code = ch.charCodeAt(0);
    if (ch === 'z') {
      repeat += 400;
    } else if (code >= 103 && code <= 121) { // g..y
      repeat += (code - 102) * 20;
    } else if (code >= 71 && code <= 89) { // G..Y
      repeat += code - 70;
    } else {
      const count = repeat > 0 ? repeat : 1;
      cur += ch.toUpperCase().repeat(count);
      repeat = 0;
      while (cur.length >= rowHexLen) {
        rows.push(cur.slice(0, rowHexLen));
        cur = cur.slice(rowHexLen);
      }
    }
  }
  while (rows.length < height) rows.push('0'.repeat(rowHexLen));
  const out = new Uint8Array(bytesPerRow * height);
  for (let y = 0; y < height; y++) {
    const r = rows[y];
    for (let b = 0; b < bytesPerRow; b++) {
      out[y * bytesPerRow + b] = parseInt(r.slice(b * 2, b * 2 + 2), 16) || 0;
    }
  }
  return out;
}

/**
 * Generate Zebra ZPL II v2 command stream.
 * - Uses absolute ~SD00..30 (never negative relative ^MD which causes blank white labels!)
 * - Resets ^PMN ^PON ^FWN so previous jobs can never leave printer inverted/mirrored
 * - Streams single-line ^GFA (zero stray CRLF inside image data!)
 * - Supports ':' row-repeat ACS compression (60-90% smaller) OR 'raw' hex for clone emulators
 */
export function generateZPL(renderedRows, opts = {}) {
  const {
    dpi = 203,
    darkness = 16,
    speed = 4,
    mediaType = 'transfer',
    sensorType = 'gap',
    postPrint = 'tear',
    xOffsetMm = 0,
    yOffsetMm = 0,
    copies = 1,
    zplEncoding = 'acs' // 'acs' | 'raw'
  } = opts;

  const mediaCmd = mediaType === 'direct' ? '^MTD' : '^MTT';
  const trackCmd = sensorType === 'blackmark' ? '^MNM' : sensorType === 'continuous' ? '^MNN' : '^MNY';
  const modeMap = { tear: 'T', peel: 'P', cut: 'C', rewind: 'R' };
  const mmCmd = `^MM${modeMap[postPrint] || 'T'}`;
  const lhX = mmToDotsInt(xOffsetMm, dpi);
  const lhY = mmToDotsInt(yOffsetMm, dpi);
  const absDark = String(mapDarknessForMode(darkness, 'zpl').value).padStart(2, '0');
  const spd = Math.max(2, Math.min(12, Math.round(Number(speed) || 4)));

  const chunks = [];
  for (const row of renderedRows) {
    const { bits, width, height } = row;
    const { bytes, bytesPerRow } = packBitsToBytes(bits, width, height, false);
    const totalBytes = bytes.length;

    let payload = '';
    if (zplEncoding === 'raw') {
      payload = bytesToHex(bytes);
    } else {
      let prevHex = null;
      for (let y = 0; y < height; y++) {
        const slice = bytes.subarray(y * bytesPerRow, (y + 1) * bytesPerRow);
        const hexRow = bytesToHex(slice);
        if (prevHex !== null && hexRow === prevHex) {
          payload += ':';
        } else {
          payload += compressZplHexRow(hexRow);
          prevHex = hexRow;
        }
      }
    }

    // Emit ~SD before ^XA per Zebra ZPL II Programming Guide (prevents Link-OS ignoring tilde commands)
    chunks.push([
      `~SD${absDark}`,
      '^XA',
      '^CI28',
      '^PMN',
      '^PON',
      '^FWN',
      `^PW${width}`,
      `^LL${height}`,
      `^LH${lhX},${lhY}`,
      `^PR${spd},${spd}`,
      mediaCmd,
      trackCmd,
      mmCmd,
      `^FO0,0^GFA,${totalBytes},${totalBytes},${bytesPerRow},${payload}^FS`,
      `^PQ${Math.max(1, Number(row.copies ?? copies))},0,1,Y`,
      '^XZ'
    ].join('\r\n'));
  }

  const text = chunks.join('\r\n\r\n') + '\r\n';
  return {
    mime: 'text/plain',
    ext: 'zpl',
    text,
    bytes: new TextEncoder().encode(text)
  };
}

/**
 * Generate TSPL / TSPL2 v2 command stream (TSC, TVS LP 46, Xprinter, Munbyn, Rollo, Gprinter, HPRT).
 * - Emits SIZE/GAP/SPEED/DENSITY/DIRECTION/SET header ONCE per job (prevents blank skipped labels & hangs!)
 * - Maps 1..30 darkness cleanly onto hardware 1..15 DENSITY (prevents max-burn hazy/bleeding text!)
 */
export function generateTSPL(renderedRows, opts = {}) {
  const {
    webWidthMm = 103,
    labelHeightMm = 25,
    gapMm = 2,
    sensorType = 'gap',
    darkness = 16,
    speed = 3,
    tearOffMm = 0,
    postPrint = 'tear',
    copies = 1
  } = opts;

  const density = mapDarknessForMode(darkness, 'tspl').value;
  const spd = Math.max(1, Math.min(12, Math.round(Number(speed) || 3)));
  const postCmd = postPrint === 'cut'
    ? 'SET CUTTER ON'
    : postPrint === 'peel'
      ? 'SET PEEL ON'
      : postPrint === 'rewind'
        ? 'SET TEAR OFF'
        : 'SET TEAR ON';

  const headerLines = [
    `SIZE ${fmtMm(webWidthMm)} mm,${fmtMm(labelHeightMm)} mm`,
    sensorType === 'blackmark'
      ? `BLINE ${fmtMm(Math.max(1, gapMm))} mm,${fmtMm(tearOffMm)} mm`
      : sensorType === 'continuous'
        ? 'GAP 0 mm,0 mm'
        : `GAP ${fmtMm(Math.max(1, gapMm))} mm,${fmtMm(tearOffMm)} mm`,
    `SPEED ${spd}`,
    `DENSITY ${density}`,
    'DIRECTION 1,0',
    'REFERENCE 0,0',
    'OFFSET 0 mm',
    'SHIFT 0',
    'CODEPAGE UTF-8',
    postCmd
  ];

  const enc = new TextEncoder();
  const parts = [];
  const headerStr = `${headerLines.join('\r\n')}\r\n`;
  parts.push(enc.encode(headerStr));
  let previewText = headerStr;

  for (const row of renderedRows) {
    const { bits, width, height } = row;
    // TSPL BITMAP polarity: 0 = black heated dot, 1 = white paper
    const { bytes, bytesPerRow } = packBitsToBytes(bits, width, height, true);
    const cmdStart = `CLS\r\nBITMAP 0,0,${bytesPerRow},${height},0,`;
    const cmdEnd = `\r\nPRINT ${Math.max(1, Number(row.copies ?? copies))},1\r\n`;
    parts.push(enc.encode(cmdStart), bytes, enc.encode(cmdEnd));
    previewText += `${cmdStart}<${bytes.length} binary bitmap bytes>${cmdEnd}`;
  }

  const totalLen = parts.reduce((acc, a) => acc + a.length, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const p of parts) {
    merged.set(p, offset);
    offset += p.length;
  }

  return {
    mime: 'application/octet-stream',
    ext: 'tspl',
    text: previewText.trimEnd(),
    bytes: merged
  };
}

/**
 * Generate EPL2 v2 command stream (Legacy Zebra LP2844 / TLP2844 / Eltron).
 * Maps darkness 1..30 -> 0..15 properly.
 */
export function generateEPL(renderedRows, opts = {}) {
  const { dpi = 203, gapMm = 2, darkness = 16, speed = 3, copies = 1 } = opts;
  const enc = new TextEncoder();
  const parts = [];
  let previewText = '';
  const gapDots = mmToDotsInt(gapMm, dpi);
  const density = mapDarknessForMode(darkness, 'epl').value;
  const spd = Math.max(1, Math.min(6, Math.round(Number(speed) || 3)));

  for (const row of renderedRows) {
    const { bits, width, height } = row;
    const { bytes, bytesPerRow } = packBitsToBytes(bits, width, height, true);
    const head = [
      '',
      'N',
      `q${width}`,
      `Q${height},${gapDots}`,
      `S${spd}`,
      `D${density}`,
      'ZT',
      `GW0,0,${bytesPerRow},${height},`
    ].join('\n');
    const tail = `\nP${Math.max(1, Number(row.copies ?? copies))}\n`;
    parts.push(enc.encode(head), bytes, enc.encode(tail));
    previewText += `${head}<${bytes.length} raw EPL bitmap bytes>${tail}\n`;
  }

  const totalLen = parts.reduce((acc, a) => acc + a.length, 0);
  const merged = new Uint8Array(totalLen);
  let off = 0;
  for (const p of parts) {
    merged.set(p, off);
    off += p.length;
  }

  return { mime: 'application/octet-stream', ext: 'epl', text: previewText.trim(), bytes: merged };
}

/**
 * Generate Godex EZPL v2 command stream using spec-compliant ~Eb BMP download + Y recall.
 * Clears previous image (~MDELG,TMINT) so RAM never fills up and hangs the printer.
 */
export function generateEZPL(renderedRows, opts = {}) {
  const { webWidthMm = 103, labelHeightMm = 25, gapMm = 2, darkness = 16, speed = 3, copies = 1 } = opts;
  const enc = new TextEncoder();
  const parts = [];
  let previewText = '';
  const heat = mapDarknessForMode(darkness, 'ezpl').value;
  const spd = Math.max(2, Math.min(8, Math.round(Number(speed) || 3)));

  for (let idx = 0; idx < renderedRows.length; idx++) {
    const row = renderedRows[idx];
    const { bits, width, height } = row;
    const bmp = createMonochromeBmp(bits, width, height, { bottomUp: true });
    const name = 'TMINTLBL';
    const dlHead = `~MDELG,${name}\r\n~Eb,${name},${bmp.length}\r\n`;
    const printCmd = [
      '',
      `^Q${Math.round(labelHeightMm)},${Math.round(gapMm)}`,
      `^W${Math.round(webWidthMm)}`,
      `^H${heat}`,
      `^P${Math.max(1, Number(row.copies ?? copies))}`,
      `^S${spd}`,
      '^AD',
      '^C1',
      '^R0',
      '^L',
      `Y0,0,${name}`,
      'E',
      ''
    ].join('\r\n');
    parts.push(enc.encode(dlHead), bmp, enc.encode(printCmd));
    previewText += `${dlHead}<${bmp.length} 1-bit BMP bytes>${printCmd}\n`;
  }

  const totalLen = parts.reduce((acc, a) => acc + a.length, 0);
  const merged = new Uint8Array(totalLen);
  let off = 0;
  for (const p of parts) {
    merged.set(p, off);
    off += p.length;
  }

  return { mime: 'application/octet-stream', ext: 'ezpl', text: previewText.trim(), bytes: merged };
}

/**
 * Generate Band-Chunked ESC/POS v2 raster bit-image stream (GS v 0).
 * - Emits ESC @ ONCE per job (prevents resetting printer baud/font/density tables mid-batch)
 * - Chunks height into <= 256-dot bands so budget receipt/label printers never overflow RAM & hang!
 */
export function generateESCPOS(renderedRows, opts = {}) {
  const { postPrint = 'cut', bandHeight = 256 } = opts;
  const chunks = [new Uint8Array([0x1b, 0x40])]; // Single ESC @ Init
  const maxBand = Math.max(16, Math.min(256, Math.round(bandHeight)));

  for (const row of renderedRows) {
    const { bits, width, height } = row;
    const { bytes, bytesPerRow } = packBitsToBytes(bits, width, height, false);
    const repeat = Math.max(1, Number(row.copies ?? 1));
    const xL = bytesPerRow & 0xff;
    const xH = (bytesPerRow >> 8) & 0xff;

    for (let r = 0; r < repeat; r++) {
      for (let y = 0; y < height; y += maxBand) {
        const bh = Math.min(maxBand, height - y);
        const yL = bh & 0xff;
        const yH = (bh >> 8) & 0xff;
        const slice = bytes.subarray(y * bytesPerRow, (y + bh) * bytesPerRow);
        chunks.push(new Uint8Array([0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH]), slice);
      }
      chunks.push(new Uint8Array([0x1b, 0x64, 0x03])); // Feed 3 lines
      if (postPrint === 'cut') {
        chunks.push(new Uint8Array([0x1d, 0x56, 0x42, 0x00])); // Partial Cut
      }
    }
  }

  const totalLen = chunks.reduce((a, b) => a + b.length, 0);
  const merged = new Uint8Array(totalLen);
  let off = 0;
  for (const c of chunks) {
    merged.set(c, off);
    off += c.length;
  }
  return {
    mime: 'application/octet-stream',
    ext: 'bin',
    text: `; ESC/POS v2 Band-Chunked Raster Stream (${merged.length} bytes, max band ${maxBand} dots)\n; ESC @ (Init Once) -> GS v 0 bands -> ${postPrint === 'cut' ? 'GS V B 0 (Partial Cut)' : 'Feed'}\n; Hex head: ${bytesToHex(merged.subarray(0, 48))}...`,
    bytes: merged
  };
}

/**
 * Generate Sato SBPL v2 command stream — FULL untruncated <ESC>GH hex (chunked <= 999 dots per strip).
 */
export function generateSBPL(renderedRows, opts = {}) {
  const { darkness = 16, speed = 4, copies = 1 } = opts;
  const ESC = '\x1b';
  const STX = '\x02';
  const ETX = '\x03';
  const spd = Math.min(10, Math.max(1, Math.round(speed)));
  const drk = mapDarknessForMode(darkness, 'sbpl').value;
  const blocks = [];

  for (const row of renderedRows) {
    const { bits, width, height } = row;
    const { bytes, bytesPerRow } = packBitsToBytes(bits, width, height, false);
    const bStr = String(bytesPerRow).padStart(3, '0');
    let body = `${STX}${ESC}A${ESC}A3H0001V0001${ESC}CS${spd}${ESC}#F${drk}`;

    // Split vertically into <= 999-dot bands so <ESC>GH<bbb><vvv> never overflows 3 digits
    for (let y = 0; y < height; y += 999) {
      const stripH = Math.min(999, height - y);
      const vStr = String(stripH).padStart(3, '0');
      const slice = bytes.subarray(y * bytesPerRow, (y + stripH) * bytesPerRow);
      body += `${ESC}H0000${ESC}V${String(y).padStart(4, '0')}${ESC}GH${bStr}${vStr}${bytesToHex(slice)}`;
    }
    body += `${ESC}Q${Math.max(1, Number(row.copies ?? copies))}${ESC}Z${ETX}`;
    blocks.push(body);
  }

  const fullText = blocks.join('');
  const readable = fullText.replace(/\x1b/g, '<ESC>').replace(/\x02/g, '<STX>').replace(/\x03/g, '<ETX>');
  return {
    mime: 'application/octet-stream',
    ext: 'sbpl',
    text: readable,
    bytes: new TextEncoder().encode(fullText)
  };
}

/**
 * Generate Datamax / Honeywell DPL v2 command stream using spec-compliant <STX>IGB 1-bit BMP upload.
 * Fixes catastrophic truncation & invalid graphic header bug from v1.x.
 */
export function generateDPL(renderedRows, opts = {}) {
  const { darkness = 16, copies = 1 } = opts;
  const enc = new TextEncoder();
  const parts = [];
  let previewText = '';
  const heat = String(Math.max(0, Math.min(30, Math.round(darkness)))).padStart(2, '0');

  for (const row of renderedRows) {
    const { bits, width, height } = row;
    const bmp = createMonochromeBmp(bits, width, height, { bottomUp: true });
    const imgName = 'TMINTLBL';
    const qty = String(Math.max(1, Number(row.copies ?? copies))).padStart(4, '0');
    const dlHead = `\x02IGB${imgName}\r`;
    const fmt = `\x02L\r\nH${heat}\r\nD11\r\nQ${qty}\r\n1Y1100000000000${imgName}\r\nE\r\n`;
    parts.push(enc.encode(dlHead), bmp, enc.encode(fmt));
    previewText += `<STX>IGB${imgName}<CR><${bmp.length} 1-bit BMP bytes><STX>L\r\nH${heat}\r\nD11\r\nQ${qty}\r\n1Y1100000000000${imgName}\r\nE\r\n`;
  }

  const totalLen = parts.reduce((acc, a) => acc + a.length, 0);
  const merged = new Uint8Array(totalLen);
  let off = 0;
  for (const p of parts) {
    merged.set(p, off);
    off += p.length;
  }

  return { mime: 'application/octet-stream', ext: 'dpl', text: previewText.trim(), bytes: merged };
}

/**
 * Generate CPCL mobile Bluetooth printer stream.
 */
export function generateCPCL(renderedRows, opts = {}) {
  const { dpi = 203, darkness = 16, speed = 3, sensorType = 'gap', copies = 1 } = opts;
  const blocks = [];
  const spd = Math.max(0, Math.min(5, Math.round(speed)));
  const tone = Math.max(-99, Math.min(200, Math.round((darkness - 15) * 6)));

  for (const row of renderedRows) {
    const { bits, width, height } = row;
    const { bytes, bytesPerRow } = packBitsToBytes(bits, width, height, false);
    const hex = bytesToHex(bytes);
    blocks.push([
      `! 0 ${dpi} ${dpi} ${height} ${Math.max(1, Number(row.copies ?? copies))}`,
      `PAGE-WIDTH ${width}`,
      `SPEED ${spd}`,
      `TONE ${tone}`,
      sensorType === 'continuous' ? 'JOURNAL' : 'GAP-SENSE',
      `EG ${bytesPerRow} ${height} 0 0 ${hex}`,
      'FORM',
      'PRINT'
    ].join('\r\n'));
  }
  const text = blocks.join('\r\n\r\n') + '\r\n';
  return { mime: 'text/plain', ext: 'cpcl', text, bytes: new TextEncoder().encode(text) };
}

/**
 * Return the safe cancel / buffer-reset command sequence to unhang a stuck printer.
 */
export function buildResetCommand(mode = 'zpl') {
  if (mode === 'zpl') return new TextEncoder().encode('~JA\r\n~JX\r\n'); // Cancel all + clear input
  if (mode === 'tspl') return new TextEncoder().encode('\x18\r\nCLS\r\n'); // CAN + Clear image buffer
  if (mode === 'escpos') return new Uint8Array([0x1b, 0x40]); // ESC @
  if (mode === 'epl') return new TextEncoder().encode('\nN\n');
  if (mode === 'ezpl') return new TextEncoder().encode('~Z\r\n');
  if (mode === 'dpl') return new TextEncoder().encode('\x02c\r');
  if (mode === 'sbpl') return new TextEncoder().encode('\x18\x1bA\x1bZ');
  return new TextEncoder().encode('\x18\r\n');
}

/**
 * Generate exact physical millimeter PDF (Roll row OR A4/Letter sticker sheet grid!).
 */
export function generateExactPDF(renderedRows, opts = {}) {
  const {
    webWidthMm = 103,
    labelHeightMm = 25,
    sheetMode = 'roll',
    sheetMarginTopMm = 10,
    sheetMarginLeftMm = 7,
    rowSpacingMm = 2,
    rowsPerSheet = 8
  } = opts;

  if (sheetMode === 'a4' || sheetMode === 'letter') {
    const format = sheetMode === 'a4' ? 'a4' : 'letter';
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format });
    renderedRows.forEach((row, idx) => {
      const slot = idx % rowsPerSheet;
      if (idx > 0 && slot === 0) doc.addPage(format, 'portrait');
      const dataUrl = row.canvas.toDataURL('image/png');
      const y = sheetMarginTopMm + slot * (labelHeightMm + rowSpacingMm);
      doc.addImage(dataUrl, 'PNG', sheetMarginLeftMm, y, webWidthMm, labelHeightMm, undefined, 'NONE');
    });
    return doc;
  }

  const orientation = webWidthMm >= labelHeightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [webWidthMm, labelHeightMm],
    compress: true
  });

  renderedRows.forEach((row, idx) => {
    if (idx > 0) doc.addPage([webWidthMm, labelHeightMm], orientation);
    const dataUrl = row.canvas.toDataURL('image/png');
    doc.addImage(dataUrl, 'PNG', 0, 0, webWidthMm, labelHeightMm, undefined, 'NONE');
  });
  return doc;
}

/**
 * Unified dispatcher returning printable command package for any native thermal language.
 */
export function compilePrinterStream(mode, renderedRows, opts = {}) {
  switch (mode) {
    case 'zpl': return generateZPL(renderedRows, opts);
    case 'tspl': return generateTSPL(renderedRows, opts);
    case 'epl': return generateEPL(renderedRows, opts);
    case 'ezpl': return generateEZPL(renderedRows, opts);
    case 'escpos': return generateESCPOS(renderedRows, opts);
    case 'sbpl': return generateSBPL(renderedRows, opts);
    case 'dpl': return generateDPL(renderedRows, opts);
    case 'cpcl': return generateCPCL(renderedRows, opts);
    default: return generateZPL(renderedRows, opts);
  }
}

export function downloadBlob(content, filename, mime = 'application/octet-stream') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
