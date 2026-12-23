/**
 * Tagmint Unique File Format Engine (.tmint)
 * Portable, versioned, SHA-256 checksum-verified container format storing:
 * - Single template or full multi-tab workspace bundle
 * - Deduplicated embedded image assets (tmint-asset:// references)
 * - Exact printer calibration profile & print settings
 * - Optional linked Excel / CSV batch dataset & preview state
 * Also maintains seamless import compatibility with legacy .lfproj / .json files.
 */

export const TMINT_MAGIC = 'TMINT1';
export const TMINT_FORMAT = 'tagmint-template';
export const TMINT_VERSION = 1;
export const TMINT_EXTENSION = 'tmint';
export const TMINT_ASSET_PREFIX = 'tmint-asset://';

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Compute SHA-256 hex digest using Web Crypto (browser/Electron) or Node crypto.
 */
export async function computeChecksum(text) {
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const bytes = new TextEncoder().encode(text);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  const nodeCrypto = await import('node:crypto');
  return nodeCrypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * Deterministic short hash key for deduplicating base64 image assets.
 */
function quickHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `a${(h >>> 0).toString(16)}_${str.length}`;
}

/**
 * Extract embedded data:image/* URIs into a deduplicated assets dictionary.
 */
function extractAssets(templates) {
  const assets = {};
  const cleaned = templates.map((doc) => {
    const copy = deepClone(doc);
    copy.elements = (copy.elements || []).map((el) => {
      if (el.type === 'image' && typeof el.src === 'string' && el.src.startsWith('data:')) {
        const key = quickHash(el.src);
        assets[key] = el.src;
        return { ...el, src: `${TMINT_ASSET_PREFIX}${key}` };
      }
      return el;
    });
    return copy;
  });
  return { templates: cleaned, assets };
}

/**
 * Rehydrate tmint-asset:// references back into self-contained data URLs.
 */
function rehydrateAssets(templates, assets = {}) {
  return templates.map((doc) => {
    const copy = deepClone(doc);
    copy.elements = (copy.elements || []).map((el) => {
      if (el.type === 'image' && typeof el.src === 'string' && el.src.startsWith(TMINT_ASSET_PREFIX)) {
        const key = el.src.slice(TMINT_ASSET_PREFIX.length);
        if (assets[key]) {
          return { ...el, src: assets[key] };
        }
      }
      return el;
    });
    return copy;
  });
}

/**
 * Pack one or more templates + optional printer/print settings/batch dataset into a .tmint container.
 * Returns { envelope, text, bytes, filename, meta }.
 */
export async function exportTmintPackage({
  templates,
  activeDocId = null,
  bundleType = 'template',
  name = null,
  printSettings = null,
  printerProfile = null,
  dataset = null,
  includePrinter = true,
  includeDataset = true,
  includePrintSettings = true,
  appVersion = '1.0.0'
}) {
  if (!Array.isArray(templates) || templates.length === 0) {
    throw new Error('At least one template is required to export a .tmint file');
  }

  const primary = templates[0];
  const { templates: packedTemplates, assets } = extractAssets(templates);
  const now = new Date().toISOString();

  const payload = {
    templates: packedTemplates,
    activeDocId: activeDocId || primary.id,
    printSettings: includePrintSettings && printSettings ? deepClone(printSettings) : null,
    printerProfile: includePrinter && printerProfile ? deepClone(printerProfile) : null,
    dataset: includeDataset && dataset?.rows?.length ? deepClone(dataset) : null,
    assets
  };

  const canonicalPayload = JSON.stringify(payload);
  const checksum = await computeChecksum(canonicalPayload);
  const displayName = name || (bundleType === 'workspace' ? `Tagmint_Workspace_${packedTemplates.length}_tabs` : primary.name);

  const meta = {
    dimensions: `${primary.width}x${primary.height}mm`,
    columns: Number(primary.columns || 1),
    dpi: Number(printSettings?.dpi || primary.dpi || 203),
    templateCount: packedTemplates.length,
    elementCount: packedTemplates.reduce((acc, t) => acc + (t.elements?.length || 0), 0),
    assetCount: Object.keys(assets).length,
    hasPrinterProfile: Boolean(payload.printerProfile),
    hasDataset: Boolean(payload.dataset),
    rowCount: payload.dataset?.rows?.length || 0
  };

  const envelope = {
    magic: TMINT_MAGIC,
    format: TMINT_FORMAT,
    version: TMINT_VERSION,
    bundleType,
    appVersion,
    name: displayName,
    createdAt: now,
    modifiedAt: now,
    meta,
    checksum,
    payload
  };

  const text = JSON.stringify(envelope, null, 2);
  const safeBase = String(displayName || 'label')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'label';
  const filename = `${safeBase}.${TMINT_EXTENSION}`;

  return {
    envelope,
    text,
    bytes: new TextEncoder().encode(text),
    filename,
    meta
  };
}

/**
 * Parse and verify a .tmint file (or legacy .lfproj / .json template).
 * Returns { ok, formatKind, integrityValid, warning, name, templates, activeDocId, printSettings, printerProfile, dataset, meta, createdAt }.
 */
export async function importTmintPackage(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'File is not valid Tagmint (.tmint) or JSON data.' };
  }

  // Case A: Native .tmint container (TMINT1)
  if (parsed && parsed.magic === TMINT_MAGIC && parsed.payload && Array.isArray(parsed.payload.templates)) {
    const expected = parsed.checksum;
    const actual = await computeChecksum(JSON.stringify(parsed.payload));
    const integrityValid = !expected || expected === actual;
    const warning = integrityValid ? null : 'Checksum mismatch: file may have been edited externally, imported cautiously.';

    const rehydrated = rehydrateAssets(parsed.payload.templates, parsed.payload.assets || {});
    const validTemplates = rehydrated.filter((t) => t && Number(t.width) > 0 && Number(t.height) > 0 && Array.isArray(t.elements));
    if (!validTemplates.length) {
      return { ok: false, error: 'This .tmint file contains no valid label templates.' };
    }

    return {
      ok: true,
      formatKind: 'tmint',
      bundleType: parsed.bundleType || (validTemplates.length > 1 ? 'workspace' : 'template'),
      version: parsed.version || 1,
      integrityValid,
      warning,
      name: parsed.name || validTemplates[0].name || 'Imported Label',
      createdAt: parsed.createdAt || null,
      meta: parsed.meta || {},
      templates: validTemplates,
      activeDocId: parsed.payload.activeDocId || validTemplates[0].id,
      printSettings: parsed.payload.printSettings || null,
      printerProfile: parsed.payload.printerProfile || null,
      dataset: parsed.payload.dataset || null
    };
  }

  // Case B: Legacy .lfproj / raw template JSON
  const doc = parsed?.doc || parsed;
  if (doc && Number(doc.width) > 0 && Number(doc.height) > 0 && Array.isArray(doc.elements)) {
    return {
      ok: true,
      formatKind: 'legacy',
      bundleType: 'template',
      version: 0,
      integrityValid: true,
      warning: null,
      name: doc.name || 'Imported Template',
      createdAt: null,
      meta: { dimensions: `${doc.width}x${doc.height}mm`, columns: doc.columns || 1, templateCount: 1 },
      templates: [doc],
      activeDocId: doc.id || null,
      printSettings: parsed.printSettings || null,
      printerProfile: null,
      dataset: null
    };
  }

  return { ok: false, error: 'Unrecognized template format. Choose a valid .tmint, .lfproj, or .json file.' };
}

/**
 * Convenience trigger to download a .tmint file in browser or save natively in Electron.
 */
export async function saveTmintFile(pkg, desktopBridge = null) {
  if (desktopBridge?.saveTmintFile) {
    return desktopBridge.saveTmintFile(pkg.text, pkg.filename);
  }
  if (desktopBridge?.saveProjectFile) {
    return desktopBridge.saveProjectFile(pkg.text, pkg.filename);
  }
  const blob = new Blob([pkg.bytes], { type: 'application/vnd.tagmint.template+json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = pkg.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { saved: true, filePath: pkg.filename };
}
