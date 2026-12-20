import { useState } from 'react';
import { accessFor, type ScoredHunt } from '../lib/scoring';
import { accessZh, huntLabel, isLongLabel, num, pct, plainText, scoreColor, weaponZh } from '../lib/format';

type SortKey = 'score' | 'odds' | 'success' | 'quality' | 'quota' | 'applicants' | 'code';
const cols: { key: SortKey; label: string; num?: boolean }[] = [
  { key: 'code', label: '代码 / 名称' },
  { key: 'quota', label: '名额', num: true },
  { key: 'applicants', label: '申请人数', num: true },
  { key: 'odds', label: '你的抽中率', num: true },
  { key: 'success', label: '成功率', num: true },
  { key: 'quality', label: '质量', num: true },
  { key: 'score', label: '综合分', num: true },
];

function val(s: ScoredHunt, k: SortKey): number | string | undefined {
  switch (k) {
    case 'code':
      return s.hunt.huntCode ?? s.hunt.name;
    case 'quota':
      return s.hunt.quota ?? s.draw?.tags;
    case 'applicants':
      return s.draw?.applicants;
    case 'odds':
      return s.raw.odds;
    case 'success':
      return s.metrics.success;
    case 'quality':
      return s.raw.quality;
    case 'score':
      return s.score;
  }
}

export function HuntTable({ rows, selectedId, onSelect }: { rows: ScoredHunt[]; selectedId?: string; onSelect: (id: string) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'score', dir: -1 });
  const sorted = [...rows].sort((a, b) => {
    const va = val(a, sort.key);
    const vb = val(b, sort.key);
    if (va === undefined && vb === undefined) return 0;
    if (va === undefined) return 1; // missing always last
    if (vb === undefined) return -1;
    if (typeof va === 'string' || typeof vb === 'string') return String(va).localeCompare(String(vb), 'en', { numeric: true }) * sort.dir;
    return (va - vb) * sort.dir;
  });

  return (
    <div className="table-wrap">
      <table className="hunts">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.key} className={c.num ? 'n' : undefined} aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
                <button
                  type="button"
                  onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? ((-s.dir) as 1 | -1) : c.key === 'code' ? 1 : -1 }))}
                >
                  {c.label}
                  {sort.key === c.key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => (
            <tr key={s.hunt.id} className={s.hunt.id === selectedId ? 'sel' : undefined} onClick={() => onSelect(s.hunt.id)}>
              <td>
                <button type="button" className="row-btn" onClick={() => onSelect(s.hunt.id)}>
                  <b className={isLongLabel(huntLabel(s.hunt)) ? 'code long' : 'code'}>{huntLabel(s.hunt)}</b>
                  <span>
                    {s.hunt.nameZh ?? s.hunt.name}
                    <small>
                      {weaponZh[s.hunt.weapon]} · {accessZh[accessFor(s.hunt, s.residency)]}
                      {s.hunt.sexZh ? ` · ${plainText(s.hunt.sexZh)}` : ''}
                      {s.hunt.residentOnly ? ' · 仅限居民' : ''}
                      {s.hunt.nonresidentGuideRequired ? ' · 外州须雇向导' : ''}
                      {s.hunt.nonresidentOnly ? ' · 仅限外州' : ''}
                      {s.hunt.privateLandOnly ? ' · 仅私人土地' : ''}
                    </small>
                  </span>
                </button>
              </td>
              <td className="n">{num(s.hunt.quota ?? s.draw?.tags)}</td>
              <td className="n">{num(s.draw?.applicants)}</td>
              <td className="n">{pct(s.raw.odds, s.raw.odds !== undefined && s.raw.odds < 0.1 ? 1 : 0)}</td>
              <td className="n">{s.raw.perHunter !== undefined ? `${s.raw.perHunter.toFixed(1)} 只/人` : pct(s.raw.success)}</td>
              <td className="n">{s.raw.quality ?? '—'}</td>
              <td className="n">
                {s.score === undefined ? (
                  <span className="muted">数据不全</span>
                ) : (
                  <span className="score-cell">
                    <i style={{ background: scoreColor(s.score) }} />
                    {Math.round(s.score)}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
