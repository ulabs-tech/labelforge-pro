# Tagmint — Barcode Label Print

<p align="center">
  <img src="./public/tagmint-wordmark.png" alt="Tagmint — Barcode Label Print" width="380" />
</p>

Modern, ultra-sharp cross-platform barcode label design & thermal printing studio for **macOS (Apple Silicon & Intel)** and **Windows (10/11)** — built to eliminate blurry PDF/Beta printing across Zebra, TSC, TVS, Xprinter, Godex, Honeywell, Sato, Brother, DYMO, Rollo, Munbyn, Epson, and A4/Letter printers.

## Download Installers (`.exe` & `.dmg`)

Latest desktop installers are published directly to the **[Main GitHub Release](https://github.com/ulabs-tech/labelforge-pro/releases/latest)**:
- **Windows**: `Tagmint-Setup-1.2.0-win.exe` (installer) & `Tagmint-1.2.0-win-x64.exe` (portable)
- **macOS**: `Tagmint-1.2.0-mac-arm64.dmg` (Apple Silicon M1–M4) & `Tagmint-1.2.0-mac-x64.dmg` (Intel)

## What’s New in Tagmint v1.2.0 — Precision Thermal Engine v2

- **Per-Layer Crisp 1-Bit Renderer**: Text/lines/shapes use adaptive crisp thresholding (`document.fonts.ready` awaited, automatic hairline boost on 203 DPI heads); photos dither once; **1D/2D barcodes render at exact 1:1 integer printhead dots** (zero fractional stretch, zero dithering speckle, zero dilation).
- **Fixed Blank / Hazy / Truncated Native Printer Streams**:
  - **ZPL II**: Absolute `~SD00..30` darkness emitted before `^XA` (never negative relative `^MD`), `^PMN ^PON ^FWN` state reset, single-line verified `^GFA` ACS (`:` row-repeat), plus **Raw Hex** clone-compatibility option.
  - **TSPL2 / EPL2**: Header emitted **once per job** (fixes blank skipped labels/hangs) + proper **1–15 `DENSITY`** mapping (fixes max-burn hazy/bleeding text) + dynamic `SET TEAR/PEEL/CUTTER`.
  - **Godex EZPL & Datamax/Honeywell DPL**: Genuine **1-bit Windows BMP uploads** (`~Eb` / `<STX>IGB`) with zero truncation.
  - **Sato SBPL**: Full untruncated `<ESC>GH` hex strips (chunked `<= 999` dots vertically).
  - **ESC/POS**: Single `ESC @` init + **256-dot band-chunked `GS v 0`** to prevent RAM overflow hangs.
- **Hang-Proof Serialized Raw Spoolers**: Per-printer I/O mutex lock (pauses status polling while transmitting), **8 KB chunked TCP:9100 streaming**, **Unicode Windows `WritePrinter` chunk loop**, **macOS CUPS `-o raw` / `vnd.cups-raw` fallback**, and one-click **`Reset`** buffer-clear button.
- **First-Run Printer & Barcode Tag Setup Wizard (Zero Dummy Defaults)**: Auto-searches installed USB/OS printers + TCP:9100 LAN scan + live die-cut liner preview.
- **Real-Time Printer Status Analyzer & Pre-Print Gate**: Live Zebra `~HS`, TSPL `<ESC>!?`, Windows `Get-Printer`, and macOS CUPS `lpstat`/`lpq` status checking before printing.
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
