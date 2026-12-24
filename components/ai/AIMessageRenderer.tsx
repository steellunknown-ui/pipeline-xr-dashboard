"use client";

import { useState } from "react";
import { Check, Copy, Terminal, Code2 } from "lucide-react";
import {
  isShellLanguage,
  parseInlineTokens,
  parseMessageBlocks,
  type InlineToken,
  type MessageBlock,
} from "@/lib/ai-message-parser";
import { cn } from "@/lib/utils";

interface AIMessageRendererProps {
  content: string;
  className?: string;
}

function CopyCodeCard({
  language,
  code,
  copyText,
}: {
  language: string;
  code: string;
  copyText: string;
}) {
  const [copied, setCopied] = useState(false);
  const isShell = isShellLanguage(language);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      const textarea = document.createElement("textarea");
      textarea.value = copyText;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <div className="my-2.5 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-sm">
      <div className="flex items-center justify-between border-b border-zinc-800/90 bg-zinc-900/90 px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-zinc-400">
          {isShell ? (
            <Terminal className="h-3 w-3 text-emerald-400" />
          ) : (
            <Code2 className="h-3 w-3 text-sky-400" />
          )}
          <span className="uppercase">{language}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className={cn(
            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
            copied
              ? "bg-emerald-500/15 text-emerald-300"
              : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
          )}
          aria-label={`Copy ${language} snippet`}
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto px-3.5 py-2.5 text-[12px] leading-relaxed font-mono text-zinc-100">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function InlineCodePill({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      // Ignore silent clipboard failure on inline pill click
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Click to copy"
      className={cn(
        "inline-flex items-center rounded-md border px-1.5 py-[1px] font-mono text-[11.5px] leading-snug break-all text-left transition-colors align-baseline",
        copied
          ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
          : "border-zinc-200 bg-zinc-100 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-200/80 dark:border-zinc-700/80 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
      )}
    >
      {copied ? "copied" : value}
    </button>
  );
}

function renderInlineTokens(tokens: InlineToken[], keyPrefix: string) {
  return tokens.map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case "bold":
        return (
          <strong key={key} className="font-semibold text-zinc-950 dark:text-white">
            {token.value}
          </strong>
        );
      case "italic":
        return (
          <em key={key} className="italic">
            {token.value}
          </em>
        );
      case "strike":
        return (
          <span key={key} className="line-through opacity-75">
            {token.value}
          </span>
        );
      case "code":
        return <InlineCodePill key={key} value={token.value} />;
      case "link":
        return (
          <a
            key={key}
            href={token.href}
            target={token.href.startsWith("http") ? "_blank" : undefined}
            rel={token.href.startsWith("http") ? "noopener noreferrer" : undefined}
            className="font-medium text-blue-600 underline decoration-blue-600/30 underline-offset-2 hover:decoration-blue-600 dark:text-sky-400 dark:decoration-sky-400/30"
          >
            {token.label}
          </a>
        );
      default:
        return <span key={key}>{token.value}</span>;
    }
  });
}

function renderLinesWithBreaks(text: string, keyPrefix: string) {
  const lines = text.split("\n");
  return lines.map((line, idx) => (
    <span key={`${keyPrefix}-l-${idx}`}>
      {idx > 0 && <br />}
      {renderInlineTokens(parseInlineTokens(line), `${keyPrefix}-t-${idx}`)}
    </span>
  ));
}

function renderBlock(block: MessageBlock, index: number) {
  const key = `blk-${index}`;

  switch (block.type) {
    case "code":
      return (
        <CopyCodeCard
          key={key}
          language={block.language}
          code={block.code}
          copyText={block.copyText}
        />
      );

    case "heading": {
      const headingClass =
        block.level === 1
          ? "text-[14.5px] font-bold tracking-tight text-zinc-950 dark:text-white mt-3 first:mt-0 mb-1"
          : block.level === 2
          ? "text-[13.5px] font-bold tracking-tight text-zinc-950 dark:text-white mt-3 first:mt-0 mb-1"
          : "text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 mt-2.5 first:mt-0 mb-1";
      return (
        <div key={key} className={headingClass}>
          {renderInlineTokens(parseInlineTokens(block.text), key)}
        </div>
      );
    }

    case "paragraph":
      return (
        <p key={key} className="text-[13px] leading-[1.6] text-zinc-700 dark:text-zinc-200 break-words">
          {renderLinesWithBreaks(block.text, key)}
        </p>
      );

    case "blockquote":
      return (
        <blockquote
          key={key}
          className="my-1.5 border-l-2 border-zinc-300 pl-3 text-[12.5px] leading-relaxed text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
        >
          {renderLinesWithBreaks(block.text, key)}
        </blockquote>
      );

    case "hr":
      return <hr key={key} className="my-2.5 border-zinc-200 dark:border-zinc-800" />;

    case "list":
      return (
        <ul key={key} className="space-y-1.5 text-[13px] leading-[1.55] text-zinc-700 dark:text-zinc-200">
          {block.items.map((item, idx) => {
            const isNested = item.indent > 0;
            const showNumber = block.ordered && !isNested && item.marker && /^\d+\.$/.test(item.marker);
            return (
              <li
                key={`${key}-i-${idx}`}
                className={cn(
                  "flex items-start gap-2",
                  item.indent === 1 && "pl-4",
                  item.indent >= 2 && "pl-8"
                )}
              >
                {showNumber ? (
                  <span className="mt-[2px] flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-zinc-900 px-1 text-[10px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                    {item.marker?.replace(".", "")}
                  </span>
                ) : (
                  <span
                    className={cn(
                      "mt-[8px] shrink-0 rounded-full",
                      isNested
                        ? "h-1 w-1 border border-zinc-400 dark:border-zinc-500"
                        : "h-1.5 w-1.5 bg-zinc-500 dark:bg-zinc-400"
                    )}
                  />
                )}
                <div className="min-w-0 flex-1 break-words">
                  {renderInlineTokens(parseInlineTokens(item.text), `${key}-i-${idx}`)}
                </div>
              </li>
            );
          })}
        </ul>
      );

    case "table":
      return (
        <div
          key={key}
          className="my-2 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800"
        >
          <table className="w-full border-collapse text-left text-[12px]">
            <thead className="bg-zinc-100 dark:bg-zinc-800/80">
              <tr>
                {block.headers.map((header, idx) => (
                  <th
                    key={`${key}-h-${idx}`}
                    className="whitespace-nowrap border-b border-zinc-200 px-2.5 py-1.5 font-semibold text-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                  >
                    {renderInlineTokens(parseInlineTokens(header), `${key}-h-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, rIdx) => (
                <tr
                  key={`${key}-r-${rIdx}`}
                  className="border-b border-zinc-100 last:border-b-0 dark:border-zinc-800/80"
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={`${key}-c-${rIdx}-${cIdx}`}
                      className="px-2.5 py-1.5 text-zinc-700 dark:text-zinc-300"
                    >
                      {renderInlineTokens(parseInlineTokens(cell), `${key}-c-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

export function AIMessageRenderer({ content, className }: AIMessageRendererProps) {
  const blocks = parseMessageBlocks(content);

  return (
    <div className={cn("space-y-2", className)}>
      {blocks.map((block, index) => renderBlock(block, index))}
    </div>
  );
}
