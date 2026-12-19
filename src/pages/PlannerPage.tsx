import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { speciesById, states } from '../data';
import { plannerActions, residencyIn, usePlanner } from '../lib/planner';
import { useAllHunts } from '../lib/useHunts';
import { pointKey, pointsMatter, scoreHunts } from '../lib/scoring';
import { daysUntil, huntLabel, isLongLabel, pct, poolLabel, weaponZh } from '../lib/format';
import { Empty } from '../components/bits';

export function PlannerPage() {
  const planner = usePlanner();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const hunts = useAllHunts() ?? [];
  const keys = [...new Set(hunts.filter(pointsMatter).map(pointKey))].sort();
  const wish = hunts.filter((h) => planner.wishlist.includes(h.id));
  const scored = scoreHunts(wish, (h) => planner.points[pointKey(h)], planner.weights, (h) => residencyIn(planner, h.state));
  const deadlines = states
    .flatMap((st) => st.deadlines.map((d) => ({ ...d, state: st.code, days: daysUntil(d.date) })))
    .filter((d) => d.days >= 0)
    .sort((a, b) => a.days - b.days);

  const exportFile = () => {
    const blob = new Blob([plannerActions.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hunt-plan-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg('已导出规划文件。');
  };
  const importFile = async (f: File) => {
    try {
      plannerActions.importJson(await f.text());
      setMsg('已导入规划文件。');
    } catch (e) {
      setMsg(`导入失败：${e instanceof Error ? e.message : '文件不是有效的 JSON'}`);
    }
  };

  return (
    <article className="planner">
      <header className="ss-head">
        <div>
          <p className="eyebrow">只存在这台设备的浏览器里</p>
          <h1>我的规划</h1>
        </div>
        <div className="ss-chips">
          <button type="button" className="btn" onClick={exportFile}>导出规划文件</button>
          <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>导入规划文件</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </div>
      </header>
      {msg && <p className="toast" role="status">{msg}</p>}

      <section className="panel two">
        <div>
          <h2>我的身份</h2>
          <div className="seg" role="radiogroup" aria-label="居民身份">
            {(['resident', 'nonresident'] as const).map((r) => (
              <button key={r} type="button" role="radio" aria-checked={planner.residency === r} className={planner.residency === r ? 'on' : undefined} onClick={() => plannerActions.setResidency(r)}>
                {r === 'resident' ? `${planner.homeState} 居民` : '外州'}
              </button>
            ))}
          </div>
          <h2>各州积分</h2>
          {keys.length === 0 ? (
            <p className="muted">还没有抽签类狩猎数据。</p>
          ) : (
            <div className="mypoints grid-points">
              {keys.map((k) => (
                <label key={k}>
                  <span title={k}>{poolLabel(k)}</span>
                  <input type="number" min={0} max={40} value={planner.points[k] ?? 0} onChange={(e) => plannerActions.setPoints(k, Number(e.target.value))} />
                  <small>分</small>
                </label>
              ))}
            </div>
          )}
        </div>
        <div>
          <h2>截止日倒计时</h2>
          {deadlines.length === 0 ? (
            <p className="muted">没有即将到来的截止日。</p>
          ) : (
            <ol className="timeline compact">
              {deadlines.map((d) => (
                <li key={`${d.state}-${d.id}`} className={d.days <= 60 ? 'soon' : undefined}>
                  <time dateTime={d.date}>{d.date}</time>
                  <span className="tl-days">{d.days} 天</span>
                  <span className="tl-what"><b>{d.state} · {d.titleZh}</b></span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="panel">
        <h2>想申请的狩猎（{wish.length}）</h2>
        {wish.length === 0 ? (
          <Empty title="还没有加入任何狩猎">在物种 × 州页面点开一个猎区，按「加入我的规划」。<Link to="/">去挑物种 →</Link></Empty>
        ) : (
          <ul className="wish">
            {scored.map((s) => {
              const h = s.hunt;
              const sp = speciesById.get(h.speciesIds[0]);
              return (
                <li key={h.id}>
                  <Link to={`/species/${h.speciesIds[0]}/${h.state}?hunt=${encodeURIComponent(h.id)}`} className="wish-main">
                    <b className={isLongLabel(huntLabel(h)) ? 'code long' : 'code'}>{huntLabel(h)}</b>
                    <span>
                      {sp?.nameZh} · {h.nameZh ?? h.name}
                      <small>{weaponZh[h.weapon]} · 抽中率 {pct(s.raw.odds)} · 成功率 {pct(s.raw.success)} · 综合分 {s.score === undefined ? '—' : Math.round(s.score)}</small>
                    </span>
                  </Link>
                  {planner.notes[h.id] && <p className="wish-note">{planner.notes[h.id]}</p>}
                  <button type="button" className="link-btn" onClick={() => plannerActions.toggleWish(h.id)}>移除</button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </article>
  );
}
