import * as XLSX from 'xlsx';
import { detectEmailColumn } from '../shared/recipients.js';

const MAX_ROWS = 50_000;

function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    // Türkçe Windows'tan kaydedilmiş CSV'ler genelde Windows-1254 olur
    return new TextDecoder('windows-1254').decode(buffer);
  }
}

// CSV'nin ayırıcısını ilk satırdan tahmin eder (Türkçe Excel ";" kullanır)
function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || '';
  const counts = [';', ',', '\t', '|'].map((d) => [d, firstLine.split(d).length - 1]);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ',';
}

function readWorkbook(buffer, filename) {
  if (/\.(csv|txt|tsv)$/i.test(filename)) {
    const text = decodeText(buffer).replace(/^﻿/, '');
    return XLSX.read(text, { type: 'string', FS: detectDelimiter(text), raw: true });
  }
  return XLSX.read(buffer, { type: 'buffer', cellDates: true });
}

function uniqueHeaders(raw) {
  const used = new Map();
  return raw.map((h, i) => {
    let name = String(h ?? '').trim() || `Sütun ${i + 1}`;
    const n = used.get(name) || 0;
    used.set(name, n + 1);
    if (n > 0) name = `${name} (${n + 1})`;
    return name;
  });
}

export function parseRecipientFile(buffer, filename, sheetName) {
  let wb;
  try {
    wb = readWorkbook(buffer, filename);
  } catch {
    const err = new Error('Dosya okunamadı. .xlsx, .xls veya .csv olduğundan emin ol.');
    err.status = 400;
    throw err;
  }
  const sheets = wb.SheetNames;
  const sheet = sheetName && sheets.includes(sheetName) ? sheetName : sheets[0];
  const ws = wb.Sheets[sheet];
  const matrix = ws ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false }) : [];

  const headerIdx = matrix.findIndex((row) => row.some((c) => String(c).trim() !== ''));
  if (headerIdx === -1) return { sheets, sheet, columns: [], rows: [], emailColumn: null, truncated: false };

  const width = Math.max(...matrix.slice(headerIdx, headerIdx + 500).map((r) => r.length));
  const headerRow = Array.from({ length: width }, (_, i) => matrix[headerIdx][i] ?? '');
  const columns = uniqueHeaders(headerRow);

  const body = matrix.slice(headerIdx + 1);
  const truncated = body.length > MAX_ROWS;
  const rows = [];
  for (const raw of body.slice(0, MAX_ROWS)) {
    if (!raw.some((c) => String(c).trim() !== '')) continue;
    const obj = {};
    columns.forEach((c, i) => {
      obj[c] = String(raw[i] ?? '').trim();
    });
    rows.push(obj);
  }

  return { sheets, sheet, columns, rows, emailColumn: detectEmailColumn(columns, rows), truncated };
}

export function buildWorkbook(sheetName, rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheetName);
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}
