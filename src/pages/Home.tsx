import { useNavigate, Link } from 'react-router';
import { categories, species, states, speciesById } from '../data';
import { SpeciesCard } from '../components/SpeciesCard';
import { UsMap } from '../components/UsMap';
import { daysUntil } from '../lib/format';

export function Home() {
  const navigate = useNavigate();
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

      {categories.map((c) => {
        const list = species.filter((s) => s.category === c.id);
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
