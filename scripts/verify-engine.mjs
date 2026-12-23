import assert from 'node:assert/strict';
import { mmToDotsInt, snapBarcodeModuleMm } from '../src/engine/units.js';
import { generateBarcodeSVG } from '../src/engine/barcodeEngine.js';
import { packBitsToBytes, binarizeImageData } from '../src/engine/dither.js';
import { compilePrinterStream } from '../src/engine/commandGenerators.js';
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

// 5. All 8 Native Printer Command Generators
const mockRow = { bits, width: w, height: h, copies: 1, webWidthMm: 103 };
for (const lang of ['zpl', 'tspl', 'epl', 'ezpl', 'escpos', 'sbpl', 'dpl', 'cpcl']) {
  const pkg = compilePrinterStream(lang, [mockRow], { dpi: 203, webWidthMm: 103, labelHeightMm: 25, gapMm: 2.5, darkness: 18, speed: 4 });
  assert.ok(pkg.bytes.length > 20, `${lang} output unexpectedly short`);
}
const zpl = compilePrinterStream('zpl', [mockRow], { dpi: 203, darkness: 18, speed: 4, mediaType: 'transfer', sensorType: 'gap' });
assert.ok(zpl.text.startsWith('^XA') && zpl.text.includes('^GFA') && zpl.text.trim().endsWith('^XZ'));
const tspl = compilePrinterStream('tspl', [mockRow], { webWidthMm: 103, labelHeightMm: 25, gapMm: 2.5 });
assert.ok(tspl.text.includes('SIZE 103.0 mm,25.0 mm') && tspl.text.includes('BITMAP 0,0,2,8,0,'));
console.log('✓ All 8 native printer engines (ZPL II, TSPL2, EPL2, EZPL, ESC/POS, SBPL, DPL, CPCL) passed');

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
