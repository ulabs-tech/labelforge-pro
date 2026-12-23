# LabelForge Pro — macOS & Windows Label Print Studio

Precision, ultra-sharp cross-platform label design & thermal printing software designed for **macOS (Apple Silicon & Intel)** and **Windows (10/11)** — built specifically to eliminate blurry "PDF Beta" printing on Zebra, TSC, TVS, Xprinter, Godex, Honeywell, Sato, Brother, DYMO, Rollo, Munbyn, Epson, and A4/Letter sheet printers.

## Key Capabilities

- **Razor-Sharp Native Printer Engines (Zero Blurry PDF Scaling)**:
  - **ZPL II** (`^XA`/`^GFA` ACS-compressed 1-bit bitmap, `^MD` darkness, `^PR` speed, `^PW`/`^LL`, `^MT`, `^MN`, `^MM`, `^PQ`) — Zebra ZTC, ZD230, ZD421, ZT411, GC420
  - **TSPL / TSPL2** — TSC TE244/TTP-244/TE310, Xprinter XP-420B/365B, TVS LP 46 Neo, Rollo, Munbyn, Gprinter, HPRT, Rugtek
  - **EPL2** — Legacy Zebra LP2844 / TLP2844 / GK420d
  - **EZPL** — Godex G500 / RT700i
  - **ESC/POS** (`GS v 0` raster + cut) — Epson TM, Star, Bixolon, Rongta
  - **SBPL** (Sato), **DPL** (Honeywell / Datamax-O’Neil), **CPCL** (Mobile Bluetooth)
  - **Exact-mm Vector PDF** & **Lossless 1-bit PNG** — Brother QL/TD, DYMO LabelWriter, A4/Letter Avery sticker sheets
- **Print Quality & Sharpness Doctor ("Printed text is fuzzy?")**:
  - Audits DPI match (`152/203/300/305/406/600/1200 DPI`), fractional barcode bar widths, print mode mismatches, micro-text readability, quiet zones, and global dithering.
  - **1-Click Auto-Optimize** snaps barcode bars to exact integer printer dots and applies `Ultra Sharp Threshold` + optional `+1/+2 dot` stroke weight boost.
  - **4× Dot Loupe** magnifier inside Print Preview + live **1-Bit Thermal Preview** toggle on canvas!
  - **Calibration Test Strip** generator for alignment & dead-dot checks.
- **Full Visual Customization & Off-Canvas Scratchpad**:
  - Dynamic `mm` / `in` / `dots` rulers, magnetic snap guides, layout grids, printhead DPI dot grid, multi-document tabs, 80-step Undo/Redo, multi-select marquee, resize & rotate handles, inline double-click text editing, and right-click context menu.
  - **Off-Canvas Parking Zone** — drag alternate tags (`NF C 8A`, `TANGAIL`, `YLW`, `WO`) outside the white label to keep them handy without ever printing them!
  - 1D Barcodes (**Code 128, EAN-13, EAN-8, UPC-A/E, Code 39/93, ITF-14, Codabar, GS1-128, Pharmacode**) & 2D Codes (**QR Code, DataMatrix, PDF417, Aztec**) powered by `bwip-js`.
  - **Thermal Image Dithering** (Ultra Sharp Threshold, Atkinson, Floyd-Steinberg, Ordered Bayer 4×4, Dot Halftone) with contrast/brightness/threshold sliders.
  - Built-in vector retail/care symbols (Fragile, Keep Dry, This Side Up, Veg/Non-Veg, ₹ INR, Recycle, CE, Wash 30°, No Bleach, Quality OK).
  - **Dynamic Date, Expiry Offsets & Auto-Incrementing Serial Counters**.
  - **Multi-Column Roll & A4/Letter Sheet Layouts** with skip-used-slots support for partially used rolls.
- **Excel / CSV Batch Printing**:
  - Import `.xlsx`, `.xls`, `.csv`, `.tsv`, or paste straight from Excel/Google Sheets, bind `{{COLUMNS}}`, step live rows on canvas, and batch-print entire sheets.
- **Preloaded Template Gallery**:
  - Default active template: **PBMC NEW L (50 × 25 mm, 2-up, 3 mm gap)**
  - Plus Retail MRP 38×25, 4×6" Shipping, Jewellery 55×12, Food & Expiry 75×50, Pharmacy Rx 50×30, Asset QR 40×20, Warehouse 100×100, and A4 24-Up.

## Running Locally & Building Mac / Windows Installers

### 1. Run in Browser / Dev Preview
```bash
npm install
npm run dev
```

### 2. Run as Desktop App (macOS & Windows)
```bash
npm run electron:dev
```
Native desktop builds connect directly to:
- **macOS / Linux**: CUPS raw pass-through (`lp -d <printer> -o raw`)
- **Windows**: WinSpool `RAW` P/Invoke (zero native C++ addon builds required)
- **Network LAN Printers**: Direct TCP socket on port `9100`

### 3. Build Installers
- **macOS Universal (`.dmg` + `.zip` for Apple Silicon & Intel)**:
  ```bash
  npm run build:mac
  ```
- **Windows (`.exe` NSIS Installer + Portable)**:
  ```bash
  npm run build:win
  ```
- **Automated Cloud Builds**: Push a `v*` git tag (or trigger manually) using the included `.github/workflows/build-desktop.yml` workflow to produce macOS `.dmg` and Windows `.exe` artifacts automatically!

## Engine Self-Test
```bash
npm run test:engine
```
