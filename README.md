# Tagmint — Barcode Label Print

<p align="center">
  <img src="./public/tagmint-wordmark.png" alt="Tagmint — Barcode Label Print" width="380" />
</p>

Modern, ultra-sharp cross-platform barcode label design & thermal printing studio for **macOS (Apple Silicon & Intel)** and **Windows (10/11)** — built to eliminate blurry PDF/Beta printing across Zebra, TSC, TVS, Xprinter, Godex, Honeywell, Sato, Brother, DYMO, Rollo, Munbyn, Epson, and A4/Letter printers.

## Download Installers (`.exe` & `.dmg`)

Latest desktop installers are published directly to the **[Main GitHub Release](https://github.com/ulabs-tech/labelforge-pro/releases/latest)**:
- **Windows**: `Tagmint-Setup-1.1.0-win.exe` (installer) & `Tagmint-1.1.0-win-x64.exe` (portable)
- **macOS**: `Tagmint-1.1.0-mac-arm64.dmg` (Apple Silicon M1–M4) & `Tagmint-1.1.0-mac-x64.dmg` (Intel)

## What’s New in Tagmint v1.1.0

- **First-Run Printer & Barcode Tag Setup Wizard (Zero Dummy Defaults)**:
  - Opens directly on **Step 1: Printer Setup** — auto-discovers installed USB/system printers (Windows Spooler / macOS CUPS) + scans your local LAN network (TCP port 9100) + manual IP probe (`Test & Add`).
  - Proceeds to **Step 2: Barcode Tag Setup** — live die-cut liner preview with exact roll dimensions, columns, spacing, sensor, DPI, and print language, opening a clean blank canvas with zero fake presets.
- **Real-Time Printer Status Analyzer & Pre-Print Gate**:
  - Live telemetry before printing for **Zebra ZPL `~HS`** (paper out, head open, ribbon out, paused, temperature), **TSPL `<ESC>!?`** bitmask (jam, cover open, hardware error), **Windows `Get-Printer`**, and **macOS CUPS `lpstat`/`lpq`**.
  - Auto-polls every 3 seconds in Print Preview and pauses printing on offline/faulted printers with clear diagnostics and an explicit override option.
- **Larger, Crisp Tagmint Branding**: Enlarged wordmark across the titlebar, setup wizard, and About dialog with proper macOS window traffic-light clearance.
- **Unique `.tmint` Template File System**:
  - Self-contained, versioned, **SHA-256 checksum-verified** `.tmint` container (`TMINT1`) storing templates, deduplicated images (`tmint-asset://`), printer profiles, settings, and Excel/CSV batch data with drag-and-drop & OS double-click support.
- **Persistent App Memory & Performance Cache**:
  - Three-tier architecture: Bounded LRU Hot Cache + IndexedDB (`tagmint-memory-v2`) + Electron atomic disk store (`tagmint-memory.json` + `.bak` recovery).
- **Razor-Sharp Native Printer Engines**:
  - Direct **ZPL II** (`^GFA` ACS-compressed), **TSPL / TSPL2**, **EPL2**, **EZPL**, **ESC/POS**, **SBPL**, **DPL**, and **CPCL** streams + exact-mm **Vector PDF** & lossless **1-Bit PNG**, plus **Print Quality Doctor** and **4× Dot Loupe**.

## Local Development & Building

```bash
npm install
npm run dev            # Web preview
npm run electron:dev   # Desktop app preview
npm run test:engine    # Verify print engines & .tmint container
npm run build:win      # Build Windows .exe installers
npm run build:mac      # Build macOS .dmg / .zip installers
```
