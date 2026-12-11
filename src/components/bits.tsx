import type { ReactNode } from 'react';
import type { Source } from '../types';

export function Sources({ sources, verifiedAt }: { sources: Source[]; verifiedAt?: string }) {
  if (sources.length === 0 && !verifiedAt) return null;
  return (
    <div className="sources">
      <span className="sources-h">来源{verifiedAt ? ` · 核实于 ${verifiedAt}` : ''}</span>
      <ul>
        {sources.map((s, i) => (
          <li key={i}>
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Chip({ children, tone }: { children: ReactNode; tone?: 'blaze' | 'ink' | 'muted' | 'stop' }) {
  return <span className={`chip ${tone ?? ''}`}>{children}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <div>{children}</div>}
    </div>
  );
}
