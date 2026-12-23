/**
 * Variable binding, dynamic date/time, and serial counter resolver.
 * Supports tokens like {{PRODUCT}}, {{MRP}}, {{SERIAL}}, {{DATE:DD/MM/YYYY}}.
 */

export function formatDateToken(dateObj, format = 'DD/MM/YYYY') {
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  const map = {
    YYYY: String(dateObj.getFullYear()),
    YY: String(dateObj.getFullYear()).slice(-2),
    MM: pad(dateObj.getMonth() + 1),
    DD: pad(dateObj.getDate()),
    HH: pad(dateObj.getHours()),
    hh: pad(dateObj.getHours() % 12 || 12),
    mm: pad(dateObj.getMinutes()),
    ss: pad(dateObj.getSeconds()),
    A: dateObj.getHours() >= 12 ? 'PM' : 'AM'
  };
  return format.replace(/YYYY|YY|MM|DD|HH|hh|mm|ss|A/g, (token) => map[token] || token);
}

/**
 * Resolve element dynamic text using optional batch row and serial print index.
 */
export function resolveElementValue(el, { row = null, serialIndex = 0 } = {}) {
  let raw = '';

  if (el.type === 'date') {
    const d = new Date();
    const offsetDays = Number(el.offsetDays || 0);
    const offsetMonths = Number(el.offsetMonths || 0);
    if (offsetMonths) d.setMonth(d.getMonth() + offsetMonths);
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    const prefix = el.prefix || '';
    const suffix = el.suffix || '';
    if (el.subMode === 'serial') {
      const start = Number(el.serialStart ?? 1);
      const step = Number(el.serialStep ?? 1);
      const padLen = Number(el.serialPad ?? 4);
      const num = start + serialIndex * step;
      return `${prefix}${String(num).padStart(padLen, '0')}${suffix}`;
    }
    return `${prefix}${formatDateToken(d, el.dateFormat || 'DD/MM/YYYY')}${suffix}`;
  }

  raw = String(el.data ?? el.text ?? '');

  // If element explicitly binds to a column name, use that column directly when row exists
  if (el.bindColumn && row && Object.prototype.hasOwnProperty.call(row, el.bindColumn)) {
    raw = String(row[el.bindColumn] ?? '');
    if (el.bindPrefix || el.bindSuffix) {
      raw = `${el.bindPrefix || ''}${raw}${el.bindSuffix || ''}`;
    }
    return raw;
  }

  // Inline template interpolation: {{COLUMN_NAME}} and built-in {{SERIAL}}, {{DATE}}, {{TIME}}
  return raw.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (match, expr) => {
    const key = expr.trim();
    if (row && Object.prototype.hasOwnProperty.call(row, key)) {
      return String(row[key] ?? '');
    }
    // Case-insensitive lookup for convenience
    if (row) {
      const lower = key.toLowerCase();
      const found = Object.keys(row).find((k) => k.toLowerCase() === lower);
      if (found) return String(row[found] ?? '');
    }
    if (key.toUpperCase() === 'SERIAL') {
      return String(serialIndex + 1).padStart(4, '0');
    }
    if (key.toUpperCase().startsWith('DATE:')) {
      return formatDateToken(new Date(), key.slice(5).trim());
    }
    if (key.toUpperCase() === 'DATE') {
      return formatDateToken(new Date(), 'DD/MM/YYYY');
    }
    if (key.toUpperCase() === 'TIME') {
      return formatDateToken(new Date(), 'HH:mm');
    }
    return match;
  });
}

/**
 * Simple robust RFC-4180 CSV/TSV parser for direct paste/import without external overhead.
 */
export function parseDelimitedText(text) {
  const clean = text.replace(/^\uFEFF/, '').trim();
  if (!clean) return { columns: [], rows: [] };
  const firstLine = clean.split(/\r?\n/)[0];
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? '\t' : ',';

  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      records.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    records.push(row);
  }

  const nonEmpty = records.filter((r) => r.some((cell) => cell !== ''));
  if (nonEmpty.length === 0) return { columns: [], rows: [] };
  const columns = nonEmpty[0].map((c, idx) => c || `Column_${idx + 1}`);
  const rows = nonEmpty.slice(1).map((r) => {
    const obj = {};
    columns.forEach((col, i) => {
      obj[col] = r[i] ?? '';
    });
    return obj;
  });
  return { columns, rows };
}
