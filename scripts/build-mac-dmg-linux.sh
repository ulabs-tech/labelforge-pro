#!/usr/bin/env bash
# Builds ad-hoc signed macOS Tagmint.app bundles and genuine Apple HFS+ UDIF
# zlib-compressed .dmg + symlink-preserving .zip archives on Ubuntu Linux.
# Used in CI while GitHub-hosted macOS runners face capacity shortages.
set -euo pipefail

VERSION="${1:-1.0.0}"
ROOT="$(pwd)"
TOOLS_DIR="/tmp/tagmint-mac-tools"
mkdir -p "$TOOLS_DIR"

echo "==> 1. Ensuring HFS+ & archive tools"
if ! command -v mkfs.hfsplus >/dev/null 2>&1 || ! command -v 7z >/dev/null 2>&1 || ! command -v cmake >/dev/null 2>&1; then
  sudo apt-get update -qq
  sudo apt-get install -y -qq hfsprogs 7zip cmake gcc g++ zlib1g-dev libbz2-dev libssl-dev
fi

echo "==> 2. Building mozilla/libdmg-hfsplus (hfsplus + dmg)"
HFSPLUS="$TOOLS_DIR/libdmg-hfsplus/build/hfs/hfsplus"
DMG="$TOOLS_DIR/libdmg-hfsplus/build/dmg/dmg"
if [ ! -x "$HFSPLUS" ] || [ ! -x "$DMG" ]; then
  rm -rf "$TOOLS_DIR/libdmg-hfsplus"
  git clone --depth 1 https://github.com/mozilla/libdmg-hfsplus.git "$TOOLS_DIR/libdmg-hfsplus"
  cmake -S "$TOOLS_DIR/libdmg-hfsplus" -B "$TOOLS_DIR/libdmg-hfsplus/build" >/dev/null
  cmake --build "$TOOLS_DIR/libdmg-hfsplus/build" -j"$(nproc)" --target hfsplus dmg-bin >/dev/null
fi

echo "==> 3. Installing apple-codesign (rcodesign) for arm64/x64 ad-hoc Mach-O signing"
RCODESIGN="$TOOLS_DIR/rcodesign"
if [ ! -x "$RCODESIGN" ]; then
  curl -sL https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/0.29.0/apple-codesign-0.29.0-x86_64-unknown-linux-musl.tar.gz \
    | tar -xz -C "$TOOLS_DIR"
  mv "$TOOLS_DIR/apple-codesign-0.29.0-x86_64-unknown-linux-musl/rcodesign" "$RCODESIGN"
  chmod +x "$RCODESIGN"
fi

echo "==> 4. Building web studio bundle & packaging macOS Tagmint.app bundles (arm64 + x64)"
npm run build
npx electron-builder --mac dir --arm64 --x64 --publish never -c.mac.identity=null

pack_arch() {
  local SRC_DIR="$1"
  local ARCH="$2"
  local APP="$SRC_DIR/Tagmint.app"
  local OUT_DMG="$ROOT/release/Tagmint-${VERSION}-mac-${ARCH}.dmg"
  local OUT_ZIP="$ROOT/release/Tagmint-${VERSION}-mac-${ARCH}.zip"
  local STAGE="$TOOLS_DIR/stage-${ARCH}"
  local RAW_HFS="$TOOLS_DIR/raw-${ARCH}.hfs"

  echo "==> [$ARCH] Ad-hoc signing nested frameworks & Tagmint.app"
  "$RCODESIGN" sign "$APP" >/dev/null

  rm -rf "$STAGE" "$RAW_HFS" "$OUT_DMG" "$OUT_ZIP"
  mkdir -p "$STAGE"
  cp -a "$APP" "$STAGE/Tagmint.app"
  ln -s /Applications "$STAGE/Applications"

  local APP_MB
  APP_MB=$(du -sm "$STAGE" | cut -f1)
  local IMG_MB=$((APP_MB + 70))
  echo "==> [$ARCH] Building HFS+ image (${IMG_MB} MB)"
  truncate -s "${IMG_MB}M" "$RAW_HFS"
  mkfs.hfsplus -v "Tagmint ${VERSION}" "$RAW_HFS" >/dev/null

  "$HFSPLUS" "$RAW_HFS" addall --symlinks clone_link --special-modes no "$STAGE" / >/dev/null

  echo "==> [$ARCH] Compressing UDIF .dmg (zlib)"
  "$DMG" build --compression zlib --level 6 "$RAW_HFS" "$OUT_DMG" >/dev/null

  echo "==> [$ARCH] Verifying .dmg structure"
  7z l "$OUT_DMG" | grep -E "Type = Dmg|Apple_HFS"

  rm -f "$RAW_HFS" "$STAGE/Applications"
  echo "==> [$ARCH] Creating symlink-preserving .zip"
  python3 - "$STAGE" "$OUT_ZIP" <<'PY'
import os, sys, zipfile, stat
stage, out_zip = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for root, dirs, files in os.walk(stage, followlinks=False):
        for d in list(dirs):
            p = os.path.join(root, d)
            if os.path.islink(p):
                arc = os.path.relpath(p, stage)
                zi = zipfile.ZipInfo(arc)
                zi.create_system = 3
                zi.external_attr = (stat.S_IFLNK | 0o777) << 16
                zf.writestr(zi, os.readlink(p))
                dirs.remove(d)
        for f in files:
            p = os.path.join(root, f)
            arc = os.path.relpath(p, stage)
            st = os.lstat(p)
            if stat.S_ISLNK(st.st_mode):
                zi = zipfile.ZipInfo(arc)
                zi.create_system = 3
                zi.external_attr = (stat.S_IFLNK | 0o777) << 16
                zf.writestr(zi, os.readlink(p))
            else:
                zi = zipfile.ZipInfo.from_file(p, arc)
                zi.create_system = 3
                zi.external_attr = (st.st_mode & 0o177777) << 16
                with open(p, 'rb') as fp:
                    zf.writestr(zi, fp.read(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
PY
  rm -rf "$STAGE"
  ls -lh "$OUT_DMG" "$OUT_ZIP"
}

pack_arch "$ROOT/release/mac-arm64" "arm64"
pack_arch "$ROOT/release/mac" "x64"

echo "==> Done! macOS artifacts ready in release/"
ls -lh "$ROOT/release"/Tagmint-"${VERSION}"-mac-*.dmg "$ROOT/release"/Tagmint-"${VERSION}"-mac-*.zip
