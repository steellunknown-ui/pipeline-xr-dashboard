export function applyFixToContent(
  originalContent: string,
  fixData: { oldCode?: string; newCode?: string; lineStart?: number; lineEnd?: number }
): string {
  const newCode = fixData.newCode ?? "";
  const oldCode = fixData.oldCode ?? "";

  if (oldCode && originalContent.includes(oldCode)) {
    return originalContent.replace(oldCode, newCode);
  }

  // Normalize CRLF vs LF before trying exact match
  const normOrig = originalContent.replace(/\r\n/g, "\n");
  const normOld = oldCode.replace(/\r\n/g, "\n");
  if (normOld && normOrig.includes(normOld)) {
    return normOrig.replace(normOld, newCode.replace(/\r\n/g, "\n"));
  }

  // Indentation / trailing-whitespace-tolerant line-block match
  const origLines = normOrig.split("\n");
  const oldLines = normOld.split("\n").map((l) => l.trim()).filter((l, i, arr) => {
    // Keep non-empty lines when trimming leading/trailing blank lines
    if (l.length > 0) return true;
    return i > 0 && i < arr.length - 1;
  });

  if (oldLines.length >= 1) {
    for (let i = 0; i <= origLines.length - oldLines.length; i++) {
      let matched = true;
      let origIdx = i;
      for (let j = 0; j < oldLines.length; j++) {
        while (origIdx < origLines.length && origLines[origIdx].trim() === "" && oldLines[j] !== "") {
          origIdx++;
        }
        if (origIdx >= origLines.length || origLines[origIdx].trim() !== oldLines[j]) {
          matched = false;
          break;
        }
        origIdx++;
      }
      if (matched) {
        const before = origLines.slice(0, i);
        const after = origLines.slice(origIdx);
        return [...before, newCode.replace(/\r\n/g, "\n"), ...after].join("\n");
      }
    }
  }

  // Guard: if newCode is a full-file replacement (starts with imports/directives and contains exports),
  // do NOT splice it into line 1..1 above the old file body (which duplicates exports).
  const normNew = newCode.replace(/\r\n/g, "\n").trim();
  const looksLikeFullFile =
    origLines.length > 10 &&
    (/^['"]use (client|server)['"]|^import\s/m.test(normNew)) &&
    /export\s+(default|async\s+function|function|const)/.test(normNew) &&
    (fixData.lineStart ?? 1) <= 2 &&
    (fixData.lineEnd ?? 1) <= 3;

  if (looksLikeFullFile) {
    return newCode.replace(/\r\n/g, "\n");
  }

  // Fallback: replace specific 1-based line range
  const start = Math.max(0, (fixData.lineStart || 1) - 1);
  const end = Math.min(origLines.length, Math.max(start + 1, fixData.lineEnd || start + 1));

  const before = origLines.slice(0, start);
  const after = origLines.slice(end);
  return [...before, newCode.replace(/\r\n/g, "\n"), ...after].join("\n");
}
