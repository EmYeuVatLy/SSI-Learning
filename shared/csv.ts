const FORMULA_PREFIX_PATTERN = /^[\t\r ]*[=+\-@]/;

/**
 * Neutralizes CSV/Excel formula injection (=, +, -, @, leading tab/CR)
 * and escapes quotes per RFC 4180.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '""';
  let str = String(value);
  if (FORMULA_PREFIX_PATTERN.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function buildSafeCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(sanitizeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(','));
  // Prepend UTF-8 BOM for proper Vietnamese rendering in Excel
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export interface BulkEnrollParseResult {
  identifiers: string[];
  entries: Array<{ line: number; value: string }>;
  invalidEntries: Array<{ line: number; value: string; reason: string }>;
}

/**
 * Parses multi-line / comma / semicolon separated enrollment identifiers (code or username).
 * Designed for atomic all-or-nothing validation.
 */
export function parseBulkEnrollmentTokens(rawInput: string): BulkEnrollParseResult {
  const lines = rawInput
    .split(/\r?\n/)
    .map((line, index) => ({ lineNumber: index + 1, raw: line.trim() }))
    .filter((entry) => entry.raw.length > 0);

  const identifiers: string[] = [];
  const entries: BulkEnrollParseResult['entries'] = [];
  const invalidEntries: Array<{ line: number; value: string; reason: string }> = [];
  const seen = new Set<string>();

  for (const entry of lines) {
    // Allow comma or semicolon separated columns, take first column as identifier
    const firstCol = entry.raw.split(/[;,\t]/)[0].trim().replace(/^"([^"]*)"$/, '$1');
    if (!firstCol) {
      invalidEntries.push({ line: entry.lineNumber, value: entry.raw, reason: 'Dòng trống mã/tên đăng nhập' });
      continue;
    }
    if (/^(code|ma_nv|username|tai_khoan)$/i.test(firstCol) && entry.lineNumber === 1) {
      // Skip standard CSV header on row 1
      continue;
    }
    if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(firstCol)) {
      invalidEntries.push({
        line: entry.lineNumber,
        value: firstCol,
        reason: 'Ký tự không hợp lệ (chỉ nhận chữ, số, ., _, -, @)',
      });
      continue;
    }
    const normalized = firstCol.toLowerCase();
    if (seen.has(normalized)) {
      invalidEntries.push({
        line: entry.lineNumber,
        value: firstCol,
        reason: 'Trùng lặp trong cùng danh sách import',
      });
      continue;
    }
    seen.add(normalized);
    identifiers.push(normalized);
    entries.push({ line: entry.lineNumber, value: normalized });
  }

  return { identifiers, entries, invalidEntries };
}
