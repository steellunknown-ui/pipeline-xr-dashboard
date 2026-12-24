import mammoth from "mammoth";
import { extractText } from "unpdf";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_TEXT_CHARS = 18000;

export interface ParsedDocument {
  fileName: string;
  fileType: string;
  charCount: number;
  truncated: boolean;
  summaryMeta?: string;
  text: string;
}

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "csv",
  "tsv",
  "json",
  "log",
  "env",
  "yaml",
  "yml",
  "toml",
  "xml",
  "ts",
  "tsx",
  "js",
  "jsx",
  "sql",
]);

function summarizeCsv(raw: string): string {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return "Empty CSV";
  const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  return `CSV with ${Math.max(0, lines.length - 1)} data rows and columns: [${headers.join(", ")}]`;
}

export async function parseUploadedDocument(file: File): Promise<ParsedDocument> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`File "${file.name}" exceeds the 10MB limit.`);
  }

  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  let extracted = "";
  let summaryMeta: string | undefined;

  if (ext === "pdf") {
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    extracted = Array.isArray(result.text) ? result.text.join("\n") : String(result.text || "");
    summaryMeta = `PDF (${result.totalPages ?? "?"} pages)`;
  } else if (ext === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    extracted = result.value || "";
    summaryMeta = "Word Document (.docx)";
  } else if (ext === "doc") {
    // Legacy binary .doc fallback: extract printable ASCII/UTF-8 runs
    extracted = buffer.toString("utf8").replace(/[^\x20-\x7E\r\n\t]/g, " ").replace(/\s{3,}/g, "\n");
    summaryMeta = "Legacy Word Document (.doc, best-effort text extraction)";
  } else if (TEXT_EXTENSIONS.has(ext) || file.type.startsWith("text/") || file.name.startsWith(".env")) {
    extracted = buffer.toString("utf8");
    if (ext === "csv") {
      summaryMeta = summarizeCsv(extracted);
    } else if (file.name.startsWith(".env") || ext === "env") {
      summaryMeta = "Environment file (.env)";
    } else {
      summaryMeta = `${ext.toUpperCase() || "TEXT"} file`;
    }
  } else {
    throw new Error(
      `Unsupported file type ".${ext}". Supported formats: CSV, PDF, DOCX, TXT, MD, LOG, JSON, .env.`
    );
  }

  const clean = extracted.trim();
  const truncated = clean.length > MAX_TEXT_CHARS;
  const text = truncated ? clean.slice(0, MAX_TEXT_CHARS) + "\n\n[...truncated for context window...]" : clean;

  return {
    fileName: file.name,
    fileType: ext || "text",
    charCount: clean.length,
    truncated,
    summaryMeta,
    text,
  };
}
