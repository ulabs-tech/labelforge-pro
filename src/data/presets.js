/**
 * Built-in Label Template Gallery & Sample Batch Inventory Data.
 * Default active template faithfully recreates the user's "PBMC NEW L" 50×25 mm 2-up label
 * including the off-canvas quick-swap scratchpad tags.
 */

export const SAMPLE_BATCH_DATA = {
  fileName: 'pbmc-inventory-sample.csv',
  columns: ['ORG', 'PRODUCT', 'VARIANT', 'BARCODE', 'MRP', 'TAX_NOTE', 'QTY', 'TAG'],
  rows: [
    { ORG: 'Paschim Banga Marketing Corp', PRODUCT: 'DOKRA TABLE TOP', VARIANT: 'GANESH', BARCODE: '1042600102239', MRP: '3310.00', TAX_NOTE: '(Incl. of All Taxes)', QTY: '12', TAG: 'NF C 8A' },
    { ORG: 'Paschim Banga Marketing Corp', PRODUCT: 'TERRACOTTA HORSE', VARIANT: 'BISHNUPUR L', BARCODE: '1042600102246', MRP: '1450.00', TAX_NOTE: '(Incl. of All Taxes)', QTY: '08', TAG: 'YLW' },
    { ORG: 'Paschim Banga Marketing Corp', PRODUCT: 'TANGAIL SAREE', VARIANT: 'HANDLOOM COTTON', BARCODE: '1042600102253', MRP: '2890.00', TAX_NOTE: '(Incl. of All Taxes)', QTY: '05', TAG: 'TANGAIL' },
    { ORG: 'Paschim Banga Marketing Corp', PRODUCT: 'KANTHA STOLE', VARIANT: 'SILK WOOL', BARCODE: '1042600102260', MRP: '1980.00', TAX_NOTE: '(Incl. of All Taxes)', QTY: '15', TAG: 'WO' },
    { ORG: 'Paschim Banga Marketing Corp', PRODUCT: 'DOKRA OWL SET', VARIANT: 'ANTIQUE BRASS', BARCODE: '1042600102277', MRP: '2640.00', TAX_NOTE: '(Incl. of All Taxes)', QTY: '06', TAG: 'NF C 8A' }
  ]
};

export const SIZE_PRESETS = [
  { name: '50 × 25 (2-Up)', width: 50, height: 25, columns: 2, colSpacing: 3, sheetMode: 'roll', cornerRadius: 2 },
  { name: '38 × 25 (2-Up)', width: 38, height: 25, columns: 2, colSpacing: 2.5, sheetMode: 'roll', cornerRadius: 1.5 },
  { name: '40 × 30', width: 40, height: 30, columns: 1, colSpacing: 0, sheetMode: 'roll', cornerRadius: 1.5 },
  { name: '50 × 30', width: 50, height: 30, columns: 1, colSpacing: 0, sheetMode: 'roll', cornerRadius: 2 },
  { name: '50 × 50', width: 50, height: 50, columns: 1, colSpacing: 0, sheetMode: 'roll', cornerRadius: 2 },
  { name: '55 × 12 Jewellery', width: 55, height: 12, columns: 1, colSpacing: 0, sheetMode: 'roll', cornerRadius: 1 },
  { name: '75 × 50', width: 75, height: 50, columns: 1, colSpacing: 0, sheetMode: 'roll', cornerRadius: 2 },
  { name: '100 × 50', width: 100, height: 50, columns: 1, colSpacing: 0, sheetMode: 'roll', cornerRadius: 2 },
  { name: '100 × 150 (4×6")', width: 100, height: 150, columns: 1, colSpacing: 0, sheetMode: 'roll', cornerRadius: 2 },
  { name: 'A4 24-Up (70×37)', width: 70, height: 37, columns: 3, colSpacing: 0, rows: 8, rowSpacing: 0, sheetMode: 'a4', cornerRadius: 0 }
];

export const THERMAL_FONTS = [
  { id: 'Inter, "Helvetica Neue", Arial, sans-serif', label: 'Inter (Clean Sans)' },
  { id: 'Arial, Helvetica, sans-serif', label: 'Arial (Thermal Safe)' },
  { id: '"Helvetica Neue", Helvetica, Arial, sans-serif', label: 'Helvetica Neue' },
  { id: 'Verdana, Geneva, sans-serif', label: 'Verdana (Wide Legible)' },
  { id: '"Arial Narrow", "Roboto Condensed", Arial, sans-serif', label: 'Condensed Narrow' },
  { id: '"JetBrains Mono", "Consolas", monospace', label: 'JetBrains Mono' },
  { id: 'Georgia, "Times New Roman", serif', label: 'Georgia Serif' },
  { id: '"Trebuchet MS", Arial, sans-serif', label: 'Trebuchet MS' }
];

let uidCounter = 100;
export function makeId(prefix = 'el') {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

export function createBlankDoc(cfg = {}) {
  return {
    id: makeId('doc'),
    name: (cfg.name || 'Untitled Tag').trim() || 'Untitled Tag',
    category: 'Custom',
    width: Number(cfg.width || 50),
    height: Number(cfg.height || 25),
    columns: Number(cfg.columns || 1),
    colSpacing: Number(cfg.colSpacing ?? 2),
    rows: Number(cfg.rows || 1),
    rowSpacing: Number(cfg.rowSpacing ?? 2),
    sheetMode: cfg.sheetMode || 'roll',
    cornerRadius: Number(cfg.cornerRadius ?? 1.5),
    xOffset: Number(cfg.xOffset || 0),
    yOffset: Number(cfg.yOffset || 0),
    gapHeight: Number(cfg.gapHeight ?? 2.5),
    blackMarkHeight: Number(cfg.blackMarkHeight ?? 2),
    tearOffOffset: Number(cfg.tearOffOffset || 0),
    sensorType: cfg.sensorType || 'gap',
    dpi: Number(cfg.dpi || 203),
    mirror: Boolean(cfg.mirror),
    invert: Boolean(cfg.invert),
    safeMargin: Number(cfg.safeMargin ?? 1.5),
    unit: cfg.unit || 'mm',
    background: '#ffffff',
    elements: []
  };
}

export function createDefaultPBMC() {
  return {
    id: 'doc-pbmc-new-l',
    name: 'PBMC NEW L',
    category: 'Retail MRP',
    width: 50,
    height: 25,
    columns: 2,
    colSpacing: 3,
    rows: 1,
    rowSpacing: 2,
    sheetMode: 'roll',
    cornerRadius: 2,
    xOffset: 0,
    yOffset: 0,
    gapHeight: 2.5,
    blackMarkHeight: 2,
    tearOffOffset: 0,
    sensorType: 'gap',
    dpi: 203,
    mirror: false,
    invert: false,
    safeMargin: 1.5,
    unit: 'mm',
    background: '#ffffff',
    elements: [
      {
        id: 'pbmc-org',
        type: 'text',
        name: 'Company Name',
        x: 2.1,
        y: 1.2,
        w: 44.5,
        h: 3.8,
        text: 'Paschim Banga Marketing Corp',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 7.4,
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        wordWrap: false,
        autoFit: false,
        align: 'left',
        vAlign: 'top',
        lineHeight: 1.1,
        letterSpacing: -0.05,
        color: '#000000',
        invert: false,
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'pbmc-prod',
        type: 'text',
        name: 'Product Title',
        x: 2.1,
        y: 5.0,
        w: 38.0,
        h: 3.5,
        text: 'DOKRA TABLE TOP',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 6.9,
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        wordWrap: false,
        autoFit: false,
        align: 'left',
        vAlign: 'top',
        lineHeight: 1.1,
        letterSpacing: 0,
        color: '#000000',
        invert: false,
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'pbmc-var',
        type: 'text',
        name: 'Variant',
        x: 2.1,
        y: 8.6,
        w: 28.0,
        h: 3.3,
        text: 'GANESH',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 6.8,
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        wordWrap: false,
        autoFit: false,
        align: 'left',
        vAlign: 'top',
        lineHeight: 1.1,
        letterSpacing: 0,
        color: '#000000',
        invert: false,
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'pbmc-barcode',
        type: 'barcode',
        name: 'SKU Barcode',
        x: 2.0,
        y: 12.1,
        w: 39.2,
        h: 7.0,
        symbology: 'code128',
        data: '1042600102239',
        showText: true,
        textSize: 6.8,
        textAlign: 'center',
        moduleWidth: 0.2502,
        dotSnapped: true,
        invert: false,
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'pbmc-mrp',
        type: 'text',
        name: 'MRP Price',
        x: 2.1,
        y: 19.6,
        w: 26.0,
        h: 3.0,
        text: 'MRP : 3310.00',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 6.7,
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        wordWrap: false,
        autoFit: false,
        align: 'left',
        vAlign: 'top',
        lineHeight: 1.05,
        letterSpacing: 0,
        color: '#000000',
        invert: false,
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'pbmc-tax',
        type: 'text',
        name: 'Tax Caption',
        x: 2.2,
        y: 22.1,
        w: 23.0,
        h: 2.4,
        text: '(Incl. of All Taxes)',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 5.0,
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        wordWrap: false,
        autoFit: false,
        align: 'left',
        vAlign: 'top',
        lineHeight: 1.05,
        letterSpacing: 0,
        color: '#000000',
        invert: false,
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'pbmc-qty',
        type: 'text',
        name: 'Batch / Qty Code',
        x: 37.8,
        y: 19.6,
        w: 8.5,
        h: 3.3,
        text: '12',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 6.8,
        bold: true,
        italic: false,
        underline: false,
        strikethrough: false,
        wordWrap: false,
        autoFit: false,
        align: 'center',
        vAlign: 'top',
        lineHeight: 1.05,
        letterSpacing: 0,
        color: '#000000',
        invert: false,
        rotation: 0,
        locked: false,
        hidden: false
      },
      // Off-canvas quick-swap scratchpad tags (drag onto label anytime; never printed off-label!)
      {
        id: 'park-nfc',
        type: 'text',
        name: 'Parked: NF C 8A',
        x: 3.0,
        y: -5.2,
        w: 14.0,
        h: 3.6,
        text: 'NF C 8A',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 7.2,
        bold: true,
        align: 'left',
        vAlign: 'top',
        color: '#000000',
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'park-tangail',
        type: 'text',
        name: 'Parked: TANGAIL',
        x: 39.0,
        y: -5.2,
        w: 14.5,
        h: 3.6,
        text: 'TANGAIL',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 7.2,
        bold: true,
        align: 'left',
        vAlign: 'top',
        color: '#000000',
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'park-ylw',
        type: 'text',
        name: 'Parked: YLW',
        x: 51.6,
        y: 9.2,
        w: 8.5,
        h: 3.5,
        text: 'YLW',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 7.2,
        bold: true,
        align: 'left',
        vAlign: 'top',
        color: '#000000',
        rotation: 0,
        locked: false,
        hidden: false
      },
      {
        id: 'park-wo',
        type: 'text',
        name: 'Parked: WO',
        x: 51.6,
        y: 19.6,
        w: 8.0,
        h: 3.5,
        text: 'WO',
        fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
        fontSize: 7.2,
        bold: true,
        align: 'left',
        vAlign: 'top',
        color: '#000000',
        rotation: 0,
        locked: false,
        hidden: false
      }
    ]
  };
}

export const TEMPLATE_GALLERY = [
  {
    id: 'tpl-pbmc',
    desc: '2-up 50×25 mm retail barcode & MRP tag with parked quick-swap tags',
    factory: createDefaultPBMC
  },
  {
    id: 'tpl-retail-mrp',
    desc: 'Compact 38×25 mm 2-up garment & retail price tag',
    factory: () => ({
      id: makeId('doc'),
      name: 'Retail MRP 38x25',
      category: 'Retail MRP',
      width: 38, height: 25, columns: 2, colSpacing: 2.5, rows: 1, rowSpacing: 2,
      sheetMode: 'roll', cornerRadius: 1.5, xOffset: 0, yOffset: 0, gapHeight: 2, dpi: 203,
      sensorType: 'gap', mirror: false, invert: false, safeMargin: 1.2, unit: 'mm',
      elements: [
        { id: makeId(), type: 'text', name: 'Store', x: 1.5, y: 1.2, w: 35, h: 3.2, text: 'BENGAL CRAFTS', fontSize: 6.2, bold: true, align: 'center', vAlign: 'middle', invert: true, borderRadius: 0.6 },
        { id: makeId(), type: 'text', name: 'Item', x: 1.5, y: 5.2, w: 35, h: 3.0, text: '{{PRODUCT}}', fontSize: 6.0, bold: true, align: 'center' },
        { id: makeId(), type: 'barcode', name: 'EAN-13', x: 2.5, y: 8.8, w: 33, h: 9.2, symbology: 'ean13', data: '8901234567890', showText: true, textSize: 6.2, moduleWidth: 0.25, dotSnapped: true },
        { id: makeId(), type: 'text', name: 'MRP', x: 1.5, y: 19.0, w: 35, h: 4.5, text: 'MRP ₹ 899.00\n(Incl. of All Taxes)', fontSize: 6.4, bold: true, align: 'center', lineHeight: 1.15 }
      ]
    })
  },
  {
    id: 'tpl-shipping-4x6',
    desc: 'Standard 4×6" (100×150 mm) courier & e-commerce shipping label',
    factory: () => ({
      id: makeId('doc'),
      name: 'Shipping 4x6',
      category: 'Logistics',
      width: 100, height: 150, columns: 1, colSpacing: 0, rows: 1, rowSpacing: 3,
      sheetMode: 'roll', cornerRadius: 2, xOffset: 0, yOffset: 0, gapHeight: 3, dpi: 203,
      sensorType: 'gap', mirror: false, invert: false, safeMargin: 3, unit: 'mm',
      elements: [
        { id: makeId(), type: 'shape', shapeKind: 'rect', name: 'Outer Frame', x: 3, y: 3, w: 94, h: 144, fill: 'none', strokeColor: '#000', strokeWidth: 0.6 },
        { id: makeId(), type: 'text', name: 'Header Badge', x: 4, y: 4, w: 58, h: 14, text: 'EXPRESS\nAIR FREIGHT', fontSize: 13, bold: true, align: 'center', vAlign: 'middle', invert: true, lineHeight: 1.1 },
        { id: makeId(), type: 'text', name: 'Weight', x: 64, y: 5, w: 31, h: 12, text: 'WT: 1.45 KG\nBOX 1 / 1', fontSize: 9, bold: true, align: 'right', vAlign: 'middle', lineHeight: 1.25 },
        { id: makeId(), type: 'line', x: 3, y: 20, w: 94, h: 0.8, strokeWidth: 0.5, orientation: 'horizontal' },
        { id: makeId(), type: 'text', name: 'Ship To', x: 6, y: 23, w: 88, h: 32, text: 'SHIP TO:\nAnanya Chatterjee\n14 Park Street, 3rd Floor\nKolkata, WB 700016\nPhone: +91 98300 00000', fontSize: 10.5, bold: true, lineHeight: 1.32 },
        { id: makeId(), type: 'line', x: 3, y: 58, w: 94, h: 0.8, strokeWidth: 0.5, orientation: 'horizontal' },
        { id: makeId(), type: 'qrcode', name: 'Tracking QR', x: 66, y: 62, w: 28, h: 28, symbology: 'qrcode', data: 'AWB:LF202612239981', ecLevel: 'M' },
        { id: makeId(), type: 'text', name: 'Ship From', x: 6, y: 62, w: 56, h: 26, text: 'FROM:\nPaschim Banga Marketing Corp\nSalt Lake Sector V\nKolkata 700091', fontSize: 8.5, lineHeight: 1.32 },
        { id: makeId(), type: 'symbol', name: 'Fragile Icon', x: 6, y: 92, w: 12, h: 12, symbolId: 'fragile' },
        { id: makeId(), type: 'symbol', name: 'Keep Dry Icon', x: 20, y: 92, w: 12, h: 12, symbolId: 'keep-dry' },
        { id: makeId(), type: 'symbol', name: 'Up Icon', x: 34, y: 92, w: 12, h: 12, symbolId: 'this-side-up' },
        { id: makeId(), type: 'line', x: 3, y: 108, w: 94, h: 0.8, strokeWidth: 0.5, orientation: 'horizontal' },
        { id: makeId(), type: 'barcode', name: 'AWB Barcode', x: 8, y: 114, w: 84, h: 28, symbology: 'code128', data: 'LF202612239981', showText: true, textSize: 10, moduleWidth: 0.375, dotSnapped: true }
      ]
    })
  },
  {
    id: 'tpl-jewellery',
    desc: '55×12 mm dumbbell / loop jewellery & handicraft tag',
    factory: () => ({
      id: makeId('doc'),
      name: 'Jewellery 55x12',
      category: 'Jewellery',
      width: 55, height: 12, columns: 1, colSpacing: 0, rows: 1, rowSpacing: 2,
      sheetMode: 'roll', cornerRadius: 1.5, xOffset: 0, yOffset: 0, gapHeight: 2, dpi: 300,
      sensorType: 'gap', mirror: false, invert: false, safeMargin: 0.8, unit: 'mm',
      elements: [
        { id: makeId(), type: 'text', name: 'Code & Weight', x: 1.5, y: 1.3, w: 22, h: 9.2, text: '22K GOLD\nGW: 4.820g\nNW: 4.610g', fontSize: 5.5, bold: true, lineHeight: 1.25 },
        { id: makeId(), type: 'barcode', name: 'Tag Barcode', x: 30, y: 1.3, w: 23, h: 6.8, symbology: 'code128', data: 'JW90421', showText: true, textSize: 4.8, moduleWidth: 0.17, dotSnapped: true },
        { id: makeId(), type: 'text', name: 'Price', x: 30, y: 8.4, w: 23, h: 2.8, text: '₹ 38,900', fontSize: 5.2, bold: true, align: 'center' }
      ]
    })
  },
  {
    id: 'tpl-food-bakery',
    desc: '75×50 mm food packaging, veg mark, expiry date & table',
    factory: () => ({
      id: makeId('doc'),
      name: 'Food & Expiry 75x50',
      category: 'Food & Beverage',
      width: 75, height: 50, columns: 1, colSpacing: 0, rows: 1, rowSpacing: 2,
      sheetMode: 'roll', cornerRadius: 2, xOffset: 0, yOffset: 0, gapHeight: 2.5, dpi: 203,
      sensorType: 'gap', mirror: false, invert: false, safeMargin: 2, unit: 'mm',
      elements: [
        { id: makeId(), type: 'shape', shapeKind: 'rounded', x: 1.5, y: 1.5, w: 72, h: 47, fill: 'none', strokeColor: '#000', strokeWidth: 0.4, borderRadius: 1.5 },
        { id: makeId(), type: 'text', name: 'Product', x: 4, y: 3.5, w: 56, h: 7, text: 'DARJEELING FIRST FLUSH', fontSize: 10, bold: true, align: 'left' },
        { id: makeId(), type: 'symbol', name: 'Veg Mark', x: 63, y: 3.2, w: 7, h: 7, symbolId: 'veg-mark' },
        { id: makeId(), type: 'text', name: 'Sub', x: 4, y: 10.2, w: 66, h: 3.5, text: 'Whole Leaf Artisan Tea • Net Wt. 100g', fontSize: 6.5, align: 'left' },
        { id: makeId(), type: 'table', name: 'Info Grid', x: 4, y: 15, w: 67, h: 17, headerInvert: true, fontSize: 6.2, strokeWidth: 0.25, cells: [['BATCH', 'PACKED', 'BEST BEFORE'], ['DJ-2604', '{{DATE:DD/MM/YYYY}}', '12 MONTHS']] },
        { id: makeId(), type: 'date', name: 'Lot Date', x: 4, y: 34.5, w: 30, h: 4, subMode: 'date', dateFormat: 'DD/MM/YYYY', prefix: 'PKD: ', fontSize: 6.2, bold: true },
        { id: makeId(), type: 'text', name: 'Price', x: 4, y: 39.5, w: 32, h: 6.5, text: 'MRP: ₹ 650.00\n(Incl. of All Taxes)', fontSize: 7.4, bold: true, lineHeight: 1.15 },
        { id: makeId(), type: 'barcode', name: 'EAN Barcode', x: 38, y: 34.2, w: 33, h: 12, symbology: 'ean13', data: '8904001234561', showText: true, textSize: 6, moduleWidth: 0.25, dotSnapped: true }
      ]
    })
  },
  {
    id: 'tpl-pharmacy',
    desc: '50×30 mm pharmacy & clinic Rx label with serial counter',
    factory: () => ({
      id: makeId('doc'),
      name: 'Pharmacy Rx 50x30',
      category: 'Healthcare',
      width: 50, height: 30, columns: 1, colSpacing: 0, rows: 1, rowSpacing: 2,
      sheetMode: 'roll', cornerRadius: 1.5, xOffset: 0, yOffset: 0, gapHeight: 2, dpi: 300,
      sensorType: 'gap', mirror: false, invert: false, safeMargin: 1.5, unit: 'mm',
      elements: [
        { id: makeId(), type: 'text', name: 'Clinic', x: 2, y: 1.8, w: 46, h: 4, text: 'CITY CARE PHARMACY • Rx', fontSize: 7.2, bold: true, align: 'center', invert: true, borderRadius: 0.8 },
        { id: makeId(), type: 'text', name: 'Medicine', x: 2, y: 7, w: 46, h: 4, text: 'AMOXICILLIN 500 MG CAPS', fontSize: 7.2, bold: true },
        { id: makeId(), type: 'text', name: 'Dosage', x: 2, y: 11.4, w: 46, h: 6.5, text: 'Take 1 capsule twice daily\nafter meals for 5 days.', fontSize: 6.2, lineHeight: 1.25 },
        { id: makeId(), type: 'date', name: 'Rx Number', x: 2, y: 19.2, w: 28, h: 4, subMode: 'serial', prefix: 'RX-', serialStart: 1041, serialStep: 1, serialPad: 5, fontSize: 6.5, bold: true },
        { id: makeId(), type: 'date', name: 'Dispensed', x: 2, y: 23.5, w: 28, h: 4, subMode: 'date', prefix: 'DISP: ', dateFormat: 'DD/MM/YYYY', fontSize: 5.8 },
        { id: makeId(), type: 'qrcode', name: 'Rx QR', x: 36, y: 17.5, w: 11.2, h: 11.2, symbology: 'qrcode', data: 'RX-01041|AMOX500', ecLevel: 'M' }
      ]
    })
  },
  {
    id: 'tpl-asset-qr',
    desc: '40×20 mm IT hardware asset tracking QR tag',
    factory: () => ({
      id: makeId('doc'),
      name: 'Asset QR 40x20',
      category: 'Industrial',
      width: 40, height: 20, columns: 2, colSpacing: 2.5, rows: 1, rowSpacing: 2,
      sheetMode: 'roll', cornerRadius: 1.2, xOffset: 0, yOffset: 0, gapHeight: 2, dpi: 300,
      sensorType: 'gap', mirror: false, invert: false, safeMargin: 1.2, unit: 'mm',
      elements: [
        { id: makeId(), type: 'shape', shapeKind: 'rect', x: 0.8, y: 0.8, w: 38.4, h: 18.4, fill: 'none', strokeColor: '#000', strokeWidth: 0.35 },
        { id: makeId(), type: 'qrcode', name: 'Asset QR', x: 2.4, y: 2.5, w: 15, h: 15, symbology: 'qrcode', data: 'ASSET-IND-2026-0042', ecLevel: 'Q' },
        { id: makeId(), type: 'text', name: 'Header', x: 19, y: 2.5, w: 19, h: 3.5, text: 'PROPERTY OF', fontSize: 5.2, bold: true },
        { id: makeId(), type: 'text', name: 'Company', x: 19, y: 6.2, w: 19, h: 4, text: 'TAGMINT IT', fontSize: 6.4, bold: true },
        { id: makeId(), type: 'date', name: 'Asset Serial', x: 19, y: 11.2, w: 19, h: 4, subMode: 'serial', prefix: 'AST-', serialStart: 1001, serialStep: 1, serialPad: 4, fontSize: 6.8, bold: true },
        { id: makeId(), type: 'text', name: 'Note', x: 19, y: 15.2, w: 19, h: 2.8, text: 'DO NOT REMOVE', fontSize: 4.5, bold: true }
      ]
    })
  },
  {
    id: 'tpl-warehouse',
    desc: '100×100 mm warehouse carton & pallet barcode label',
    factory: () => ({
      id: makeId('doc'),
      name: 'Warehouse 100x100',
      category: 'Logistics',
      width: 100, height: 100, columns: 1, colSpacing: 0, rows: 1, rowSpacing: 3,
      sheetMode: 'roll', cornerRadius: 2, xOffset: 0, yOffset: 0, gapHeight: 3, dpi: 203,
      sensorType: 'gap', mirror: false, invert: false, safeMargin: 3, unit: 'mm',
      elements: [
        { id: makeId(), type: 'shape', shapeKind: 'rect', x: 3, y: 3, w: 94, h: 94, fill: 'none', strokeColor: '#000', strokeWidth: 0.7 },
        { id: makeId(), type: 'text', name: 'Zone', x: 4, y: 4, w: 92, h: 16, text: 'AISLE B-14 • BIN 03', fontSize: 16, bold: true, align: 'center', vAlign: 'middle', invert: true },
        { id: makeId(), type: 'table', name: 'Carton Info', x: 6, y: 24, w: 88, h: 24, fontSize: 8.5, strokeWidth: 0.35, headerInvert: false, cells: [['SKU', 'LF-DOK-042'], ['QTY', '24 PCS'], ['NET WT', '18.6 KG']] },
        { id: makeId(), type: 'barcode', name: 'ITF-14', x: 8, y: 55, w: 84, h: 26, symbology: 'itf14', data: '10012345678902', showText: true, textSize: 9, moduleWidth: 0.5, dotSnapped: true },
        { id: makeId(), type: 'symbol', name: 'Recycle', x: 8, y: 84, w: 10, h: 10, symbolId: 'recycle' },
        { id: makeId(), type: 'symbol', name: 'Origin', x: 82, y: 84, w: 10, h: 10, symbolId: 'made-in-india' },
        { id: makeId(), type: 'text', name: 'Footer', x: 22, y: 86, w: 56, h: 6, text: 'QC PASSED • HANDLE WITH CARE', fontSize: 7.5, bold: true, align: 'center', vAlign: 'middle' }
      ]
    })
  },
  {
    id: 'tpl-a4-sheet',
    desc: 'A4 laser/inkjet 24-up sticker sheet (70×37 mm)',
    factory: () => ({
      id: makeId('doc'),
      name: 'A4 Sticker 24-Up',
      category: 'Sheet / A4',
      width: 70, height: 37, columns: 3, colSpacing: 0, rows: 8, rowSpacing: 0,
      sheetMode: 'a4', cornerRadius: 0, xOffset: 0, yOffset: 0, gapHeight: 0, dpi: 600,
      sensorType: 'continuous', mirror: false, invert: false, safeMargin: 2, unit: 'mm',
      elements: [
        { id: makeId(), type: 'text', name: 'Title', x: 4, y: 3, w: 62, h: 6, text: '{{PRODUCT}}', fontSize: 10, bold: true, align: 'center' },
        { id: makeId(), type: 'text', name: 'Sub', x: 4, y: 9.5, w: 62, h: 4.5, text: '{{VARIANT}}', fontSize: 8, align: 'center' },
        { id: makeId(), type: 'barcode', name: 'Barcode', x: 6, y: 15, w: 58, h: 13.5, symbology: 'code128', data: '1042600102239', showText: true, textSize: 7.5, moduleWidth: 0.25, dotSnapped: true },
        { id: makeId(), type: 'text', name: 'MRP', x: 4, y: 29.5, w: 62, h: 5, text: 'MRP ₹ {{MRP}}  (Incl. of All Taxes)', fontSize: 7.5, bold: true, align: 'center' }
      ]
    })
  }
];
