import { Link, useNavigate, useParams } from 'react-router';
import { categories, huntsFor, speciesById, stateByCode, stateSpecies } from '../data';
import { UsMap } from '../components/UsMap';
import { Chip, Empty } from '../components/bits';
import { accessZh } from '../lib/format';

export function SpeciesPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const s = speciesById.get(id);
  if (!s) return <Empty title="没有这个物种">换一个试试：<Link to="/">返回物种列表</Link></Empty>;
  const cat = categories.find((c) => c.id === s.category);
  const coveredEntries = [...stateSpecies.entries()].filter(([, m]) => m.has(s.id)).map(([code, m]) => ({ code, ss: m.get(s.id)! }));
  const covered = new Set(coveredEntries.map((e) => e.code));
  const img = s.image && (s.image.url.startsWith('http') ? s.image.url : `${import.meta.env.BASE_URL}${s.image.url}`);

  return (
    <article className="species">
      <nav className="crumbs" aria-label="位置">
        <Link to="/">物种</Link> / <span>{cat?.nameZh}</span>
      </nav>
      <header className="sp-head">
        <div className="sp-title">
          <p className="eyebrow">{s.group ?? cat?.nameZh}</p>
          <h1>{s.nameZh}</h1>
          <p className="sp-en">
            {s.nameEn}
            {s.scientificName && <i> · {s.scientificName}</i>}
          </p>
          <p className="lede">{s.summaryZh}</p>
        </div>
        {img && (
          <figure className="sp-img">
            <img src={img} alt={s.nameZh} />
            <figcaption>
              <a href={s.image!.sourceUrl} target="_blank" rel="noreferrer">
                {s.image!.credit}
              </a>{' '}
              · {s.image!.license}
            </figcaption>
          </figure>
        )}
      </header>

      <section className="panel">
        <h2>全美哪些州可以打</h2>
        <UsMap
          available={new Set(s.usStates)}
          covered={covered}
          onSelect={(code) => navigate(`/species/${s.id}/${code}`)}
          label={`${s.nameZh} 可猎州地图`}
          legend={{ available: `可猎（${s.usStates.length} 州）`, covered: '已收录详细数据（可点击）' }}
        />
        {s.usStatesNoteZh && <p className="note">{s.usStatesNoteZh}</p>}
      </section>

      <section className="panel">
        <h2>已收录的州</h2>
        {coveredEntries.length === 0 ? (
          <Empty title="还没有收录州级数据">目前只做了加州；其他州会按同样结构陆续补上。</Empty>
        ) : (
          <div className="state-list">
            {coveredEntries.map(({ code, ss }) => {
              const st = stateByCode.get(code);
              const n = huntsFor(s.id, code).length;
              return (
                <Link key={code} to={`/species/${s.id}/${code}`} className="state-row">
                  <span className="state-code">{code}</span>
                  <span className="state-main">
                    <b>{st?.nameZh ?? code}</b>
                    <span>{ss.summaryZh}</span>
                  </span>
                  <span className="state-chips">
                    {ss.status === 'prohibited' ? (
                      <Chip tone="stop">禁猎</Chip>
                    ) : (
                      ss.access.map((a) => <Chip key={a} tone={a === 'draw' ? 'blaze' : 'ink'}>{accessZh[a]}</Chip>)
                    )}
                    {n > 0 && <Chip tone="muted">{n} 个猎区/狩猎</Chip>}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </article>
  );
}
