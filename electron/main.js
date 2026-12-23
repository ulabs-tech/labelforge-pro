import { app, BrowserWindow, ipcMain, dialog, Menu } from 'electron';
import path from 'node:path';
import fs from 'node:fs/promises';
import os from 'node:os';
import net from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    title: 'LabelForge Pro',
    backgroundColor: '#e8eaed',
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
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Printers & Calibration…', accelerator: 'CmdOrCtrl+,', click: () => sendCmd('open-printers') },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Blank Label', accelerator: 'CmdOrCtrl+N', click: () => sendCmd('new') },
        { label: 'Open Project (.lfproj)…', accelerator: 'CmdOrCtrl+O', click: () => sendCmd('open') },
        { label: 'Save Project', accelerator: 'CmdOrCtrl+S', click: () => sendCmd('save') },
        { type: 'separator' },
        { label: 'Template Gallery…', click: () => sendCmd('gallery') },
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
        { label: 'Template Settings…', accelerator: 'CmdOrCtrl+T', click: () => sendCmd('template-settings') },
        { label: 'Printer Manager…', click: () => sendCmd('open-printers') },
        { label: 'Print Quality Doctor…', click: () => sendCmd('quality-doctor') }
      ]
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Keyboard Shortcuts', click: () => sendCmd('shortcuts') }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/**
 * Discover OS printers on macOS, Windows, and Linux.
 */
async function discoverSystemPrinters() {
  const results = [];
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      const electronPrinters = await mainWindow.webContents.getPrintersAsync();
      for (const p of electronPrinters) {
        results.push({
          osName: p.name,
          name: p.displayName || p.name,
          isDefault: Boolean(p.isDefault),
          description: p.description || '',
          connection: 'OS Driver / USB'
        });
      }
    }
  } catch {
    // Continue to OS-native probes
  }

  if (results.length === 0) {
    try {
      if (process.platform === 'win32') {
        const { stdout } = await execFileAsync('powershell.exe', [
          '-NoProfile', '-Command',
          'Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus | ConvertTo-Json -Compress'
        ], { timeout: 6000 });
        const raw = JSON.parse(stdout || '[]');
        const list = Array.isArray(raw) ? raw : [raw];
        for (const p of list) {
          if (!p?.Name) continue;
          results.push({
            osName: p.Name,
            name: p.Name,
            description: p.DriverName || '',
            connection: p.PortName || 'Windows Spooler'
          });
        }
      } else {
        const { stdout } = await execFileAsync('lpstat', ['-p'], { timeout: 4000 });
        for (const line of stdout.split('\n')) {
          const m = /^printer\s+(\S+)\s+/i.exec(line.trim());
          if (m) {
            results.push({
              osName: m[1],
              name: m[1].replace(/_/g, ' '),
              connection: 'CUPS / USB'
            });
          }
        }
      }
    } catch {
      // No local CUPS/spooler printers found
    }
  }
  return results;
}

/**
 * Send raw thermal bytes over direct TCP port 9100 (Zebra/TSC/Sato/Godex/Honeywell LAN).
 */
function sendRawTcp({ host, port = 9100, data }) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(val);
    };
    socket.setTimeout(7000);
    socket.on('error', (err) => finish(err));
    socket.on('timeout', () => finish(new Error(`Connection timed out (${host}:${port})`)));
    socket.connect(Number(port), host, () => {
      const buf = Buffer.from(data);
      socket.write(buf, (err) => {
        if (err) return finish(err);
        socket.end(() => finish(null, { bytesSent: buf.length, target: `${host}:${port}` }));
      });
    });
  });
}

/**
 * Send raw bytes to a Windows printer queue via WinSpool P/Invoke (zero native addons needed!).
 */
async function sendRawWindows(printerName, tmpFilePath) {
  const safeName = printerName.replace(/'/g, "''");
  const safePath = tmpFilePath.replace(/'/g, "''");
  const psScript = `
$code = @"
using System;
using System.IO;
using System.Runtime.InteropServices;
public class RawPrinterHelper {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint="OpenPrinterA", SetLastError=true, CharSet=CharSet.Ansi)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint="ClosePrinter", SetLastError=true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterA", SetLastError=true, CharSet=CharSet.Ansi)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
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
    IntPtr hPrinter;
    if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) throw new Exception("OpenPrinter failed: " + Marshal.GetLastWin32Error());
    var di = new DOCINFOA { pDocName = "LabelForge Pro RAW", pDataType = "RAW" };
    try {
      if (!StartDocPrinter(hPrinter, 1, di)) throw new Exception("StartDocPrinter failed");
      if (!StartPagePrinter(hPrinter)) throw new Exception("StartPagePrinter failed");
      IntPtr unmanaged = Marshal.AllocCoTaskMem(bytes.Length);
      Marshal.Copy(bytes, 0, unmanaged, bytes.Length);
      int written = 0;
      bool ok = WritePrinter(hPrinter, unmanaged, bytes.Length, out written);
      Marshal.FreeCoTaskMem(unmanaged);
      EndPagePrinter(hPrinter);
      EndDocPrinter(hPrinter);
      if (!ok) throw new Exception("WritePrinter failed");
      return written;
    } finally { ClosePrinter(hPrinter); }
  }
}
"@
Add-Type -TypeDefinition $code
[RawPrinterHelper]::SendFile('${safeName}', '${safePath}')
`;
  const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', psScript], { timeout: 15000 });
  return { bytesSent: Number(stdout.trim()) || 0, target: printerName };
}

/**
 * Send raw thermal bytes to an OS printer queue via CUPS (macOS/Linux) or WinSpool (Windows).
 */
async function sendRawOs({ printerName, data }) {
  const tmpFile = path.join(os.tmpdir(), `labelforge-job-${Date.now()}.bin`);
  const buf = Buffer.from(data);
  await fs.writeFile(tmpFile, buf);
  try {
    if (process.platform === 'win32') {
      return await sendRawWindows(printerName, tmpFile);
    }
    await execFileAsync('lp', ['-d', printerName, '-o', 'raw', tmpFile], { timeout: 15000 });
    return { bytesSent: buf.length, target: printerName };
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

// IPC Handlers
ipcMain.handle('printers:list', () => discoverSystemPrinters());

ipcMain.handle('printers:sendRaw', async (_ev, payload) => {
  if (payload?.host) {
    return sendRawTcp(payload);
  }
  if (!payload?.printerName) throw new Error('Missing printer name or IP host');
  return sendRawOs(payload);
});

ipcMain.handle('printers:testTcp', (_ev, { host, port = 9100 }) => {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(3000);
    socket.on('connect', () => { socket.destroy(); resolve({ ok: true }); });
    socket.on('timeout', () => { socket.destroy(); resolve({ ok: false, error: 'Timed out' }); });
    socket.on('error', (err) => { socket.destroy(); resolve({ ok: false, error: err.message }); });
    socket.connect(Number(port), host);
  });
});

ipcMain.handle('file:saveProject', async (_ev, { content, defaultName }) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
    title: 'Save LabelForge Project',
    defaultPath: defaultName || 'label.lfproj',
    filters: [{ name: 'LabelForge Project', extensions: ['lfproj', 'json'] }]
  });
  if (canceled || !filePath) return { saved: false };
  await fs.writeFile(filePath, content, 'utf8');
  return { saved: true, filePath };
});

ipcMain.handle('file:openProject', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
    title: 'Open LabelForge Project',
    filters: [{ name: 'LabelForge Project', extensions: ['lfproj', 'json'] }],
    properties: ['openFile']
  });
  if (canceled || !filePaths?.[0]) return { canceled: true };
  const content = await fs.readFile(filePaths[0], 'utf8');
  return { canceled: false, filePath: filePaths[0], content };
});

ipcMain.handle('app:platform', () => ({
  platform: process.platform,
  arch: process.arch,
  version: app.getVersion()
}));

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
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
