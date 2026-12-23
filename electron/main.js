import { app, BrowserWindow, ipcMain, dialog, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

let mainWindow = null;
let pendingOpenPath = null;

function extractTmintArg(argv) {
  return (argv || []).find((a) => typeof a === 'string' && /\.(tmint|lfproj)$/i.test(a)) || null;
}

function getMemoryPaths() {
  const dir = app.getPath('userData');
  return {
    dir,
    main: path.join(dir, 'tagmint-memory.json'),
    tmp: path.join(dir, 'tagmint-memory.json.tmp'),
    bak: path.join(dir, 'tagmint-memory.json.bak')
  };
}

async function deliverOpenFile(filePath) {
  if (!filePath) return;
  try {
    const content = await fs.readFile(filePath, 'utf8');
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('tmint:opened', { filePath, content });
    } else {
      pendingOpenPath = filePath;
    }
  } catch {
    // Ignore unreadable paths
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    title: 'Tagmint — Barcode Label Print',
    backgroundColor: '#f3f6f5',
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (pendingOpenPath) {
      const target = pendingOpenPath;
      pendingOpenPath = null;
      deliverOpenFile(target);
    }
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  buildNativeMenu();
}

function buildNativeMenu() {
  const sendCmd = (cmd) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('menu:command', cmd);
    }
  };

  const template = [
    ...(process.platform === 'darwin' ? [{
      label: 'Tagmint',
      submenu: [
        { label: 'About Tagmint', click: () => sendCmd('about') },
        { type: 'separator' },
        { label: 'Printer & Tag Setup Wizard…', accelerator: 'CmdOrCtrl+,', click: () => sendCmd('open-wizard') },
        { label: 'App Memory & Cache…', click: () => sendCmd('open-memory') },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Setup / Tag Wizard…', accelerator: 'CmdOrCtrl+N', click: () => sendCmd('open-wizard') },
        { label: 'Open .tmint Template…', accelerator: 'CmdOrCtrl+O', click: () => sendCmd('open') },
        { label: 'Export .tmint Package…', accelerator: 'CmdOrCtrl+S', click: () => sendCmd('save') },
        { type: 'separator' },
        { label: 'Template Gallery & Library…', click: () => sendCmd('gallery') },
        { label: 'Import Excel / CSV…', click: () => sendCmd('import-data') },
        { type: 'separator' },
        { label: 'Print Preview & Send…', accelerator: 'CmdOrCtrl+P', click: () => sendCmd('print') },
        { type: 'separator' },
        process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => sendCmd('undo') },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Shift+Z', click: () => sendCmd('redo') },
        { type: 'separator' },
        { label: 'Copy', accelerator: 'CmdOrCtrl+C', click: () => sendCmd('copy') },
        { label: 'Paste', accelerator: 'CmdOrCtrl+V', click: () => sendCmd('paste') },
        { label: 'Duplicate', accelerator: 'CmdOrCtrl+D', click: () => sendCmd('duplicate') },
        { label: 'Delete Selected', accelerator: 'Delete', click: () => sendCmd('delete') },
        { type: 'separator' },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', click: () => sendCmd('select-all') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Fit Label to Window', accelerator: 'CmdOrCtrl+0', click: () => sendCmd('zoom-fit') },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => sendCmd('zoom-in') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => sendCmd('zoom-out') },
        { type: 'separator' },
        { label: 'Toggle 1-Bit Thermal Preview', click: () => sendCmd('toggle-mono') },
        { label: 'Toggle Layout Grid', click: () => sendCmd('toggle-grid') },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Printer',
      submenu: [
        { label: 'Printer & LAN Setup Wizard…', click: () => sendCmd('open-wizard') },
        { label: 'Template Settings…', accelerator: 'CmdOrCtrl+T', click: () => sendCmd('template-settings') },
        { label: 'Printer Manager…', click: () => sendCmd('open-printers') },
        { label: 'Print Quality Doctor…', click: () => sendCmd('quality-doctor') },
        { label: 'App Memory & Cache…', click: () => sendCmd('open-memory') }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'About Tagmint', click: () => sendCmd('about') },
        { label: 'Keyboard Shortcuts', click: () => sendCmd('shortcuts') }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ───────────────────── Installed OS Printer Discovery ───────────────────── */

async function discoverSystemPrinters() {
  const results = [];
  const seen = new Set();

  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile', '-Command',
        'Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus,WorkOffline,JobCount,Default | ConvertTo-Json -Compress'
      ], { timeout: 7000 });
      const raw = JSON.parse(stdout || '[]');
      const list = Array.isArray(raw) ? raw : [raw];
      for (const p of list) {
        if (!p?.Name || seen.has(p.Name)) continue;
        seen.add(p.Name);
        const rawStatus = String(p.PrinterStatus || 'Normal');
        const offline = Boolean(p.WorkOffline) || /offline/i.test(rawStatus);
        results.push({
          osName: p.Name,
          name: p.Name,
          description: p.DriverName || '',
          connection: p.PortName || 'Windows Spooler',
          isDefault: Boolean(p.Default),
          state: offline ? 'offline' : /error|jam|paperout|out/i.test(rawStatus) ? 'error' : /paused/i.test(rawStatus) ? 'warning' : 'ready',
          stateLabel: offline ? 'Offline' : rawStatus,
          jobCount: Number(p.JobCount || 0)
        });
      }
    } catch {
      // Fallback to Electron API below
    }
  } else {
    try {
      const { stdout } = await execFileAsync('lpstat', ['-p', '-d', '-v'], { timeout: 5000 });
      let defaultName = '';
      const uris = {};
      for (const line of stdout.split('\n')) {
        const dMatch = /system default destination:\s*(\S+)/i.exec(line.trim());
        if (dMatch) defaultName = dMatch[1];
        const vMatch = /^device for\s+(\S+):\s*(.+)$/i.exec(line.trim());
        if (vMatch) uris[vMatch[1]] = vMatch[2].trim();
      }
      for (const line of stdout.split('\n')) {
        const pMatch = /^printer\s+(\S+)\s+(.+)$/i.exec(line.trim());
        if (!pMatch || seen.has(pMatch[1])) continue;
        seen.add(pMatch[1]);
        const osName = pMatch[1];
        const rest = pMatch[2].toLowerCase();
        let state = 'ready';
        let stateLabel = 'Ready (Idle)';
        if (rest.includes('disabled') || rest.includes('paused')) {
          state = 'warning';
          stateLabel = 'Paused / Disabled';
        } else if (rest.includes('printing')) {
          state = 'warning';
          stateLabel = 'Printing';
        } else if (rest.includes('offline') || rest.includes('unreachable')) {
          state = 'offline';
          stateLabel = 'Offline';
        }
        results.push({
          osName,
          name: osName.replace(/_/g, ' '),
          description: uris[osName] || '',
          connection: uris[osName] ? (uris[osName].startsWith('socket://') ? uris[osName].replace('socket://', 'LAN ') : uris[osName].split(':')[0].toUpperCase() + ' / CUPS') : 'CUPS / USB',
          isDefault: osName === defaultName,
          state,
          stateLabel,
          jobCount: 0
        });
      }
    } catch {
      // Fallback to Electron API below
    }
  }

  // Merge any extra printers exposed by Electron that OS CLI didn't list
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const electronPrinters = await mainWindow.webContents.getPrintersAsync();
      for (const p of electronPrinters) {
        if (seen.has(p.name)) continue;
        seen.add(p.name);
        results.push({
          osName: p.name,
          name: p.displayName || p.name,
          isDefault: Boolean(p.isDefault),
          description: p.description || '',
          connection: 'OS Driver / USB',
          state: 'ready',
          stateLabel: 'Installed',
          jobCount: 0
        });
      }
    }
  } catch {
    // Ignore
  }

  return results;
}

/* ───────────────────── LAN Printer Discovery (TCP 9100 + Safe Identity Probe) ───────────────────── */

function getLocalSubnets() {
  const ifaces = os.networkInterfaces();
  const subnets = [];
  for (const name of Object.keys(ifaces)) {
    for (const addr of ifaces[name] || []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const parts = addr.address.split('.');
      if (parts.length !== 4) continue;
      const prefix = `${parts[0]}.${parts[1]}.${parts[2]}`;
      if (!subnets.some((s) => s.prefix === prefix)) {
        subnets.push({ iface: name, ip: addr.address, prefix });
      }
    }
  }
  return subnets;
}

function tcpCheck(host, port = 9100, timeoutMs = 350) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let done = false;
    const finish = (ok, err = null) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ok, latencyMs: Date.now() - start, error: err });
    };
    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false, 'Timed out'));
    socket.on('error', (err) => finish(false, err.message));
    socket.connect(Number(port), host);
  });
}

/**
 * Send safe read-only thermal identity probe (Zebra ~HI).
 * Never feeds labels or changes settings.
 */
function probeZplIdentity(host, port = 9100, timeoutMs = 650) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let buf = '';
    let done = false;
    const finish = (res) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve({ ...res, latencyMs: Date.now() - start });
    };
    socket.setTimeout(timeoutMs);
    socket.on('error', () => finish({ reachable: false, raw: '' }));
    socket.on('timeout', () => finish({ reachable: buf.length > 0, raw: buf.trim() }));
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      if (buf.includes('\x03') || buf.includes('\n')) {
        finish({ reachable: true, raw: buf.replace(/[\x02\x03\r]/g, '').trim() });
      }
    });
    socket.connect(Number(port), host, () => {
      socket.write('~HI\r\n');
      setTimeout(() => finish({ reachable: true, raw: buf.replace(/[\x02\x03\r]/g, '').trim() }), 420);
    });
  });
}

/**
 * Safe read-only live status query for ZPL (~HS) and TSPL (<ESC>!?).
 */
function probeLanPrinterStatus({ host, port = 9100, language = 'zpl', timeoutMs = 1500 }) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let rawBuf = Buffer.alloc(0);
    let done = false;

    const parseAndFinish = (reachable, errMsg = null) => {
      if (done) return;
      done = true;
      socket.destroy();
      const latencyMs = Date.now() - start;

      if (!reachable) {
        return resolve({
          reachable: false,
          state: 'offline',
          stateLabel: 'Offline / Unreachable',
          canPrint: false,
          latencyMs,
          details: errMsg || `Could not reach ${host}:${port}. Verify power, Wi-Fi/Ethernet cable, and port ${port}.`,
          checks: { network: false }
        });
      }

      const txt = rawBuf.toString('latin1');

      // Zebra ZPL ~HS three-line status decoder
      if (language === 'zpl' && rawBuf.length > 10 && txt.includes(',')) {
        const lines = txt.replace(/\x02/g, '').split(/\x03|\r?\n/).map((l) => l.trim()).filter(Boolean);
        const f1 = (lines[0] || '').split(',');
        const f2 = (lines[1] || '').split(',');
        const paperOut = f1[1] === '1';
        const paused = f1[2] === '1';
        const headOpen = f2[2] === '1';
        const ribbonOut = f2[3] === '1';
        const labelsInBuf = Number(f1[4] || 0);
        const overTemp = f2[6] === '1';
        const underTemp = f2[7] === '1';

        const faults = [];
        if (paperOut) faults.push('Paper / Labels Out');
        if (headOpen) faults.push('Printhead Open / Latch Unlatched');
        if (ribbonOut) faults.push('Ribbon Out');
        if (overTemp) faults.push('Printhead Over-Temperature');
        if (underTemp) faults.push('Printhead Under-Temperature');

        const state = faults.length ? 'error' : paused ? 'warning' : 'ready';
        return resolve({
          reachable: true,
          state,
          stateLabel: faults.length ? faults[0] : paused ? 'Paused' : 'Ready to Print',
          canPrint: faults.length === 0 && !paused,
          latencyMs,
          jobCount: labelsInBuf,
          details: faults.length ? faults.join(' • ') : paused ? 'Printer is paused — press Pause/Feed on printer to resume.' : `Head closed • Media OK • Ribbon OK • ${latencyMs} ms`,
          checks: {
            network: true,
            mediaOk: !paperOut,
            headClosed: !headOpen,
            ribbonOk: !ribbonOut,
            paused
          }
        });
      }

      // TSPL / TSC / Xprinter / TVS / Rollo single-byte <ESC>!? status decoder
      if (language === 'tspl' && rawBuf.length >= 1) {
        const b = rawBuf[0];
        const faults = [];
        if (b & 0x01) faults.push('Printhead Open');
        if (b & 0x02) faults.push('Paper Jam');
        if (b & 0x04) faults.push('Out of Paper');
        if (b & 0x08) faults.push('Out of Ribbon');
        const paused = Boolean(b & 0x10);
        const printing = Boolean(b & 0x20);
        const lidOpen = Boolean(b & 0x40);
        if (lidOpen) faults.push('Cover Open');
        if (b & 0x80) faults.push('Printer Hardware Error');

        const state = faults.length ? 'error' : (paused || printing) ? 'warning' : 'ready';
        return resolve({
          reachable: true,
          state,
          stateLabel: faults.length ? faults[0] : paused ? 'Paused' : printing ? 'Printing…' : 'Ready to Print',
          canPrint: faults.length === 0 && !paused,
          latencyMs,
          jobCount: printing ? 1 : 0,
          details: faults.length ? faults.join(' • ') : paused ? 'Printer is paused.' : printing ? 'Printer is actively printing.' : `Head closed • Media OK • ${latencyMs} ms`,
          checks: {
            network: true,
            mediaOk: !(b & 0x04) && !(b & 0x02),
            headClosed: !(b & 0x01) && !(b & 0x40),
            ribbonOk: !(b & 0x08),
            paused
          }
        });
      }

      // Generic reachable TCP:9100 thermal printer
      return resolve({
        reachable: true,
        state: 'ready',
        stateLabel: 'Online (Ready)',
        canPrint: true,
        latencyMs,
        jobCount: 0,
        details: `Connected over LAN (${host}:${port}) in ${latencyMs} ms.`,
        checks: { network: true }
      });
    };

    socket.setTimeout(timeoutMs);
    socket.on('error', (err) => parseAndFinish(false, err.message));
    socket.on('timeout', () => parseAndFinish(false, `Connection timed out after ${timeoutMs} ms`));
    socket.on('data', (chunk) => {
      rawBuf = Buffer.concat([rawBuf, chunk]);
      if ((language === 'tspl' && rawBuf.length >= 1) || (language === 'zpl' && rawBuf.toString('latin1').split('\x03').length >= 4)) {
        parseAndFinish(true);
      }
    });
    socket.connect(Number(port), host, () => {
      if (language === 'zpl') socket.write('~HS\r\n');
      else if (language === 'tspl') socket.write(Buffer.from([0x1b, 0x21, 0x3f]));
      else {
        return parseAndFinish(true);
      }
      setTimeout(() => parseAndFinish(true), 650);
    });
  });
}

async function discoverLanPrinters(customSubnet = null) {
  const subnets = customSubnet
    ? [{ iface: 'manual', ip: `${customSubnet}.0`, prefix: customSubnet.replace(/\.$/, '') }]
    : getLocalSubnets().slice(0, 2); // Scan up to 2 active IPv4 NICs

  const found = [];
  const BATCH = 36;
  const portsToCheck = [9100];

  for (const sub of subnets) {
    const hosts = [];
    for (let i = 1; i <= 254; i++) hosts.push(`${sub.prefix}.${i}`);

    for (let i = 0; i < hosts.length; i += BATCH) {
      const slice = hosts.slice(i, i + BATCH);
      const checks = await Promise.all(slice.map(async (host) => {
        for (const port of portsToCheck) {
          const res = await tcpCheck(host, port, 320);
          if (res.ok) return { host, port, latencyMs: res.latencyMs };
        }
        return null;
      }));
      for (const hit of checks) {
        if (!hit) continue;
        const idProbe = await probeZplIdentity(hit.host, hit.port, 550);
        const hi = idProbe.raw || '';
        let name = `Network Thermal Printer (${hit.host})`;
        let brand = 'Network LAN';
        let language = 'tspl';
        let dpi = 203;
        if (hi && hi.includes(',')) {
          const parts = hi.split(',');
          const model = parts[0] || 'Zebra';
          name = `${model} (${hit.host})`;
          brand = 'Zebra';
          language = 'zpl';
          const d = Number(parts[2]);
          if ([8, 12, 24].includes(d)) dpi = d === 8 ? 203 : d === 12 ? 300 : 600;
          else if (/300|dpmm.*12/i.test(hi)) dpi = 300;
          else if (/600/i.test(hi)) dpi = 600;
        }
        found.push({
          host: hit.host,
          port: hit.port,
          name,
          brand,
          language,
          dpi,
          identityRaw: hi,
          latencyMs: hit.latencyMs,
          connection: `LAN ${hit.host}:${hit.port}`,
          state: 'ready',
          stateLabel: `Online (${hit.latencyMs} ms)`
        });
      }
    }
  }
  return { subnets: subnets.map((s) => `${s.prefix}.0/24`), printers: found };
}

async function getOsPrinterStatus(printerName) {
  if (!printerName) {
    return { reachable: false, state: 'offline', stateLabel: 'No Printer Selected', canPrint: false, details: 'Select an installed or LAN printer first.' };
  }

  if (process.platform === 'win32') {
    const safe = printerName.replace(/'/g, "''");
    try {
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile', '-Command',
        `Get-Printer -Name '${safe}' | Select-Object Name,PrinterStatus,WorkOffline,JobCount,PortName | ConvertTo-Json -Compress`
      ], { timeout: 6000 });
      const p = JSON.parse(stdout || '{}');
      const status = String(p.PrinterStatus || 'Normal');
      const offline = Boolean(p.WorkOffline) || /offline/i.test(status);
      const fault = /paperout|out|jam|dooropen|error|noToner|userintervention/i.test(status);
      const paused = /paused|stopped/i.test(status);
      const state = offline ? 'offline' : fault ? 'error' : paused ? 'warning' : 'ready';
      return {
        reachable: !offline,
        state,
        stateLabel: offline ? 'Offline' : fault ? status : paused ? 'Paused' : status === 'Normal' ? 'Ready to Print' : status,
        canPrint: !offline && !fault && !paused,
        jobCount: Number(p.JobCount || 0),
        details: `Port: ${p.PortName || 'USB/Spooler'} • Queue: ${p.JobCount || 0} job(s)`,
        checks: {
          network: !offline,
          mediaOk: !/paper|out|jam/i.test(status),
          headClosed: !/door|open/i.test(status),
          paused
        }
      };
    } catch (err) {
      return { reachable: false, state: 'offline', stateLabel: 'Not Found', canPrint: false, details: err.message };
    }
  }

  // macOS / Linux CUPS
  try {
    const { stdout } = await execFileAsync('lpstat', ['-p', printerName, '-l'], { timeout: 4500 });
    const lower = stdout.toLowerCase();
    let jobCount = 0;
    try {
      const q = await execFileAsync('lpq', ['-P', printerName], { timeout: 3000 });
      const lines = q.stdout.split('\n').filter((l) => /^\s*(active|\d+(st|nd|rd|th))/i.test(l));
      jobCount = lines.length;
    } catch {
      // lpq optional
    }

    const alerts = [];
    if (lower.includes('media-empty') || lower.includes('out of paper')) alerts.push('Paper Out');
    if (lower.includes('cover-open') || lower.includes('door-open')) alerts.push('Cover / Head Open');
    if (lower.includes('media-jam') || lower.includes('paper jam')) alerts.push('Paper Jam');
    if (lower.includes('toner-empty') || lower.includes('ribbon')) alerts.push('Ribbon / Supply Alert');
    const disabled = lower.includes('disabled') || lower.includes('paused');
    const offline = lower.includes('offline') || lower.includes('unreachable') || lower.includes('unable to locate');
    const printing = lower.includes('now printing');

    const state = (alerts.length > 0) ? 'error' : offline ? 'offline' : (disabled || printing) ? 'warning' : 'ready';
    const stateLabel = alerts.length ? alerts[0] : offline ? 'Offline' : disabled ? 'Paused / Disabled' : printing ? 'Printing…' : 'Ready to Print';
    const canPrint = state === 'ready' || printing;
    const reasonMatch = /alerts?:\s*(.+)/i.exec(stdout);

    return {
      reachable: !offline,
      state,
      stateLabel,
      canPrint,
      jobCount,
      details: `${reasonMatch ? reasonMatch[1].trim() + ' • ' : ''}Queue: ${jobCount} job(s)`,
      checks: {
        network: !offline,
        mediaOk: !lower.includes('media-empty') && !lower.includes('media-jam'),
        headClosed: !lower.includes('cover-open') && !lower.includes('door-open'),
        paused: disabled
      }
    };
  } catch (err) {
    return { reachable: false, state: 'offline', stateLabel: 'Unavailable', canPrint: false, details: err.message };
  }
}

/* ───────────────────── Raw Printing Engine v2 (Serialized, Chunked, Hang-Proof) ───────────────────── */

const printerLocks = new Map();

function getPrinterLockKey(payload = {}) {
  if (payload.host) return `tcp:${payload.host}:${Number(payload.port || 9100)}`;
  const n = payload.printerName || payload.osName || payload.name || '';
  return n ? `os:${n}` : 'default';
}

function isPrinterBusy(key) {
  return printerLocks.has(key);
}

async function withPrinterLock(key, fn) {
  const prev = printerLocks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((res) => { release = res; });
  const chain = prev.then(() => current, () => current);
  printerLocks.set(key, chain);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (printerLocks.get(key) === chain) {
      printerLocks.delete(key);
    }
  }
}

function sendRawTcp({ host, port = 9100, data, timeoutMs = 25000 }) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;
    const buf = Buffer.from(data);
    const CHUNK = 8192;

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(val);
    };

    socket.setNoDelay(true);
    socket.setTimeout(timeoutMs);
    socket.on('error', (err) => finish(err));
    socket.on('timeout', () => finish(new Error(`Connection timed out (${host}:${port})`)));

    socket.connect(Number(port), host, async () => {
      try {
        // Stream in 8 KB chunks respecting backpressure so small printer TCP buffers never overflow/hang
        for (let off = 0; off < buf.length; off += CHUNK) {
          if (settled) return;
          const slice = buf.subarray(off, Math.min(buf.length, off + CHUNK));
          const ok = socket.write(slice);
          if (!ok) {
            await new Promise((res, rej) => {
              const onDrain = () => { socket.removeListener('error', onErr); res(); };
              const onErr = (e) => { socket.removeListener('drain', onDrain); rej(e); };
              socket.once('drain', onDrain);
              socket.once('error', onErr);
            });
          }
        }
        // Allow printer print-server firmware to drain final chunk before FIN
        await new Promise((r) => setTimeout(r, 180));
        socket.end(() => finish(null, { bytesSent: buf.length, target: `${host}:${port}` }));
      } catch (err) {
        finish(err);
      }
    });
  });
}

async function sendRawWindows(printerName, tmpFilePath) {
  const safeName = printerName.replace(/'/g, "''");
  const safePath = tmpFilePath.replace(/'/g, "''");
  const psScriptPath = path.join(os.tmpdir(), `tagmint-spool-${crypto.randomUUID()}.ps1`);
  const psScript = `
$ErrorActionPreference = 'Stop'
$code = @"
using System;
using System.IO;
using System.Runtime.InteropServices;
public class TagmintRawSpooler {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public class DOCINFOW {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint="OpenPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint="ClosePrinter", SetLastError=true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOW di);
  [DllImport("winspool.Drv", EntryPoint="EndDocPrinter", SetLastError=true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="StartPagePrinter", SetLastError=true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="EndPagePrinter", SetLastError=true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="WritePrinter", SetLastError=true)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

  public static int SendFile(string printerName, string filePath) {
    byte[] bytes = File.ReadAllBytes(filePath);
    IntPtr hPrinter = IntPtr.Zero;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) {
      throw new Exception("OpenPrinterW failed (Win32 error " + Marshal.GetLastWin32Error() + ")");
    }
    var di = new DOCINFOW { pDocName = "Tagmint Label Job", pDataType = "RAW" };
    bool docStarted = false;
    bool pageStarted = false;
    IntPtr unmanaged = Marshal.AllocCoTaskMem(Math.Max(1, Math.Min(bytes.Length, 16384)));
    try {
      if (!StartDocPrinter(hPrinter, 1, di)) {
        throw new Exception("StartDocPrinterW failed (Win32 error " + Marshal.GetLastWin32Error() + ")");
      }
      docStarted = true;
      if (!StartPagePrinter(hPrinter)) {
        throw new Exception("StartPagePrinter failed (Win32 error " + Marshal.GetLastWin32Error() + ")");
      }
      pageStarted = true;
      int totalWritten = 0;
      int chunkSize = 16384;
      while (totalWritten < bytes.Length) {
        int toWrite = Math.Min(chunkSize, bytes.Length - totalWritten);
        Marshal.Copy(bytes, totalWritten, unmanaged, toWrite);
        int written = 0;
        if (!WritePrinter(hPrinter, unmanaged, toWrite, out written) || written <= 0) {
          throw new Exception("WritePrinter failed at byte " + totalWritten + " (Win32 error " + Marshal.GetLastWin32Error() + ")");
        }
        totalWritten += written;
      }
      return totalWritten;
    } finally {
      Marshal.FreeCoTaskMem(unmanaged);
      if (pageStarted) EndPagePrinter(hPrinter);
      if (docStarted) EndDocPrinter(hPrinter);
      if (hPrinter != IntPtr.Zero) ClosePrinter(hPrinter);
    }
  }
}
"@
Add-Type -TypeDefinition $code
[TagmintRawSpooler]::SendFile('${safeName}', '${safePath}')
`;

  await fs.writeFile(psScriptPath, psScript, 'utf8');
  try {
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScriptPath],
      { timeout: 45000 }
    );
    const bytesSent = Number(stdout.trim());
    if (!Number.isFinite(bytesSent) || bytesSent <= 0) {
      throw new Error(`Windows spooler returned invalid byte count: ${stdout.trim()}`);
    }
    return { bytesSent, target: printerName };
  } finally {
    await fs.unlink(psScriptPath).catch(() => {});
  }
}

async function sendRawOs({ printerName, data }) {
  const tmpFile = path.join(os.tmpdir(), `tagmint-job-${crypto.randomUUID()}.bin`);
  const buf = Buffer.from(data);
  await fs.writeFile(tmpFile, buf);
  try {
    if (process.platform === 'win32') {
      return await sendRawWindows(printerName, tmpFile);
    }
    try {
      await execFileAsync('lp', ['-d', printerName, '-t', 'Tagmint Label Job', '-o', 'raw', tmpFile], { timeout: 25000 });
    } catch (err) {
      // Fallback for strict macOS CUPS queues that reject -o raw without explicit MIME type
      await execFileAsync('lp', ['-d', printerName, '-t', 'Tagmint Label Job', '-o', 'document-format=application/vnd.cups-raw', tmpFile], { timeout: 25000 });
    }
    return { bytesSent: buf.length, target: printerName };
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

async function resetPrinterBuffer({ host, port = 9100, printerName, language = 'zpl' }) {
  const cmdMap = {
    zpl: Buffer.from('~JA\r\n~JX\r\n'),
    tspl: Buffer.from('\x18\r\nCLS\r\n'),
    escpos: Buffer.from([0x1b, 0x40]),
    epl: Buffer.from('\nN\n'),
    ezpl: Buffer.from('~Z\r\n'),
    dpl: Buffer.from('\x02c\r'),
    sbpl: Buffer.from('\x18\x1bA\x1bZ')
  };
  const resetBytes = cmdMap[language] || Buffer.from('\x18\r\n');

  if (host) {
    return sendRawTcp({ host, port, data: resetBytes, timeoutMs: 8000 });
  }
  if (!printerName) throw new Error('Missing printer name or IP host');

  // Clear stuck OS queue jobs first
  if (process.platform === 'win32') {
    const safe = printerName.replace(/'/g, "''");
    await execFileAsync('powershell.exe', [
      '-NoProfile', '-Command',
      `Get-PrintJob -PrinterName '${safe}' -ErrorAction SilentlyContinue | Remove-PrintJob -ErrorAction SilentlyContinue`
    ], { timeout: 10000 }).catch(() => {});
  } else {
    await execFileAsync('cancel', ['-a', printerName], { timeout: 8000 }).catch(() => {});
  }
  return sendRawOs({ printerName, data: resetBytes });
}

/* ───────────────────── IPC Handlers ───────────────────── */

ipcMain.handle('printers:list', () => discoverSystemPrinters());
ipcMain.handle('printers:discoverLan', (_ev, { subnet } = {}) => discoverLanPrinters(subnet || null));
ipcMain.handle('printers:getSubnets', () => getLocalSubnets());
ipcMain.handle('printers:getStatus', async (_ev, payload = {}) => {
  const lockKey = getPrinterLockKey(payload);
  // NEVER interrupt an active print transmission on TCP:9100 / USB with a competing status socket!
  if (isPrinterBusy(lockKey)) {
    return {
      reachable: true,
      state: 'warning',
      stateLabel: 'Printing / Busy…',
      canPrint: false,
      busy: true,
      details: 'A label job is currently transmitting. Status polling pauses automatically to prevent hangs.',
      checks: { network: true }
    };
  }
  if (payload.host) {
    return probeLanPrinterStatus({ host: payload.host, port: payload.port || 9100, language: payload.language || 'zpl' });
  }
  return getOsPrinterStatus(payload.printerName || payload.osName || payload.name);
});
ipcMain.handle('printers:probeIp', async (_ev, { host, port = 9100, language = 'zpl' }) => {
  const status = await probeLanPrinterStatus({ host, port, language });
  const id = status.reachable ? await probeZplIdentity(host, port, 550) : { raw: '' };
  return { ...status, identityRaw: id.raw || '' };
});
ipcMain.handle('printers:sendRaw', async (_ev, payload) => {
  const lockKey = getPrinterLockKey(payload);
  return withPrinterLock(lockKey, async () => {
    if (payload?.host) return sendRawTcp(payload);
    if (!payload?.printerName) throw new Error('Missing printer name or IP host');
    return sendRawOs(payload);
  });
});
ipcMain.handle('printers:resetBuffer', async (_ev, payload) => {
  const lockKey = getPrinterLockKey(payload);
  return withPrinterLock(lockKey, () => resetPrinterBuffer(payload || {}));
});
ipcMain.handle('printers:testTcp', (_ev, { host, port = 9100 }) => tcpCheck(host, port, 3000));

ipcMain.handle('file:saveTmint', async (_ev, { content, defaultName }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Tagmint Template (.tmint)',
    defaultPath: defaultName || 'label.tmint',
    filters: [
      { name: 'Tagmint Template Bundle (.tmint)', extensions: ['tmint'] },
      { name: 'JSON', extensions: ['json'] }
    ]
  });
  if (canceled || !filePath) return { saved: false };
  await fs.writeFile(filePath, content, 'utf8');
  return { saved: true, filePath };
});

ipcMain.handle('file:openTmint', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Tagmint Template (.tmint)',
    filters: [{ name: 'Tagmint Templates (.tmint)', extensions: ['tmint', 'lfproj', 'json'] }],
    properties: ['openFile']
  });
  if (canceled || !filePaths?.[0]) return { canceled: true };
  const content = await fs.readFile(filePaths[0], 'utf8');
  return { canceled: false, filePath: filePaths[0], content };
});

ipcMain.handle('memory:save', async (_ev, payload) => {
  const paths = getMemoryPaths();
  await fs.mkdir(paths.dir, { recursive: true });
  const serialized = JSON.stringify({ ...payload, savedAt: new Date().toISOString() });
  try { await fs.copyFile(paths.main, paths.bak); } catch { /* first save */ }
  await fs.writeFile(paths.tmp, serialized, 'utf8');
  await fs.rename(paths.tmp, paths.main);
  return { ok: true, filePath: paths.main };
});

ipcMain.handle('memory:load', async () => {
  const paths = getMemoryPaths();
  for (const candidate of [paths.main, paths.bak]) {
    try {
      const raw = await fs.readFile(candidate, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* try backup */ }
  }
  return null;
});

ipcMain.handle('app:platform', () => ({
  platform: process.platform,
  arch: process.arch,
  version: app.getVersion()
}));

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  deliverOpenFile(filePath);
});

const initialFile = extractTmintArg(process.argv);
if (initialFile) pendingOpenPath = initialFile;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_ev, argv) => {
    const fileArg = extractTmintArg(argv);
    if (fileArg) deliverOpenFile(fileArg);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app.whenReady().then(createWindow);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
