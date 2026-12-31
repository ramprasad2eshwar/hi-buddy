import type { ReactNode } from 'react';

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-ink">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith('`') && tok.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 rounded bg-surface-muted border border-borderc font-mono text-[11px] text-brand"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}

/**
 * Lightweight, safe React Markdown renderer (no dangerouslySetInnerHTML).
 */
export function MarkdownPreview({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let listBuf: { indent: number; text: string }[] = [];

  const flushList = (keyPrefix: string) => {
    if (!listBuf.length) return;
    nodes.push(
      <ul key={keyPrefix} className="space-y-1 my-2 pl-4 list-disc text-xs text-ink-secondary">
        {listBuf.map((item, idx) => (
          <li key={idx} className={item.indent >= 2 ? 'ml-4 list-[circle]' : ''}>
            {renderInline(item.text)}
          </li>
        ))}
      </ul>,
    );
    listBuf = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(`list-${idx}`);
      return;
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const indent = rawLine.search(/\S/);
      listBuf.push({ indent, text: trimmed.slice(2) });
      return;
    }
    flushList(`list-${idx}`);
    if (trimmed.startsWith('### ')) {
      nodes.push(
        <h4 key={idx} className="text-xs font-bold text-ink mt-3 mb-1">
          {renderInline(trimmed.slice(4))}
        </h4>,
      );
    } else if (trimmed.startsWith('## ')) {
      nodes.push(
        <h3 key={idx} className="text-sm font-bold text-ink mt-4 mb-1.5 pb-1 border-b border-borderc">
          {renderInline(trimmed.slice(3))}
        </h3>,
      );
    } else if (trimmed.startsWith('# ')) {
      nodes.push(
        <h2 key={idx} className="text-base font-bold text-ink mb-2">
          {renderInline(trimmed.slice(2))}
        </h2>,
      );
    } else {
      nodes.push(
        <p key={idx} className="text-xs text-ink-secondary leading-relaxed my-1">
          {renderInline(trimmed)}
        </p>,
      );
    }
  });
  flushList('list-end');

  return <div className="space-y-0.5">{nodes}</div>;
}
