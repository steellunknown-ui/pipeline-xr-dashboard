export interface CodeBlock {
  type: "code";
  language: string;
  code: string;
  copyText: string;
}

export interface HeadingBlock {
  type: "heading";
  level: 1 | 2 | 3 | 4;
  text: string;
}

export interface ParagraphBlock {
  type: "paragraph";
  text: string;
}

export interface ListItem {
  text: string;
  indent: number;
  marker?: string;
}

export interface ListBlock {
  type: "list";
  ordered: boolean;
  items: ListItem[];
}

export interface BlockquoteBlock {
  type: "blockquote";
  text: string;
}

export interface TableBlock {
  type: "table";
  headers: string[];
  rows: string[][];
}

export interface DividerBlock {
  type: "hr";
}

export type MessageBlock =
  | CodeBlock
  | HeadingBlock
  | ParagraphBlock
  | ListBlock
  | BlockquoteBlock
  | TableBlock
  | DividerBlock;

export type InlineToken =
  | { type: "text"; value: string }
  | { type: "bold"; value: string }
  | { type: "italic"; value: string }
  | { type: "strike"; value: string }
  | { type: "code"; value: string }
  | { type: "link"; label: string; href: string };

const SHELL_LANGUAGES = new Set([
  "bash",
  "sh",
  "shell",
  "zsh",
  "console",
  "terminal",
  "cmd",
  "powershell",
  "ps1",
  "pwsh",
]);

const LANGUAGE_LABELS: Record<string, string> = {
  bash: "bash",
  sh: "shell",
  shell: "shell",
  zsh: "zsh",
  console: "terminal",
  terminal: "terminal",
  cmd: "cmd",
  powershell: "powershell",
  ps1: "powershell",
  pwsh: "powershell",
  ts: "typescript",
  tsx: "tsx",
  typescript: "typescript",
  js: "javascript",
  jsx: "jsx",
  javascript: "javascript",
  json: "json",
  yml: "yaml",
  yaml: "yaml",
  env: "env",
  dotenv: "env",
  sql: "sql",
  css: "css",
  html: "html",
  md: "markdown",
  markdown: "markdown",
  text: "text",
  txt: "text",
  diff: "diff",
  dockerfile: "dockerfile",
};

export function formatLanguageLabel(lang: string): string {
  const normalized = (lang || "").trim().toLowerCase();
  if (!normalized) return "code";
  return LANGUAGE_LABELS[normalized] || normalized;
}

export function isShellLanguage(lang: string): boolean {
  return SHELL_LANGUAGES.has((lang || "").trim().toLowerCase());
}

/**
 * Normalizes a code/command snippet so pasting it into a terminal or editor
 * does not fail due to stray markdown fences, blank outer lines, smart quotes,
 * or leading shell prompt glyphs (`$ `, `> `).
 */
export function sanitizeCopyCode(rawCode: string, language = ""): string {
  let text = (rawCode || "").replace(/\r\n/g, "\n").replace(/\u00a0/g, " ");

  // Drop accidental outer wrapping backticks/fences inside malformed replies
  const lines = text.split("\n");
  while (lines.length > 0 && lines[0].trim() === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1].trim() === "") lines.pop();

  if (isShellLanguage(language)) {
    const cleaned = lines.map((line) => {
      // Strip leading "$ " prompt (only when not a PowerShell variable like "$env:FOO")
      if (/^\s*\$\s+/.test(line)) {
        return line.replace(/^\s*\$\s+/, "");
      }
      // Strip leading "> " console prompt when followed by a command (not redirection)
      if (/^\s*>\s+(?=[A-Za-z./~-])/.test(line)) {
        return line.replace(/^\s*>\s+/, "");
      }
      return line;
    });
    return cleaned.join("\n").trimEnd();
  }

  return lines.join("\n").trimEnd();
}

/**
 * Converts a markdown URL into a safe href, rejecting javascript:/data:/vbscript:.
 */
export function getSafeHref(rawUrl: string): string | null {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strips raw Markdown syntax into clean readable plain text when the user copies
 * an entire AI response card.
 */
export function stripMarkdownForCopy(markdown: string): string {
  const blocks = parseMessageBlocks(markdown);
  const parts: string[] = [];

  for (const block of blocks) {
    if (block.type === "code") {
      parts.push(block.copyText);
    } else if (block.type === "heading") {
      parts.push(stripInlineMarkdown(block.text));
    } else if (block.type === "paragraph" || block.type === "blockquote") {
      parts.push(stripInlineMarkdown(block.text));
    } else if (block.type === "list") {
      const listText = block.items
        .map((item, idx) => {
          const pad = "  ".repeat(item.indent);
          const prefix = block.ordered ? `${item.marker || `${idx + 1}.`} ` : "- ";
          return `${pad}${prefix}${stripInlineMarkdown(item.text)}`;
        })
        .join("\n");
      parts.push(listText);
    } else if (block.type === "table") {
      const headerLine = block.headers.map(stripInlineMarkdown).join("\t");
      const rowLines = block.rows.map((r) => r.map(stripInlineMarkdown).join("\t"));
      parts.push([headerLine, ...rowLines].join("\n"));
    }
  }

  return parts.join("\n\n").trim();
}

function stripInlineMarkdown(input: string): string {
  return parseInlineTokens(input)
    .map((tok) => {
      if (tok.type === "link") return tok.label;
      return tok.value;
    })
    .join("");
}

/**
 * Parses inline Markdown (`**bold**`, `*italic*`, `` `code` ``, `~~strike~~`, `[label](url)`).
 * Returns structured tokens with zero HTML injection risk.
 */
export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  if (!text) return tokens;

  const pattern =
    /(`[^`\n]+`)|(\[([^\]\n]+)\]\(([^)\s]+)\))|(\*\*([^*\n]+)\*\*)|(~~([^~\n]+)~~)|(\*([^*\n]+)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }

    if (match[1]) {
      tokens.push({ type: "code", value: match[1].slice(1, -1) });
    } else if (match[2]) {
      const safe = getSafeHref(match[4]);
      if (safe) {
        tokens.push({ type: "link", label: match[3], href: safe });
      } else {
        tokens.push({ type: "text", value: match[3] });
      }
    } else if (match[5]) {
      tokens.push({ type: "bold", value: match[6] });
    } else if (match[7]) {
      tokens.push({ type: "strike", value: match[8] });
    } else if (match[9]) {
      tokens.push({ type: "italic", value: match[10] });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: "text", value: text.slice(lastIndex) });
  }

  return tokens;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(trimmed) && trimmed.includes("-");
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
  return trimmed.split("|").map((cell) => cell.trim());
}

function isListLine(line: string): { ordered: boolean; indent: number; marker: string; text: string } | null {
  const unordered = line.match(/^(\s*)([-*+•])\s+(.*)$/);
  if (unordered) {
    const spaces = unordered[1].replace(/\t/g, "  ").length;
    return {
      ordered: false,
      indent: Math.min(2, Math.floor(spaces / 2)),
      marker: unordered[2],
      text: unordered[3],
    };
  }
  const ordered = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
  if (ordered) {
    const spaces = ordered[1].replace(/\t/g, "  ").length;
    return {
      ordered: true,
      indent: Math.min(2, Math.floor(spaces / 2)),
      marker: ordered[2],
      text: ordered[3],
    };
  }
  return null;
}

/**
 * Parses a full AI response string into clean typed blocks ready for JSX rendering.
 */
export function parseMessageBlocks(content: string): MessageBlock[] {
  const normalized = (content || "").replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const blocks: MessageBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block (```lang ... ```)
    const fenceMatch = trimmed.match(/^```([\w.+-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) {
        i++;
      }
      const rawCode = codeLines.join("\n");
      const copyText = sanitizeCopyCode(rawCode, lang);
      blocks.push({
        type: "code",
        language: formatLanguageLabel(lang),
        code: copyText || rawCode.trimEnd(),
        copyText: copyText || rawCode.trimEnd(),
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i++;
      continue;
    }

    // Heading (#, ##, ###, ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({
        type: "heading",
        level,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: "table", headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ type: "blockquote", text: quoteLines.join("\n") });
      continue;
    }

    // Lists (handles nested bullet lines under ordered items cleanly!)
    const firstList = isListLine(line);
    if (firstList) {
      const listItems: ListItem[] = [
        {
          text: firstList.text,
          indent: firstList.indent,
          marker: firstList.marker,
        },
      ];
      i++;

      while (i < lines.length) {
        const nextLine = lines[i];
        if (!nextLine.trim()) break;
        const nextList = isListLine(nextLine);
        if (!nextList) break;

        // If switching top-level ordered/unordered style, start a new list block
        if (nextList.indent === 0 && nextList.ordered !== firstList.ordered) {
          break;
        }
        listItems.push({
          text: nextList.text,
          indent:
            nextList.indent > 0
              ? nextList.indent
              : nextList.ordered !== firstList.ordered
              ? 1
              : 0,
          marker: nextList.marker,
        });
        i++;
      }

      blocks.push({
        type: "list",
        ordered: firstList.ordered,
        items: listItems,
      });
      continue;
    }

    // Paragraph (coalesce consecutive plain text lines)
    const paraLines: string[] = [line.trimEnd()];
    i++;
    while (i < lines.length) {
      const next = lines[i];
      const nextTrim = next.trim();
      if (
        !nextTrim ||
        nextTrim.startsWith("```") ||
        /^#{1,4}\s+/.test(nextTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrim) ||
        nextTrim.startsWith(">") ||
        Boolean(isListLine(next)) ||
        (nextTrim.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next.trimEnd());
      i++;
    }
    blocks.push({ type: "paragraph", text: paraLines.join("\n") });
  }

  return blocks;
}
