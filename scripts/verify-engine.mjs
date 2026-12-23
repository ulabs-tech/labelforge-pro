import assert from 'node:assert/strict';
import { mmToDotsInt, snapBarcodeModuleMm } from '../src/engine/units.js';
import { generateBarcodeSVG } from '../src/engine/barcodeEngine.js';
import { packBitsToBytes, binarizeImageData } from '../src/engine/dither.js';
import { compilePrinterStream, decodeZplAcs, mapDarknessForMode, createMonochromeBmp, buildResetCommand } from '../src/engine/commandGenerators.js';
import { parseDelimitedText, resolveElementValue } from '../src/engine/variableResolver.js';
import { analyzePrintQuality, buildAutoOptimizePatch } from '../src/engine/qualityDoctor.js';
import { exportTmintPackage, importTmintPackage, TMINT_MAGIC } from '../src/engine/tmintFormat.js';
import { createDefaultPBMC, createBlankDoc, SAMPLE_BATCH_DATA } from '../src/data/presets.js';
import { BUILTIN_PRINTER_PROFILES } from '../src/engine/printerProfiles.js';

// 1. Units & Dot Alignment
assert.equal(mmToDotsInt(50, 203), 400);
assert.equal(mmToDotsInt(25, 203), 200);
assert.equal(mmToDotsInt(50, 300), 591);
const snap = snapBarcodeModuleMm(0.25, 203);
assert.equal(snap.dots, 2);
assert.equal(snap.isExact, true);
console.log('✓ Units & integer dot snapping passed');

// 2. Barcode Engine (bwip-js SVG)
for (const [sym, val] of [
  ['code128', '1042600102239'],
  ['ean13', '8901234567890'],
  ['code39', 'PBMC-2026'],
  ['qrcode', 'https://tagmint.app/1042600102239'],
  ['datamatrix', 'PBMC-1042600102239'],
  ['pdf417', 'PBMC|3310.00']
]) {
  const res = generateBarcodeSVG({ symbology: sym, text: val, dpi: 203 });
  assert.equal(res.ok, true, `Failed ${sym}: ${res.error}`);
  assert.ok(res.svg.includes('<svg'), `Invalid SVG for ${sym}`);
}
console.log('✓ 1D & 2D barcode SVG generation passed (6 symbologies)');

// 3. Variables & CSV Parser
const csv = parseDelimitedText('PRODUCT,MRP\n"DOKRA, GANESH",3310.00\nTERRACOTTA,1450.00');
assert.equal(csv.rows.length, 2);
assert.equal(csv.rows[0].PRODUCT, 'DOKRA, GANESH');
assert.equal(resolveElementValue({ type: 'text', text: '{{PRODUCT}} - ₹{{MRP}}' }, { row: csv.rows[0] }), 'DOKRA, GANESH - ₹3310.00');
assert.equal(resolveElementValue({ type: 'date', subMode: 'serial', prefix: 'SN-', serialStart: 10, serialPad: 4 }, { serialIndex: 2 }), 'SN-0012');
console.log('✓ Variable resolver & RFC-4180 CSV parser passed');

// 4. Dithering & Bit Packing
const w = 16, h = 8;
const rgba = new Uint8ClampedArray(w * h * 4).fill(255);
rgba[0] = 0; rgba[1] = 0; rgba[2] = 0; rgba[3] = 255;
const bits = binarizeImageData({ data: rgba, width: w, height: h }, { mode: 'threshold', threshold: 128 });
assert.equal(bits[0], 1);
assert.equal(bits[1], 0);
const zplPack = packBitsToBytes(bits, w, h, false);
assert.equal(zplPack.bytes[0], 0x80);
const tsplPack = packBitsToBytes(bits, w, h, true);
assert.equal(tsplPack.bytes[0], 0x7f);
console.log('✓ Dithering binarization & MSB bit-packing polarity passed');

// 5. All 8 Native Printer Command Generators (v2 Protocol Correctness & Lossless Proofs)
const mockRow = { bits, width: w, height: h, copies: 1, webWidthMm: 103 };
for (const lang of ['zpl', 'tspl', 'epl', 'ezpl', 'escpos', 'sbpl', 'dpl', 'cpcl']) {
  const pkg = compilePrinterStream(lang, [mockRow], { dpi: 203, webWidthMm: 103, labelHeightMm: 25, gapMm: 2.5, darkness: 18, speed: 3 });
  assert.ok(pkg.bytes.length > 20, `${lang} output unexpectedly short`);
  assert.ok(!new TextDecoder('latin1').decode(pkg.bytes).includes('...'), `${lang} wire bytes must NEVER contain truncated '...' placeholders`);
  if (lang !== 'escpos') {
    assert.ok(!pkg.text.includes('...'), `${lang} output must NEVER contain truncated '...' placeholders`);
  }
}

// 5a. ZPL II: ~SD absolute darkness before ^XA + single-line ^GFA + lossless ACS round-trip!
const testW = 400, testH = 12; // 50 bytes/row (tests runs > 20, all-0, all-F, ':', trailing ',')
const testBits = new Uint8Array(testW * testH);
for (let x = 0; x < testW; x++) testBits[1 * testW + x] = 1; // row 1: all black (!)
for (let x = 0; x < 160; x++) testBits[2 * testW + x] = 1; // row 2: black then trailing zeros (,)
testBits.set(testBits.subarray(2 * testW, 3 * testW), 3 * testW); // row 3: identical to row 2 (:)
testBits[4 * testW] = 1; testBits[4 * testW + 5] = 1; testBits[4 * testW + 399] = 1; // row 4: sparse edges
for (let x = 10; x < 390; x++) testBits[5 * testW + x] = 1; // row 5: long inner black run
const zplRow = { bits: testBits, width: testW, height: testH, copies: 2, webWidthMm: 50 };
const zplPacked = packBitsToBytes(testBits, testW, testH, false);
const zpl = compilePrinterStream('zpl', [zplRow], { dpi: 203, darkness: 5, speed: 3, mediaType: 'transfer', sensorType: 'gap' });
assert.ok(zpl.text.startsWith('~SD05\r\n^XA'), 'ZPL must emit absolute ~SD before ^XA (never negative ^MD!)');
assert.ok(!zpl.text.includes('^MD-'), 'ZPL must never emit negative ^MD');
const gfaMatch = /\^GFA,(\d+),(\d+),(\d+),([^\^]+)\^FS/.exec(zpl.text);
assert.ok(gfaMatch, 'ZPL ^GFA payload missing or split by stray delimiters');
assert.ok(!gfaMatch[4].includes('\n') && !gfaMatch[4].includes('\r'), 'ZPL ^GFA must be single-line without embedded CRLF');
assert.ok(gfaMatch[4].includes(':'), 'ZPL ACS should compress identical rows using ":"');
const decodedAcs = decodeZplAcs(gfaMatch[4], Number(gfaMatch[3]), testH);
assert.deepEqual(decodedAcs, zplPacked.bytes, 'ZPL ACS round-trip decode must match raw packed bitmap bit-for-bit!');
const zplRaw = compilePrinterStream('zpl', [zplRow], { dpi: 203, darkness: 16, zplEncoding: 'raw' });
assert.ok(zplRaw.text.includes(Array.from(zplPacked.bytes).map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join('')), 'ZPL raw hex mode mismatch');

// 5b. TSPL2: Header ONCE per job + mapped 1..15 DENSITY + dynamic postPrint command
assert.equal(mapDarknessForMode(16, 'tspl').value, 8, 'Darkness 16/30 must map to TSPL DENSITY 8/15 (not max burn 15!)');
const tsplMulti = compilePrinterStream('tspl', [mockRow, mockRow], { webWidthMm: 103, labelHeightMm: 25, gapMm: 2.5, darkness: 16, speed: 3, postPrint: 'cut' });
assert.equal((tsplMulti.text.match(/SIZE /g) || []).length, 1, 'TSPL header SIZE must emit ONCE per job, never repeated per row');
assert.ok(tsplMulti.text.includes('SIZE 103 mm,25 mm') && tsplMulti.text.includes('DENSITY 8') && tsplMulti.text.includes('SET CUTTER ON'));
assert.equal((tsplMulti.text.match(/BITMAP 0,0,2,8,0,/g) || []).length, 2, 'TSPL must emit one BITMAP per row');

// 5c. Godex EZPL & Honeywell DPL: Genuine 1-bit BMP header ('BM' = 0x42 0x4D) & no truncation
const bmp = createMonochromeBmp(bits, w, h);
assert.equal(bmp[0], 0x42); assert.equal(bmp[1], 0x4d);
const ezpl = compilePrinterStream('ezpl', [mockRow], { webWidthMm: 103, labelHeightMm: 25, gapMm: 2.5, darkness: 16 });
assert.ok(ezpl.text.includes('~MDELG,TMINTLBL') && ezpl.text.includes(`~Eb,TMINTLBL,${bmp.length}`) && ezpl.text.includes('Y0,0,TMINTLBL'));
const dpl = compilePrinterStream('dpl', [mockRow], { darkness: 16 });
assert.ok(dpl.text.includes('<STX>IGBTMINTLBL<CR>') && dpl.text.includes('1Y1100000000000TMINTLBL'));

// 5d. Sato SBPL: Full untruncated <ESC>GH hex
const sbpl = compilePrinterStream('sbpl', [mockRow], { darkness: 16, speed: 3 });
assert.ok(sbpl.text.includes('<ESC>GH002008') && sbpl.text.includes('8000'), 'SBPL must emit full hex without truncation');

// 5e. ESC/POS: Single ESC @ init + 256-dot band chunking
const tallH = 300;
const tallBits = new Uint8Array(16 * tallH);
const escpos = compilePrinterStream('escpos', [{ bits: tallBits, width: 16, height: tallH, copies: 2 }], { postPrint: 'cut' });
let escInitCount = 0, gsV0Count = 0;
for (let i = 0; i < escpos.bytes.length - 3; i++) {
  if (escpos.bytes[i] === 0x1b && escpos.bytes[i + 1] === 0x40) escInitCount++;
  if (escpos.bytes[i] === 0x1d && escpos.bytes[i + 1] === 0x76 && escpos.bytes[i + 2] === 0x30) gsV0Count++;
}
assert.equal(escInitCount, 1, 'ESC/POS must emit ESC @ once at job start');
assert.equal(gsV0Count, 4, '300-dot tall label x 2 copies must chunk into 4 GS v 0 bands (<=256 dots each)');

// 5f. Safe Reset/Unhang commands
assert.ok(new TextDecoder().decode(buildResetCommand('zpl')).includes('~JA'));
assert.ok(new TextDecoder().decode(buildResetCommand('tspl')).includes('CLS'));
console.log('✓ All 8 native printer engines v2 (ZPL ACS bit-exact, ~SD, TSPL2 header-once/density, BMP EZPL/DPL, full SBPL, band-chunked ESC/POS) passed');

// 6. Quality Doctor Diagnosis & Auto-Optimize
const pbmc = createDefaultPBMC();
const zebra = BUILTIN_PRINTER_PROFILES[0];
const badReport = analyzePrintQuality({ template: pbmc, printer: zebra, printSettings: { printMode: 'pdf', dpi: 300, ditherMode: 'floyd' } });
assert.ok(badReport.score < 70, `Expected low score for fuzzy PDF mismatch, got ${badReport.score}`);
const patch = buildAutoOptimizePatch({ template: pbmc, printer: zebra, printSettings: { printMode: 'pdf', dpi: 300, ditherMode: 'floyd' } });
const goodReport = analyzePrintQuality({
  template: { ...pbmc, ...patch.templatePatch },
  printer: zebra,
  printSettings: patch.printSettingsPatch
});
assert.ok(goodReport.score > badReport.score && goodReport.score >= 85, `Expected improved score, got ${goodReport.score}`);
console.log(`✓ Quality Doctor passed (Fuzzy PDF: ${badReport.score}/100 -> Optimized ZPL II: ${goodReport.score}/100)`);

// 7. Tagmint .tmint Unique File Format (Export, Asset Dedupe, SHA-256, Tamper Check, Import, Legacy Compat)
const docWithDupAssets = {
  ...pbmc,
  elements: [
    ...pbmc.elements,
    { id: 'img-1', type: 'image', x: 1, y: 1, w: 5, h: 5, src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==' },
    { id: 'img-2', type: 'image', x: 8, y: 1, w: 5, h: 5, src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==' }
  ]
};
const tmintPkg = await exportTmintPackage({
  templates: [docWithDupAssets],
  printSettings: { dpi: 203, printMode: 'zpl', darkness: 18 },
  printerProfile: zebra,
  dataset: SAMPLE_BATCH_DATA,
  includePrinter: true,
  includeDataset: true,
  includePrintSettings: true
});
assert.equal(tmintPkg.envelope.magic, TMINT_MAGIC);
assert.ok(tmintPkg.filename.endsWith('.tmint'));
assert.equal(tmintPkg.meta.assetCount, 1, 'Duplicate embedded images must be deduplicated!');
assert.equal(tmintPkg.meta.rowCount, 5);

const reimported = await importTmintPackage(tmintPkg.text);
assert.equal(reimported.ok, true);
assert.equal(reimported.formatKind, 'tmint');
assert.equal(reimported.integrityValid, true);
assert.equal(reimported.dataset.rows.length, 5);
assert.equal(reimported.printerProfile.brand, 'Zebra');
assert.equal(reimported.templates[0].elements.find((e) => e.id === 'img-1').src, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==');

// Tamper detection
const tamperedObj = JSON.parse(tmintPkg.text);
tamperedObj.payload.templates[0].name = 'TAMPERED';
const tamperedRes = await importTmintPackage(JSON.stringify(tamperedObj));
assert.equal(tamperedRes.ok, true);
assert.equal(tamperedRes.integrityValid, false);
assert.ok(tamperedRes.warning);

// Legacy .lfproj compatibility
const legacyRes = await importTmintPackage(JSON.stringify({ doc: pbmc }));
assert.equal(legacyRes.ok, true);
assert.equal(legacyRes.formatKind, 'legacy');
console.log('✓ Tagmint .tmint container (TMINT1, SHA-256, asset dedupe, tamper detection, legacy compat) passed');

// 8. Clean Blank Tag (Zero Dummy Defaults on First Run)
const blank = createBlankDoc({ width: 60, height: 40, columns: 2, colSpacing: 3, dpi: 300 });
assert.equal(blank.elements.length, 0, 'Fresh blank doc must have zero pre-populated elements');
assert.equal(blank.width, 60);
assert.equal(blank.height, 40);
assert.equal(blank.columns, 2);
assert.equal(blank.dpi, 300);
console.log('✓ Clean blank barcode tag factory (zero dummy defaults) passed');
