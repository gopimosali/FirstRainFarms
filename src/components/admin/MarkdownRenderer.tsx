import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import React from 'react';
import {
  type GuideDocEntry,
  resolveGuideLink,
  slugifyHeading,
} from '@/lib/docs/registry';

interface MarkdownRendererProps {
  markdown: string;
  currentEntry: GuideDocEntry;
}

type Block =
  | { type: 'heading'; level: number; text: string; id: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; lang: string; code: string }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'hr' }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'table'; headers: string[]; alignments: Array<'left' | 'center' | 'right'>; rows: string[][] };

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells: string[] = [];
  let current = '';
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]!;
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
    } else if (ch === '|' && !inCode) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c.trim()));
}

function parseAlignments(line: string): Array<'left' | 'center' | 'right'> {
  return splitTableRow(line).map((cell) => {
    const c = cell.trim();
    if (c.startsWith(':') && c.endsWith(':')) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.split(/\r?\n/);
  const blocks: Block[] = [];
  const usedIds = new Map<string, number>();

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i]!.trim().startsWith('```')) {
        codeLines.push(lines[i]!);
        i += 1;
      }
      i += 1; // skip closing fence
      blocks.push({ type: 'code', lang, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]!.length;
      const text = headingMatch[2]!.trim();
      const baseId = slugifyHeading(text);
      const seen = usedIds.get(baseId) ?? 0;
      usedIds.set(baseId, seen + 1);
      blocks.push({
        type: 'heading',
        level,
        text,
        id: seen === 0 ? baseId : `${baseId}-${seen + 1}`,
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i]!.trim().startsWith('>')) {
        quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1]!)
    ) {
      const headers = splitTableRow(trimmed);
      const alignments = parseAlignments(lines[i + 1]!);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.trim().includes('|') && lines[i]!.trim() !== '') {
        rows.push(splitTableRow(lines[i]!));
        i += 1;
      }
      blocks.push({ type: 'table', headers, alignments, rows });
      continue;
    }

    // Unordered or Ordered List
    const unorderedMatch = /^[-*]\s+(.+)$/.exec(trimmed);
    const orderedMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (unorderedMatch || orderedMatch) {
      const ordered = Boolean(orderedMatch);
      const items: string[] = [];
      while (i < lines.length) {
        const currentRaw = lines[i]!;
        const currentTrimmed = currentRaw.trim();
        if (!currentTrimmed) break;
        const nextMatch = ordered
          ? /^\d+\.\s+(.+)$/.exec(currentTrimmed)
          : /^[-*]\s+(.+)$/.exec(currentTrimmed);
        if (nextMatch) {
          items.push(nextMatch[1]!);
          i += 1;
        } else if (/^\s{2,}/.test(currentRaw) && items.length > 0) {
          // Indented continuation or nested sub-bullet
          const subClean = currentTrimmed.replace(/^([-*]|\d+\.)\s+/, '• ');
          items[items.length - 1] = `${items[items.length - 1]}\n${subClean}`;
          i += 1;
        } else {
          break;
        }
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i]!.trim();
      if (
        !next ||
        next.startsWith('#') ||
        next.startsWith('```') ||
        next.startsWith('>') ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^[-*]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        (next.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]!))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

function renderInline(
  text: string,
  currentEntry: GuideDocEntry,
  keyPrefix: string,
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // Matches: [label](href) | `code` | **bold** | *italic*
  const tokenRe = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[1] !== undefined && match[2] !== undefined) {
      const label = match[1];
      const resolved = resolveGuideLink(match[2], currentEntry);
      if (resolved.type === 'internal') {
        nodes.push(
          <Link
            key={`${keyPrefix}-l-${idx}`}
            href={resolved.href}
            className="font-semibold text-frf-terracotta underline decoration-frf-terracotta/40 underline-offset-2 hover:text-frf-forest hover:decoration-frf-forest"
          >
            {renderInline(label, currentEntry, `${keyPrefix}-li-${idx}`)}
          </Link>,
        );
      } else if (resolved.type === 'external') {
        nodes.push(
          <a
            key={`${keyPrefix}-e-${idx}`}
            href={resolved.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 font-semibold text-frf-terracotta underline decoration-frf-terracotta/40 underline-offset-2 hover:text-frf-forest"
          >
            {renderInline(label, currentEntry, `${keyPrefix}-ei-${idx}`)}
            <ExternalLink className="inline h-3 w-3" />
          </a>,
        );
      } else {
        nodes.push(
          <code
            key={`${keyPrefix}-r-${idx}`}
            className="rounded bg-frf-cream px-1.5 py-0.5 font-mono text-[11px] font-semibold text-frf-forest"
            title={resolved.label}
          >
            {label.replace(/`/g, '')}
          </code>,
        );
      }
    } else if (match[3] !== undefined) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-frf-cream/90 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-frf-forest"
        >
          {match[3]}
        </code>,
      );
    } else if (match[4] !== undefined) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx}`} className="font-bold text-frf-forest">
          {renderInline(match[4], currentEntry, `${keyPrefix}-bi-${idx}`)}
        </strong>,
      );
    } else if (match[5] !== undefined) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx}`} className="italic text-frf-forest/90">
          {renderInline(match[5], currentEntry, `${keyPrefix}-ii-${idx}`)}
        </em>,
      );
    }

    lastIndex = tokenRe.lastIndex;
    idx += 1;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function MarkdownRenderer({ markdown, currentEntry }: MarkdownRendererProps) {
  const blocks = parseBlocks(markdown);

  return (
    <article className="space-y-4 text-sm leading-relaxed text-frf-forest/85">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          if (block.level === 1) {
            return (
              <h1
                key={`h-${idx}`}
                id={block.id}
                className="scroll-mt-20 border-b border-frf-forest/10 pb-3 font-heading text-xl font-bold tracking-tight text-frf-forest sm:text-2xl"
              >
                {renderInline(block.text, currentEntry, `h1-${idx}`)}
              </h1>
            );
          }
          if (block.level === 2) {
            return (
              <h2
                key={`h-${idx}`}
                id={block.id}
                className="scroll-mt-20 border-b border-frf-forest/10 pt-4 pb-1.5 font-heading text-base font-bold text-frf-forest sm:text-lg"
              >
                {renderInline(block.text, currentEntry, `h2-${idx}`)}
              </h2>
            );
          }
          if (block.level === 3) {
            return (
              <h3
                key={`h-${idx}`}
                id={block.id}
                className="scroll-mt-20 pt-2 font-heading text-sm font-bold text-frf-terracotta sm:text-base"
              >
                {renderInline(block.text, currentEntry, `h3-${idx}`)}
              </h3>
            );
          }
          return (
            <h4
              key={`h-${idx}`}
              id={block.id}
              className="scroll-mt-20 pt-1 text-xs font-bold uppercase tracking-wider text-frf-forest/75"
            >
              {renderInline(block.text, currentEntry, `h4-${idx}`)}
            </h4>
          );
        }

        if (block.type === 'hr') {
          return <hr key={`hr-${idx}`} className="my-5 border-frf-forest/10" />;
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={`bq-${idx}`}
              className="space-y-1 rounded-xl border border-frf-terracotta/25 border-l-4 border-l-frf-terracotta bg-frf-cream/55 px-4 py-3 text-xs leading-relaxed text-frf-forest/85 sm:text-[13px]"
            >
              {block.lines.map((line, lIdx) => (
                <p key={`bql-${lIdx}`}>{renderInline(line, currentEntry, `bq-${idx}-${lIdx}`)}</p>
              ))}
            </blockquote>
          );
        }

        if (block.type === 'code') {
          return (
            <div
              key={`code-${idx}`}
              className="overflow-hidden rounded-xl border border-frf-forest/15 bg-frf-forest-deep text-frf-cream"
            >
              {block.lang && (
                <div className="border-b border-white/10 bg-white/5 px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-frf-ochre">
                  {block.lang}
                </div>
              )}
              <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-frf-cream/95">
                <code>{block.code}</code>
              </pre>
            </div>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={`tbl-${idx}`}
              className="overflow-x-auto rounded-xl border border-frf-forest/12 bg-white shadow-2xs"
            >
              <table className="w-full text-left text-xs">
                <thead className="border-b border-frf-forest/10 bg-frf-cream/65 text-[11px] font-bold uppercase tracking-wide text-frf-forest/75">
                  <tr>
                    {block.headers.map((h, hIdx) => (
                      <th
                        key={`th-${hIdx}`}
                        className={`px-3.5 py-2.5 ${
                          block.alignments[hIdx] === 'center'
                            ? 'text-center'
                            : block.alignments[hIdx] === 'right'
                              ? 'text-right'
                              : 'text-left'
                        }`}
                      >
                        {renderInline(h, currentEntry, `th-${idx}-${hIdx}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-frf-forest/8">
                  {block.rows.map((row, rIdx) => (
                    <tr key={`tr-${rIdx}`} className="hover:bg-frf-cream/30">
                      {block.headers.map((_, cIdx) => (
                        <td
                          key={`td-${cIdx}`}
                          className={`px-3.5 py-2.5 align-top leading-relaxed ${
                            block.alignments[cIdx] === 'center'
                              ? 'text-center'
                              : block.alignments[cIdx] === 'right'
                                ? 'text-right'
                                : 'text-left'
                          }`}
                        >
                          {renderInline(row[cIdx] ?? '', currentEntry, `td-${idx}-${rIdx}-${cIdx}`)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'list') {
          const ListTag = block.ordered ? 'ol' : 'ul';
          return (
            <ListTag
              key={`list-${idx}`}
              className={`space-y-1.5 pl-5 text-xs leading-relaxed sm:text-[13.5px] ${
                block.ordered ? 'list-decimal' : 'list-disc'
              } marker:font-semibold marker:text-frf-terracotta`}
            >
              {block.items.map((item, itemIdx) => {
                const subLines = item.split('\n');
                return (
                  <li key={`li-${itemIdx}`} className="space-y-1">
                    <span>{renderInline(subLines[0] ?? '', currentEntry, `li-${idx}-${itemIdx}`)}</span>
                    {subLines.slice(1).map((sub, sIdx) => (
                      <span
                        key={`sub-${sIdx}`}
                        className="block pl-3 text-frf-forest/75"
                      >
                        {renderInline(sub, currentEntry, `lis-${idx}-${itemIdx}-${sIdx}`)}
                      </span>
                    ))}
                  </li>
                );
              })}
            </ListTag>
          );
        }

        return (
          <p key={`p-${idx}`} className="text-xs leading-relaxed sm:text-[13.5px]">
            {renderInline(block.text, currentEntry, `p-${idx}`)}
          </p>
        );
      })}
    </article>
  );
}
