# Tagmint — Barcode Label Print

<p align="center">
  <img src="./public/tagmint-wordmark.png" alt="Tagmint — Barcode Label Print" width="380" />
</p>

Modern, ultra-sharp cross-platform barcode label design & thermal printing studio for **macOS (Apple Silicon & Intel)** and **Windows (10/11)** — built to eliminate blurry PDF/Beta printing across Zebra, TSC, TVS, Xprinter, Godex, Honeywell, Sato, Brother, DYMO, Rollo, Munbyn, Epson, and A4/Letter printers.

## Download Installers (`.exe` & `.dmg`)

Latest desktop installers are published directly to the **[Main GitHub Release](https://github.com/ulabs-tech/labelforge-pro/releases/latest)**:
- **Windows**: `Tagmint-Setup-1.0.0-win.exe` (installer) & `Tagmint-1.0.0-win-x64.exe` (portable)
- **macOS**: `Tagmint-1.0.0-mac-arm64.dmg` (Apple Silicon M1–M4) & `Tagmint-1.0.0-mac-x64.dmg` (Intel)

## What’s New in Tagmint v1.0.0

- **Unique `.tmint` Template File System**:
  - Self-contained, versioned, **SHA-256 checksum-verified** `.tmint` container (`TMINT1`).
  - Stores single templates OR entire multi-tab workspace bundles, deduplicated embedded logos/images (`tmint-asset://`), printer calibration profile, print settings, and optional linked Excel/CSV batch rows.
  - **Drag & drop** any `.tmint` file right onto the Tagmint window — or double-click `.tmint` on macOS/Windows to launch straight into Tagmint.
  - Full backward-compatibility with legacy `.lfproj` and JSON files.
- **Persistent App Memory & Performance Cache**:
  - Three-tier architecture: **Bounded LRU Hot Cache** (images, barcodes, thumbnails for 60fps canvas editing) + **IndexedDB (`tagmint-memory-v1`)** for large Excel datasets, saved template library, recent `.tmint` files, and print job history + **Electron Atomic Disk Store** (`tagmint-memory.json` with `.tmp` rename & `.bak` recovery in OS AppData).
  - Manage memory, inspect storage usage, clear render caches, or export full workspace `.tmint` backups anytime.
- **Razor-Sharp Native Printer Engines**:
  - Direct **ZPL II** (`^GFA` ACS-compressed), **TSPL / TSPL2**, **EPL2**, **EZPL**, **ESC/POS**, **SBPL**, **DPL**, and **CPCL** streams + exact-mm **Vector PDF** & lossless **1-Bit PNG**.
  - **Print Quality & Sharpness Doctor** ("Printed text is fuzzy?") with 1-click Auto-Optimize & **4× Dot Loupe** magnifier.
  - **Calibration Test Strip** generator.
- **Full Label Studio**:
  - Dynamic `mm`/`in`/`dots` rulers, smart snap guides, off-canvas quick-swap parking zone, 1D/2D barcodes via `bwip-js`, retail/care vector symbols, thermal image dithering (Threshold, Atkinson, Floyd-Steinberg, Bayer, Halftone), Excel/CSV batch printing, and 9 built-in templates starting with **PBMC NEW L (50×25 mm, 2-up)**.

## Local Development & Building

```bash
npm install
npm run dev            # Web preview
npm run electron:dev   # Desktop app preview
npm run test:engine    # Verify print engines & .tmint container
npm run build:win      # Build Windows .exe installers
npm run build:mac      # Build macOS .dmg / .zip installers
```
