// Minimal RFC 4180 CSV reader/writer with spreadsheet formula-injection protection.

const FORMULA_START = /^[=+\-@\t\r]/;

function escapeCell(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  // Prevent Excel from evaluating cells such as "=HYPERLINK(...)"
  if (FORMULA_START.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s) || s.startsWith("'")) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** columns: [{ key, header }] */
export function toCsv(rows, columns) {
  const lines = [columns.map((c) => escapeCell(c.header)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => escapeCell(row[c.key])).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

/** Returns an array of records, each an array of cell strings, plus the line number of each record. */
export function parseCsv(text) {
  const src = String(text).replace(/^﻿/, '');
  const records = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      records.push({ cells: row, line: rowLine });
      row = [];
      cell = '';
      line++;
      rowLine = line;
    } else cell += ch;
  }
  if (inQuotes) throw new Error(`Unclosed quote starting near line ${rowLine}`);
  if (cell !== '' || row.length) {
    row.push(cell);
    records.push({ cells: row, line: rowLine });
  }
  // Drop completely empty lines
  return records.filter((r) => r.cells.some((c) => c.trim() !== ''));
}

/** Parses CSV with a header row into objects keyed by lower-cased header names. */
export function parseCsvObjects(text) {
  const records = parseCsv(text);
  if (!records.length) return { headers: [], rows: [] };
  const headers = records[0].cells.map((h) => h.trim().toLowerCase());
  const rows = records.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      let v = (r.cells[i] ?? '').trim();
      // Undo the formula-injection guard added by toCsv
      if (v.startsWith("'") && FORMULA_START.test(v.slice(1))) v = v.slice(1);
      obj[h] = v;
    });
    return { line: r.line, data: obj };
  });
  return { headers, rows };
}
