import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { businesses, categories, speciesById, stateByCode, stateSpecies } from '../data';
import type { BusinessType } from '../types';
import { Markdown } from '../components/Markdown';
import { Chip, Empty, Sources } from '../components/bits';
import { ZoneMap } from '../components/ZoneMap';
import { accessZh, businessColor, businessLetter, businessZh, daysUntil, usd } from '../lib/format';

const BTYPES: BusinessType[] = ['guide', 'taxidermist', 'butcher'];

export function StatePage() {
  const { code: raw = '' } = useParams();
  const code = raw.toUpperCase();
  const st = stateByCode.get(code);
  const [btype, setBtype] = useState<BusinessType | 'all'>('all');
  if (!st) return <Empty title={`还没有收录 ${code}`}>目前只有加州。<Link to="/state/CA">看加州 →</Link></Empty>;

  const list = [...(stateSpecies.get(code)?.values() ?? [])];
  const biz = businesses.filter((b) => b.id.startsWith(`${code.toLowerCase()}-`) && (btype === 'all' || b.type === btype));
  const deadlines = [...st.deadlines].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <article className="statep">
      <header className="ss-head">
        <div>
          <p className="eyebrow">{st.agency.name} · {st.licenseYear} 猎季</p>
          <h1>{st.nameZh} <span className="ss-state">{st.nameEn}</span></h1>
        </div>
        <a className="chip link" href={st.agency.url} target="_blank" rel="noreferrer">州政府官网 →</a>
      </header>

      <section className="panel">
        <h2>申请截止与重要日期</h2>
        <ol className="timeline">
          {deadlines.map((d) => {
            const days = daysUntil(d.date);
            return (
              <li key={d.id} className={days < 0 ? 'past' : days <= 60 ? 'soon' : undefined}>
                <time dateTime={d.date}>{d.date}</time>
                <span className="tl-days">{days < 0 ? '已过' : `${days} 天后`}</span>
                <span className="tl-what">
                  <b>{d.titleZh}</b>
                  {d.speciesIds.length > 0 && <small>{d.speciesIds.map((id) => speciesById.get(id)?.nameZh ?? id).join('、')}</small>}
                  {d.noteZh && <small>{d.noteZh}</small>}
                </span>
                {d.url && <a href={d.url} target="_blank" rel="noreferrer">官方 →</a>}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="panel two">
        <div>
          <h2>积分制度</h2>
          <p className="lede-sm">{st.pointSystem.summaryZh}</p>
          <Markdown text={st.pointSystem.explainZh} />
        </div>
        <div>
          <h2>执照与费用</h2>
          <table className="fees">
            <thead><tr><th>项目</th><th className="n">居民</th><th className="n">外州</th></tr></thead>
            <tbody>
              {st.licenses.map((f) => (
                <tr key={f.nameEn}>
                  <td>{f.nameZh}<small>{f.nameEn}{f.noteZh ? ` · ${f.noteZh}` : ''}</small></td>
                  <td className="n">{usd(f.residentFee)}</td>
                  <td className="n">{usd(f.nonresidentFee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>必须知道的规定</h2>
        <div className="rules">
          {st.rules.map((r) => (
            <details key={r.id} className="rule">
              <summary>{r.titleZh}</summary>
              <Markdown text={r.bodyZh} />
              {r.url && <a href={r.url} target="_blank" rel="noreferrer">官方说明 →</a>}
            </details>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>{st.nameZh}的物种</h2>
        {categories.map((c) => {
          const items = list.filter((x) => speciesById.get(x.speciesId)?.category === c.id);
          if (items.length === 0) return null;
          return (
            <div key={c.id} className="st-cat">
              <h3>{c.nameZh}</h3>
              <ul className="st-species">
                {items.map((x) => {
                  const sp = speciesById.get(x.speciesId)!;
                  return (
                    <li key={x.speciesId}>
                      <Link to={`/species/${sp.id}/${code}`}>
                        <b>{sp.nameZh}</b> <small>{sp.nameEn}</small>
                      </Link>
                      {x.status === 'prohibited' ? <Chip tone="stop">禁猎</Chip> : x.access.map((a) => <Chip key={a} tone={a === 'draw' ? 'blaze' : 'ink'}>{accessZh[a]}</Chip>)}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </section>

      <section className="panel">
        <h2>Guide、标本师、肉类加工</h2>
        <div className="seg" role="radiogroup" aria-label="商家类型">
          {(['all', ...BTYPES] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={btype === t} className={btype === t ? 'on' : undefined} onClick={() => setBtype(t)}>
              {t === 'all' ? '全部' : businessZh[t]}
            </button>
          ))}
        </div>
        {biz.length === 0 ? (
          <Empty title="还没有收录商家" />
        ) : (
          <>
            <div className="bench-map small">
              <ZoneMap center={st.center} zoom={st.zoom} zones={null} scoreByZone={new Map()} activeZones={new Set()} onSelectZone={() => {}} businesses={biz} />
            </div>
            <ul className="biz-list">
              {biz.map((b) => (
                <li key={b.id}>
                  <span className="pin-dot" style={{ background: businessColor[b.type] }}>{businessLetter[b.type]}</span>
                  <Link to={`/business/${b.id}`}>{b.name}</Link>
                  <small>{b.city}{b.county ? ` · ${b.county}` : ''}</small>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <Sources sources={st.sources} verifiedAt={st.verifiedAt} />
    </article>
  );
}
