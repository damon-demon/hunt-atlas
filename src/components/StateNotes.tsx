import { useEffect, useState } from 'react';
import type { LegalBasis, StateNote } from '../types';
import { loadStateNotes, speciesById, stateByCode } from '../data';
import { usePlanner } from '../lib/planner';

const basisZh: Record<LegalBasis, string> = {
  season: '猎季',
  draw: '抽签',
  'otc-quota': '限量直购',
  'year-round': '全年',
  'invasive-removal': '入侵物种清除',
  'trapping-only': '只限诱捕',
};
const verZh = { official: '官方', secondary: '二手来源', partial: '部分核实' } as const;

const PREVIEW = 10;

/** "各州怎么打": one row per state from the state-by-state census, each with its source. */
export function StateNotes({ speciesId }: { speciesId: string }) {
  const [data, setData] = useState<{ id: string; notes: (StateNote & { viaGroup?: boolean })[] }>();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const HOME = usePlanner().homeState; // your home state's row first
  const sp = speciesById.get(speciesId);
  const hub = sp?.memberOf;
  const range = sp?.usStates.join(',');
  useEffect(() => {
    let live = true;
    Promise.all([loadStateNotes(speciesId), hub ? loadStateNotes(hub) : Promise.resolve(undefined)]).then(([own, group]) => {
      if (!live) return;
      const mine = own?.notes ?? [];
      const have = new Set(mine.map((n) => n.state));
      // Group rules apply only where this species itself occurs.
      const inRange = new Set(range?.split(','));
      const inherited = (group?.notes ?? []).filter((n) => !have.has(n.state) && inRange.has(n.state)).map((n) => ({ ...n, viaGroup: true }));
      // Home state (CA) first, then alphabetical.
      const key = (n: StateNote) => (n.state === HOME ? '' : n.state);
      setData({ id: speciesId, notes: [...mine, ...inherited].sort((a, b) => key(a).localeCompare(key(b))) });
    });
    return () => {
      live = false;
    };
  }, [speciesId, hub, range]);
  const notes = data?.id === speciesId ? data.notes : undefined;
  if (!notes || notes.length === 0) return null;
  const qq = q.trim().toUpperCase();
  const matched = qq ? notes.filter((n) => n.state.includes(qq) || (stateByCode.get(n.state)?.nameZh ?? '').includes(q.trim())) : notes;
  const rows = all || qq ? matched : matched.slice(0, PREVIEW);
  const open = notes.filter((n) => !n.closed).length;

  return (
    <section className="panel" aria-labelledby="sn-h">
      <h2 id="sn-h">各州怎么打</h2>
      <p className="lede-sm">
        2026-12 逐州普查：{open} 条开放记录{notes.length > open ? `，${notes.length - open} 条本季关闭` : ''}。每条都链接到所依据的法规页面；标“二手来源”的州官网拒绝访问，来自法规汇编或 eRegulations。
      </p>
      {notes.length > 12 && (
        <input className="sn-filter" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="筛选州：如 MT 或 蒙大拿" aria-label="筛选州" />
      )}
      <div className="table-wrap">
        <table className="sn-table">
          <thead>
            <tr>
              <th>州</th>
              <th>方式</th>
              <th>公共土地</th>
              <th>说明</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((n, i) => (
              <tr key={`${n.state}-${i}`} className={n.closed ? 'closed' : undefined}>
                <th scope="row">{n.state}</th>
                <td>{n.closed ? <span className="tiny-tag">本季关闭</span> : basisZh[n.basis]}</td>
                <td>{n.publicLand === undefined ? '—' : n.publicLand ? '可' : '否'}</td>
                <td>
                  {n.viaGroup && <small className="via">按{speciesById.get(hub!)?.nameZh}统一规定 · </small>}
                  {n.noteZh}
                </td>
                <td>
                  <a href={n.url} target="_blank" rel="noreferrer">
                    法规
                  </a>
                  {n.verification !== 'official' && <small> · {verZh[n.verification]}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!qq && notes.length > PREVIEW && (
        <button type="button" className="link-btn sn-more" onClick={() => setAll((x) => !x)} aria-expanded={all}>
          {all ? '收起' : `显示全部 ${notes.length} 条`}
        </button>
      )}
    </section>
  );
}
