const ANSI_STRIP = /\x1B\[[0-9;]*[A-Za-z]/g;
const ERROR_LINE_PATTERN =
  /(^error:|build error|turbopack build failed|failed to compile|type error|syntaxerror|defined multiple times|cannot find module|module not found|err!|exited with 1|\bfailed\b)/i;

export interface CopyableLogEntry {
  text: string;
  level?: string;
}

export function isErrorLogLine(entry: CopyableLogEntry): boolean {
  if (entry.level === "error") return true;
  const clean = entry.text.replace(ANSI_STRIP, "");
  return ERROR_LINE_PATTERN.test(clean);
}

export function formatLogsForCopy(
  entries: CopyableLogEntry[],
  errorsOnly = false
): { formatted: string; count: number; totalCount: number } {
  const indexed = entries.map((entry, idx) => ({
    lineNo: idx + 1,
    entry,
    cleanText: entry.text.replace(ANSI_STRIP, ""),
  }));

  const target = errorsOnly ? indexed.filter((item) => isErrorLogLine(item.entry)) : indexed;
  const padWidth = Math.max(3, String(entries.length).length);
  const formatted = target
    .map((item) => `L${String(item.lineNo).padStart(padWidth, "0")} | ${item.cleanText}`)
    .join("\n");

  return {
    formatted,
    count: target.length,
    totalCount: entries.length,
  };
}
