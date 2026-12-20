import { useEffect, useState } from 'react';
import { Inline } from '../components/Markdown';
import { Link, useNavigate, useParams } from 'react-router';
import type { Eating } from '../types';
import { categories, coveredStatesFor, eatingRating, huntCount, loadEating, loadSummaries, membersOf, speciesById, stateByCode, stateSpeciesFor } from '../data';
import { SpeciesCard } from '../components/SpeciesCard';
import { EatingSection } from '../components/Eating';
import { StateNotes } from '../components/StateNotes';
import { UsMap } from '../components/UsMap';
import { Chip, Empty } from '../components/bits';
import { accessZh } from '../lib/format';
import { FitImage } from '../components/FitImage';

function useEating(id: string): Eating | undefined {
  const [e, setE] = useState<Eating>();
  useEffect(() => {
    let live = true;
    loadEating(id).then((x) => {
      if (live) setE(x);
    });
    return () => {
      live = false;
    };
  }, [id]);
  return e?.speciesId === id ? e : undefined;
}

function useSummaries(): Record<string, Record<string, string>> | undefined {
  const [m, setM] = useState<Record<string, Record<string, string>>>();
  useEffect(() => {
    let live = true;
    loadSummaries().then((x) => {
      if (live) setM(x);
    });
    return () => {
      live = false;
    };
  }, []);
  return m;
}

export function SpeciesPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const eating = useEating(id);
  const summaries = useSummaries();
  const s = speciesById.get(id);
  if (!s) return <Empty title="没有这个物种">换一个试试：<Link to="/">返回物种列表</Link></Empty>;
  const cat = categories.find((c) => c.id === s.category);
  const coveredEntries = coveredStatesFor(s.id).map((code) => ({ code, ...stateSpeciesFor(s.id, code)! }));
  const members = membersOf.get(s.id) ?? [];
  const hub = s.memberOf ? speciesById.get(s.memberOf) : undefined;
  const covered = new Set(coveredEntries.map((e) => e.code));
  const img = s.image && (s.image.url.startsWith('http') ? s.image.url : `${import.meta.env.BASE_URL}${s.image.url}`);

  return (
    <article className="species">
      <nav className="crumbs" aria-label="位置">
        <Link to="/">物种</Link> / <span>{cat?.nameZh}</span>
        {hub && (
          <>
            {' / '}
            <Link to={`/species/${hub.id}`}>{hub.nameZh}</Link>
          </>
        )}
      </nav>
      <header className="sp-head">
        <div className="sp-title">
          <p className="eyebrow">{s.group ?? cat?.nameZh}</p>
          <h1>{s.nameZh}</h1>
          <p className="sp-en">
            {s.nameEn}
            {s.scientificName && <i> · {s.scientificName}</i>}
          </p>
          {(s.aliasesEn?.length || s.aliasesZh?.length) ? (
            <p className="sp-aka">
              也叫：{[...(s.aliasesZh ?? []), ...(s.aliasesEn ?? [])].join(' · ')}
            </p>
          ) : null}
          <p className="lede">{s.summaryZh}</p>
          {s.settings && (
            <p className={s.settings.includes('wild') ? 'setting-note' : 'setting-note fence'}>
              <b>{s.settings.includes('wild') ? (s.settings.includes('high-fence') ? '野外种群 + 围栏牧场' : '野外种群') : '仅限围栏牧场'}：</b>
              {s.settingsNoteZh}
            </p>
          )}
        </div>
        {img && (
          <figure className="sp-img">
            <div className="sp-img-box">
              <FitImage src={img} alt={s.nameZh} />
            </div>
            <figcaption>
              <a href={s.image!.sourceUrl} target="_blank" rel="noreferrer">
                {s.image!.credit}
              </a>{' '}
              · {s.image!.license}
            </figcaption>
          </figure>
        )}
      </header>

      {members.length > 0 && (
        <section className="panel">
          <h2>这一组包括（{members.length} 种）</h2>
          <div className="grid">
            {members.map((m) => (
              <SpeciesCard key={m.id} s={m} />
            ))}
          </div>
        </section>
      )}

      {s.subspecies && s.subspecies.length > 0 && (
        <section className="panel">
          <h2>亚种 / 记录类别</h2>
          <ul className="subsp">
            {s.subspecies.map((x) => (
              <li key={x.nameEn}>
                <b>{x.nameZh}</b> <small>{x.nameEn}</small>
                {x.rangeZh && <span>{x.rangeZh}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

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

      <StateNotes key={s.id} speciesId={s.id} />

      <section className="panel">
        <h2>已收录的州</h2>
        {coveredEntries.length === 0 ? (
          <Empty title="还没有收录州级数据">其他州会按同样结构陆续补上。</Empty>
        ) : (
          <div className="state-list">
            {coveredEntries.map(({ code, ss, viaGroup }) => {
              const st = stateByCode.get(code);
              const n = huntCount(s.id, code);
              return (
                <Link key={code} to={`/species/${s.id}/${code}`} className="state-row">
                  <span className="state-code">{code}</span>
                  <span className="state-main">
                    <b>{st?.nameZh ?? code}</b>
                    <span>
                      {viaGroup && <small className="via">按{viaGroup.nameZh}统一管理 · </small>}
                      <Inline text={summaries?.[code]?.[ss.speciesId] ?? ''} />
                    </span>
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

      {eating ? (
        <EatingSection e={eating} speciesId={s.id} />
      ) : (
        eatingRating.has(s.id) && <section className="panel eat-loading"><h2>怎么吃</h2><p className="note">正在载入…</p></section>
      )}
    </article>
  );
}
