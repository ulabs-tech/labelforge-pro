/**
 * Universal Label Printer Database & Print Language Registry.
 * Supports thermal label printers, receipt printers, mobile Bluetooth printers,
 * and standard desktop inkjet/laser sheet printers on macOS and Windows.
 */

export const PRINT_MODES = [
  {
    id: 'zpl',
    name: 'Native ZPL II (Crisp 1-bit)',
    shortName: 'ZPL II',
    ext: 'zpl',
    category: 'thermal',
    desc: 'Best quality for Zebra (ZTC, ZD, ZT, GK, GC). Direct dot-mapped graphics + printer settings.',
    brands: ['Zebra']
  },
  {
    id: 'tspl',
    name: 'Native TSPL / TSPL2',
    shortName: 'TSPL2',
    ext: 'tspl',
    category: 'thermal',
    desc: 'Best quality for TSC, Xprinter, Munbyn, Rollo, Gprinter, HPRT, TVS LP 46, Rugtek.',
    brands: ['TSC', 'Xprinter', 'Munbyn', 'Rollo', 'TVS', 'Gprinter', 'HPRT']
  },
  {
    id: 'epl',
    name: 'Native EPL2 (Eltron)',
    shortName: 'EPL2',
    ext: 'epl',
    category: 'thermal',
    desc: 'Legacy Zebra LP2844 / TLP2844 / Eltron direct bitmap printing.',
    brands: ['Zebra']
  },
  {
    id: 'ezpl',
    name: 'Native EZPL (Godex)',
    shortName: 'EZPL',
    ext: 'ezpl',
    category: 'thermal',
    desc: 'Native command stream for Godex G500 / EZ120 / RT700 series.',
    brands: ['Godex']
  },
  {
    id: 'escpos',
    name: 'ESC/POS Raster Thermal',
    shortName: 'ESC/POS',
    ext: 'bin',
    category: 'thermal',
    desc: 'Universal receipt & compact label printers (Epson TM, Star, Bixolon, Rongta, Xprinter).',
    brands: ['Epson', 'Star', 'Bixolon', 'Rongta']
  },
  {
    id: 'sbpl',
    name: 'Native SBPL (Sato)',
    shortName: 'SBPL',
    ext: 'sbpl',
    category: 'thermal',
    desc: 'Industrial Sato CL4NX / CG408 / WS4 command language.',
    brands: ['Sato']
  },
  {
    id: 'dpl',
    name: 'Native DPL (Datamax / Honeywell)',
    shortName: 'DPL',
    ext: 'dpl',
    category: 'thermal',
    desc: 'Honeywell / Datamax-O’Neil E-Class, I-Class, M-Class industrial printers.',
    brands: ['Honeywell', 'Datamax']
  },
  {
    id: 'cpcl',
    name: 'Native CPCL (Mobile BT)',
    shortName: 'CPCL',
    ext: 'cpcl',
    category: 'thermal',
    desc: 'Mobile Bluetooth & portable label printers (Zebra ZQ, HPRT, Niimbot/generic CPCL).',
    brands: ['Zebra', 'HPRT', 'Mobile']
  },
  {
    id: 'pdf',
    name: 'Crisp Vector PDF (Exact mm)',
    shortName: 'PDF (Exact)',
    ext: 'pdf',
    category: 'driver',
    desc: 'Exact-size unscaled PDF (300/600 DPI 1-bit crisp). Great for Brother, Dymo, A4 sheets & archiving.',
    brands: ['Brother', 'Dymo', 'HP', 'Canon', 'Epson', 'Any']
  },
  {
    id: 'system',
    name: 'System Print Driver (OS)',
    shortName: 'System',
    ext: 'pdf',
    category: 'driver',
    desc: 'Uses macOS CUPS or Windows Print Dialog at exact physical mm size with 1-bit crisp raster.',
    brands: ['Any']
  },
  {
    id: 'png',
    name: 'Direct 1-Bit Raster PNG',
    shortName: '1-Bit PNG',
    ext: 'png',
    category: 'export',
    desc: 'Lossless exact-DPI monochrome PNG image with zero anti-aliasing.',
    brands: ['Any']
  }
];

export const BUILTIN_PRINTER_PROFILES = [
  {
    id: 'zebra-ztc-zd230',
    name: 'Zebra Technologies ZTC ZD230-203dpi ZPL',
    brand: 'Zebra',
    model: 'ZD230 / ZTC',
    language: 'zpl',
    dpi: 203,
    maxWidthMm: 104,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 18,
    speed: 4,
    connection: 'USB / System',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'zebra-zd421-300',
    name: 'Zebra ZD421t (300 dpi) ZPL II',
    brand: 'Zebra',
    model: 'ZD421t',
    language: 'zpl',
    dpi: 300,
    maxWidthMm: 108,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 20,
    speed: 4,
    connection: 'USB / LAN :9100',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'zebra-zt411-600',
    name: 'Zebra ZT411 Industrial (600 dpi) ZPL II',
    brand: 'Zebra',
    model: 'ZT411',
    language: 'zpl',
    dpi: 600,
    maxWidthMm: 104,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 22,
    speed: 3,
    connection: 'Ethernet :9100',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'zebra-gk420d',
    name: 'Zebra GK420d / LP2844 (203 dpi)',
    brand: 'Zebra',
    model: 'GK420d',
    language: 'epl',
    dpi: 203,
    maxWidthMm: 104,
    mediaType: 'direct',
    sensorType: 'gap',
    darkness: 10,
    speed: 4,
    connection: 'USB',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'tsc-te244',
    name: 'TSC TE244 / TTP-244 Pro (203 dpi) TSPL2',
    brand: 'TSC',
    model: 'TE244',
    language: 'tspl',
    dpi: 203,
    maxWidthMm: 108,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 10,
    speed: 4,
    connection: 'USB',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'tsc-te310',
    name: 'TSC TE310 / TC310 (300 dpi) TSPL2',
    brand: 'TSC',
    model: 'TE310',
    language: 'tspl',
    dpi: 300,
    maxWidthMm: 105.7,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 11,
    speed: 4,
    connection: 'USB / LAN',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'tvs-lp46-neo',
    name: 'TVS Electronics LP 46 Neo (203 dpi) TSPL',
    brand: 'TVS',
    model: 'LP 46 Neo',
    language: 'tspl',
    dpi: 203,
    maxWidthMm: 108,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 10,
    speed: 4,
    connection: 'USB',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'xprinter-xp420b',
    name: 'Xprinter XP-420B / XP-365B (203 dpi)',
    brand: 'Xprinter',
    model: 'XP-420B',
    language: 'tspl',
    dpi: 203,
    maxWidthMm: 108,
    mediaType: 'direct',
    sensorType: 'gap',
    darkness: 9,
    speed: 5,
    connection: 'USB / BT',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'godex-g500',
    name: 'Godex G500 / RT700i (203 dpi) EZPL',
    brand: 'Godex',
    model: 'G500',
    language: 'ezpl',
    dpi: 203,
    maxWidthMm: 108,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 12,
    speed: 4,
    connection: 'USB / LAN',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'honeywell-pc42t',
    name: 'Honeywell PC42t / Datamax E-4205a (203 dpi)',
    brand: 'Honeywell',
    model: 'PC42t',
    language: 'dpl',
    dpi: 203,
    maxWidthMm: 104,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 16,
    speed: 4,
    connection: 'USB / LAN',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'sato-cl4nx',
    name: 'Sato CL4NX Plus (305 dpi) SBPL',
    brand: 'Sato',
    model: 'CL4NX Plus',
    language: 'sbpl',
    dpi: 305,
    maxWidthMm: 104,
    mediaType: 'transfer',
    sensorType: 'gap',
    darkness: 5,
    speed: 4,
    connection: 'LAN :9100',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'rollo-x1040',
    name: 'Rollo / Munbyn ITPP941 (203 dpi) TSPL',
    brand: 'Rollo',
    model: 'X1040',
    language: 'tspl',
    dpi: 203,
    maxWidthMm: 104,
    mediaType: 'direct',
    sensorType: 'gap',
    darkness: 8,
    speed: 5,
    connection: 'USB / Wi-Fi',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'brother-ql820nwb',
    name: 'Brother QL-820NWB / TD-4550DNWB (300 dpi)',
    brand: 'Brother',
    model: 'QL-820NWB',
    language: 'pdf',
    dpi: 300,
    maxWidthMm: 62,
    mediaType: 'direct',
    sensorType: 'gap',
    darkness: 15,
    speed: 4,
    connection: 'USB / AirPrint',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'dymo-lw550',
    name: 'DYMO LabelWriter 550 Turbo / 4XL (300 dpi)',
    brand: 'Dymo',
    model: 'LW 550 Turbo',
    language: 'pdf',
    dpi: 300,
    maxWidthMm: 104,
    mediaType: 'direct',
    sensorType: 'gap',
    darkness: 15,
    speed: 4,
    connection: 'USB',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'epson-tm-t82',
    name: 'Epson TM-T82X / Bixolon / Star ESC/POS (203 dpi)',
    brand: 'Epson',
    model: 'TM-T82X',
    language: 'escpos',
    dpi: 203,
    maxWidthMm: 72,
    mediaType: 'direct',
    sensorType: 'continuous',
    darkness: 14,
    speed: 6,
    connection: 'USB / LAN',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'zebra-zq521-cpcl',
    name: 'Zebra ZQ521 / HPRT Mobile BT (203 dpi) CPCL',
    brand: 'Zebra',
    model: 'ZQ521',
    language: 'cpcl',
    dpi: 203,
    maxWidthMm: 104,
    mediaType: 'direct',
    sensorType: 'gap',
    darkness: 15,
    speed: 3,
    connection: 'Bluetooth',
    status: 'ready',
    isSimulated: true
  },
  {
    id: 'generic-a4-laser',
    name: 'A4 / Letter Laser & Inkjet Sheet Printer (600 dpi)',
    brand: 'Universal',
    model: 'A4 / Letter',
    language: 'pdf',
    dpi: 600,
    maxWidthMm: 210,
    mediaType: 'sheet',
    sensorType: 'continuous',
    darkness: 15,
    speed: 10,
    connection: 'System Driver',
    status: 'ready',
    isSimulated: true
  }
];

export const ALL_SUPPORTED_BRANDS = [
  'Zebra', 'TSC', 'TVS Electronics', 'Xprinter', 'Godex', 'Honeywell',
  'Datamax-O’Neil', 'Intermec', 'Sato', 'Brother', 'DYMO', 'Rollo',
  'Munbyn', 'Citizen', 'Bixolon', 'Epson', 'Star Micronics', 'HPRT',
  'Gprinter', 'Argox', 'Rugtek', 'Phomemo', 'Niimbot', 'Rongta',
  'HP / Canon / Laser A4'
];

export const DPI_OPTIONS = [152, 203, 300, 305, 406, 600, 1200];

/**
 * Infer best printer language and DPI from an OS printer name (macOS CUPS / Windows Spooler).
 */
export function detectProfileFromName(osName = '') {
  const n = osName.toLowerCase();
  if (n.includes('zt411') && n.includes('600')) return { language: 'zpl', dpi: 600, brand: 'Zebra', maxWidthMm: 104 };
  if (n.includes('300dpi') || n.includes('300 dpi')) {
    if (n.includes('zebra') || n.includes('ztc') || n.includes('zd') || n.includes('zt')) return { language: 'zpl', dpi: 300, brand: 'Zebra', maxWidthMm: 108 };
    if (n.includes('tsc') || n.includes('te3')) return { language: 'tspl', dpi: 300, brand: 'TSC', maxWidthMm: 106 };
    if (n.includes('godex')) return { language: 'ezpl', dpi: 300, brand: 'Godex', maxWidthMm: 105 };
    if (n.includes('brother')) return { language: 'pdf', dpi: 300, brand: 'Brother', maxWidthMm: 62 };
    if (n.includes('dymo')) return { language: 'pdf', dpi: 300, brand: 'Dymo', maxWidthMm: 104 };
  }
  if (n.includes('zebra') || n.includes('ztc') || n.includes('zd2') || n.includes('zd4') || n.includes('zt2') || n.includes('zt4') || n.includes('gc420')) {
    return { language: 'zpl', dpi: 203, brand: 'Zebra', maxWidthMm: 104 };
  }
  if (n.includes('lp2844') || n.includes('tlp2844') || n.includes('eltron') || n.includes('gk420')) {
    return { language: 'epl', dpi: 203, brand: 'Zebra', maxWidthMm: 104 };
  }
  if (n.includes('zq') || n.includes('mobile') || n.includes('cpcl')) {
    return { language: 'cpcl', dpi: 203, brand: 'Zebra', maxWidthMm: 72 };
  }
  if (n.includes('tsc') || n.includes('ttp') || n.includes('te2') || n.includes('xprinter') || n.includes('xp-') || n.includes('rollo') || n.includes('munbyn') || n.includes('tvs') || n.includes('lp 46') || n.includes('lp46') || n.includes('gprinter') || n.includes('hprt') || n.includes('rugtek')) {
    return { language: 'tspl', dpi: 203, brand: 'TSPL Compatible', maxWidthMm: 108 };
  }
  if (n.includes('godex') || n.includes('ez')) {
    return { language: 'ezpl', dpi: 203, brand: 'Godex', maxWidthMm: 108 };
  }
  if (n.includes('sato') || n.includes('cl4')) {
    return { language: 'sbpl', dpi: 305, brand: 'Sato', maxWidthMm: 104 };
  }
  if (n.includes('honeywell') || n.includes('datamax') || n.includes('intermec') || n.includes('pc42')) {
    return { language: 'dpl', dpi: 203, brand: 'Honeywell', maxWidthMm: 104 };
  }
  if (n.includes('epson tm') || n.includes('star') || n.includes('rongta') || n.includes('pos') || n.includes('bixolon')) {
    return { language: 'escpos', dpi: 203, brand: 'ESC/POS', maxWidthMm: 80 };
  }
  if (n.includes('brother') || n.includes('ql-')) {
    return { language: 'pdf', dpi: 300, brand: 'Brother', maxWidthMm: 62 };
  }
  if (n.includes('dymo') || n.includes('labelwriter')) {
    return { language: 'pdf', dpi: 300, brand: 'Dymo', maxWidthMm: 104 };
  }
  return { language: 'pdf', dpi: 300, brand: 'System Printer', maxWidthMm: 210 };
}

export function getPrintModeMeta(modeId) {
  return PRINT_MODES.find((m) => m.id === modeId) || PRINT_MODES[0];
}
