import { useNavigate, useSearchParams, Link } from 'react-router';
import { categories, species, states, speciesById } from '../data';
import { SpeciesCard } from '../components/SpeciesCard';
import { UsMap } from '../components/UsMap';
import { daysUntil } from '../lib/format';
import { searchSpecies } from '../lib/search';

export function Home() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const setParam = (k: string, v: string | null) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (v) n.set(k, v);
        else n.delete(k);
        return n;
      },
      { replace: true },
    );
  const setQ = (v: string) => setParam('q', v || null);
  const hideFence = params.get('fence') === '0';
  const visible = hideFence ? species.filter((s) => !s.settings || s.settings.includes('wild')) : species;
  const fenceOnly = species.length - species.filter((s) => !s.settings || s.settings.includes('wild')).length;
  const hits = q.trim() ? searchSpecies(visible, q) : null;
  const covered = new Set(states.map((s) => s.code));
  const upcoming = states
    .flatMap((st) => st.deadlines.map((d) => ({ ...d, state: st.code, days: daysUntil(d.date) })))
    .filter((d) => d.days >= 0)
    .sort((a, b) => a.days - b.days)
    .slice(0, 4);

  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow">个人打猎规划 · 2026–27 猎季</p>
          <h1>
            下一张标签，
            <br />
            在哪个区？
          </h1>
          <p className="lede">
            按物种查州和猎区：抽签难度、猎获成功率、猎物质量，以及附近的 guide、标本师和肉类加工。
          </p>
          {upcoming.length > 0 && (
            <ul className="deadlines" aria-label="近期截止日">
              {upcoming.map((d) => (
                <li key={`${d.state}-${d.id}`} className="dl-tag">
                  <span className="dl-days">
                    {d.days}
                    <small>天</small>
                  </span>
                  <span className="dl-what">
                    <b>{d.state}</b> {d.titleZh}
                    <small>
                      {d.date}
                      {d.speciesIds.length > 0 && ` · ${d.speciesIds.map((id) => speciesById.get(id)?.nameZh ?? id).join('、')}`}
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="hero-map">
          <UsMap
            covered={covered}
            onSelect={(code) => navigate(`/state/${code}`)}
            label="已收录详细数据的州"
            legend={{ covered: '已收录（可点击）' }}
          />
        </div>
      </section>

      <div className="search-bar">
        <label htmlFor="sp-search">找物种</label>
        <input
          id="sp-search"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="中文、英文或俗名都行：叉角羚 / pronghorn / antelope / speed goat"
          autoComplete="off"
        />
        {hits && <span className="search-count">{hits.length} 个结果</span>}
        {fenceOnly > 0 && (
          <label className="fence-toggle">
            <input type="checkbox" checked={hideFence} onChange={(e) => setParam('fence', e.target.checked ? '0' : null)} />
            隐藏仅限围栏牧场的物种（{fenceOnly}）
          </label>
        )}
        <nav className="cat-jump" aria-label="跳到分类">
          {categories
            .filter((c) => visible.some((s) => s.category === c.id))
            .map((c) => (
              <a key={c.id} href={`#${c.id}`} onClick={(e) => { e.preventDefault(); setQ(''); requestAnimationFrame(() => document.getElementById(c.id)?.scrollIntoView({ behavior: 'smooth' })); }}>
                {c.nameZh}
              </a>
            ))}
        </nav>
      </div>

      {hits && (
        <section className="cat" aria-label="搜索结果">
          {hits.length === 0 ? (
            <p className="empty-note">没有找到“{q}”。试试英文名或常见俗名；如果确实缺了，告诉我补上。</p>
          ) : (
            <div className="grid">
              {hits.map((s) => (
                <SpeciesCard key={s.id} s={s} />
              ))}
            </div>
          )}
        </section>
      )}

      {!hits && categories.map((c) => {
        const list = visible.filter((s) => s.category === c.id);
        if (list.length === 0) return null;
        return (
          <section key={c.id} className="cat" id={c.id} aria-labelledby={`cat-${c.id}`}>
            <header className="cat-h">
              <h2 id={`cat-${c.id}`}>
                {c.nameZh} <span>{c.nameEn}</span>
              </h2>
              <p>{c.descriptionZh}</p>
            </header>
            <div className="grid">
              {list.map((s) => (
                <SpeciesCard key={s.id} s={s} />
              ))}
            </div>
          </section>
        );
      })}

      {species.length === 0 && (
        <p className="empty-note">
          物种数据还没有生成。数据文件放在 <code>src/data/species/</code>。<Link to="/planner">先去设置我的规划 →</Link>
        </p>
      )}
    </>
  );
}
