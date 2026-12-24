export interface ParsedEnvVar {
  key: string;
  value: string;
}

function unquote(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitCsvLine(line: string): string[] {
  const cols: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cols.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cols.push(current.trim());
  return cols;
}

/**
 * Parses raw .env / .txt blocks or .csv content into deduplicated KEY/VALUE pairs.
 */
export function parseEnvText(raw: string, fileName?: string): ParsedEnvVar[] {
  const trimmedAll = raw.trim();
  if (!trimmedAll) return [];

  const isCsv =
    fileName?.toLowerCase().endsWith(".csv") ||
    (!trimmedAll.includes("=") && trimmedAll.includes(","));

  const map = new Map<string, string>();
  const lines = trimmedAll.split(/\r?\n/);

  if (isCsv) {
    lines.forEach((line, idx) => {
      const clean = line.trim();
      if (!clean || clean.startsWith("#")) return;
      const cols = splitCsvLine(clean);
      if (cols.length < 2) return;
      const key = unquote(cols[0]).replace(/^export\s+/i, "").trim();
      const val = unquote(cols[1]);
      // Skip header row like "key,value" or "name,value"
      if (idx === 0 && /^(key|name|variable|env_key)$/i.test(key) && /^(value|val|secret)$/i.test(val)) {
        return;
      }
      if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
        map.set(key, val);
      }
    });
  } else {
    for (const line of lines) {
      const clean = line.trim();
      if (!clean || clean.startsWith("#")) continue;
      const withoutExport = clean.replace(/^export\s+/i, "");
      const eqIdx = withoutExport.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = withoutExport.slice(0, eqIdx).trim();
      const value = unquote(withoutExport.slice(eqIdx + 1));
      if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(key)) {
        map.set(key, value);
      }
    }
  }

  return Array.from(map.entries()).map(([key, value]) => ({ key, value }));
}
