// Tiny, safe markdown subset: #..#### headings, - lists, 1. lists, **bold**, [links](url), paragraphs.
import { Fragment, type ReactNode } from 'react';

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={m.index}>{m[1]}</strong>);
    else
      out.push(
        <a key={m.index} href={m[3]} target="_blank" rel="noreferrer">
          {m[2]}
        </a>,
      );
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** **bold** and [links](url) inside one line of text. */
export function Inline({ text }: { text: string }) {
  return <>{inline(text)}</>;
}

type Block = { kind: 'ul' | 'ol' | 'p'; lines: string[] } | { kind: 'h'; text: string };

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    const prev = blocks[blocks.length - 1];
    if (!line.trim()) {
      blocks.push({ kind: 'p', lines: [] });
      continue;
    }
    const h = /^#{1,4}\s+(.*)$/.exec(line.trim());
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (h) blocks.push({ kind: 'h', text: h[1] });
    else if (ul) prev && prev.kind === 'ul' ? prev.lines.push(ul[1]) : blocks.push({ kind: 'ul', lines: [ul[1]] });
    else if (ol) prev && prev.kind === 'ol' ? prev.lines.push(ol[1]) : blocks.push({ kind: 'ol', lines: [ol[1]] });
    else prev && prev.kind === 'p' ? prev.lines.push(line) : blocks.push({ kind: 'p', lines: [line] });
  }
  return blocks.filter((b) => b.kind === 'h' || b.lines.length > 0);
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      {parse(text).map((b, i) => {
        if (b.kind === 'h') return <h4 key={i}>{inline(b.text)}</h4>;
        if (b.kind === 'ul' || b.kind === 'ol') {
          const List = b.kind;
          return (
            <List key={i}>
              {b.lines.map((l, j) => (
                <li key={j}>{inline(l)}</li>
              ))}
            </List>
          );
        }
        return (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
