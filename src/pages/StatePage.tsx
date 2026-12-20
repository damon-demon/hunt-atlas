import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { usePlanner } from '../lib/planner';
import { businesses, categories, speciesById, stateByCode, states } from '../data';
import { useStateFull } from '../lib/useStateFull';
import type { BusinessType, Fee, FeeGroup } from '../types';
import { Inline, Markdown } from '../components/Markdown';
import { Chip, Empty, Sources } from '../components/bits';
import { ZoneMap } from '../components/ZoneMap';
import { CostCalculator } from '../components/CostCalculator';
import { accessZh, businessColor, businessLetter, businessZh, daysUntil, usd } from '../lib/format';

const BTYPES: BusinessType[] = ['guide', 'taxidermist', 'butcher'];
const GROUPS: { id: FeeGroup; nameZh: string }[] = [
  { id: 'license', nameZh: '狩猎执照' },
  { id: 'validation', nameZh: '验证与邮票' },
  { id: 'tag', nameZh: '标签' },
  { id: 'application', nameZh: '抽签申请' },
  { id: 'access', nameZh: '州营猎区通行证' },
  { id: 'other', nameZh: '其他' },
];

function FeeRow({ f }: { f: Fee }) {
  return (
    <tr>
      <td>
        {f.nameZh}
        {f.stage === 'if-drawn' && <span className="tiny-tag">抽中后付</span>}
        <small>{f.nameEn}</small>
        {f.noteZh && (
          <details className="fee-note">
            <summary>说明</summary>
            <Inline text={f.noteZh} />
          </details>
        )}
      </td>
      <td className="n">{usd(f.residentFee)}</td>
      <td className="n">{usd(f.nonresidentFee)}</td>
    </tr>
  );
}

export function StatePage() {
  const { code: raw = '' } = useParams();
  const code = raw.toUpperCase();
  const known = stateByCode.has(code);
  const full = useStateFull(code);
  const [btype, setBtype] = useState<BusinessType | 'all'>('all');
  const home = usePlanner().homeState;
  // Home state first, then the rest by English name.
  const statesInOrder = [...states].sort((a, b) => (a.code === home ? -1 : b.code === home ? 1 : a.nameEn.localeCompare(b.nameEn)));
  const tabs = (
    <nav className="seg state-tabs" aria-label="选择州">
      {statesInOrder.map((x) => (
        <Link key={x.code} to={`/state/${x.code}`} className={x.code === code ? 'on' : undefined} aria-current={x.code === code ? 'page' : undefined}>
          {x.nameZh}
        </Link>
      ))}
    </nav>
  );
  if (!known)
    return (
      <Empty title={`还没有收录 ${code}`}>
        已收录：{tabs}
      </Empty>
    );
  if (!full)
    return (
      <article className="statep">
        {tabs}
        <p className="note">正在载入州规则…</p>
      </article>
    );

  const st = full.info;
  const list = [...full.species.values()];
  const biz = businesses.filter((b) => b.id.startsWith(`${code.toLowerCase()}-`) && (btype === 'all' || b.type === btype));
  const deadlines = [...st.deadlines].sort((a, b) => a.date.localeCompare(b.date));
  const base = st.licenses.find((f) => f.required);
  const drawOpen = st.deadlines.find((d) => d.id.endsWith('draw-open'));
  const drawClose = st.deadlines.find((d) => d.id.endsWith('draw-deadline'));
  const drawResults = st.deadlines.find((d) => d.id.endsWith('draw-results'));
  const essentials = st.rules.filter((r) => r.essential);
  const ps = st.pointSystem;

  return (
    <article className="statep">
      {tabs}
      <header className="ss-head">
        <div>
          <p className="eyebrow">
            {st.agency.name} · {st.licenseYear} 猎季
          </p>
          <h1>
            {st.nameZh} <span className="ss-state">{st.nameEn}</span>
          </h1>
        </div>
        <a className="chip link" href={st.agency.url} target="_blank" rel="noreferrer">
          州政府官网 →
        </a>
      </header>

      <section className="facts" aria-label="一页看懂">
        {base && (
          <div className="fact">
            <span className="fact-k">必备 · {base.nameZh}</span>
            <span className="fact-v">
              {usd(base.residentFee)} <small>居民</small>
            </span>
            <span className="fact-v2">{usd(base.nonresidentFee)} 外州</span>
          </div>
        )}
        {drawClose && (
          <div className="fact blaze">
            <span className="fact-k">大型猎物抽签</span>
            <span className="fact-v">
              {drawOpen ? `${drawOpen.date.slice(5).replace('-', '/')} – ` : ''}
              {drawClose.date.slice(5).replace('-', '/')}
            </span>
            <span className="fact-v2">
              截止还有 {daysUntil(drawClose.date)} 天{drawResults ? ` · 约 ${drawResults.date.slice(5).replace('-', '/')} 出结果` : ''}
            </span>
          </div>
        )}
        <div className="fact">
          <span className="fact-k">积分制度</span>
          <span className="fact-v small"><Inline text={ps.headlineZh ?? ps.summaryZh} /></span>
        </div>
        {essentials.length > 0 && (
          <div className="fact">
            <span className="fact-k">出发前必做</span>
            <ul className="fact-list">
              {essentials.map((r) => (
                <li key={r.id}>
                  <a
                    href={`#rule-${r.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      const el = document.getElementById(`rule-${r.id}`);
                      el?.querySelector('details')?.setAttribute('open', '');
                      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    {r.titleZh}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>积分制度</h2>
        <p className="lede-sm"><Inline text={ps.summaryZh} /></p>
        {ps.rows && (
          <div className="table-wrap">
            <table className="points-table">
              <thead>
                <tr>
                  <th>物种</th>
                  <th>志愿</th>
                  <th>先抽</th>
                  <th>积分 / 随机</th>
                  <th>外州名额</th>
                  <th>积分何时清零</th>
                </tr>
              </thead>
              <tbody>
                {ps.rows.map((r) => (
                  <tr key={r.speciesZh}>
                    <th scope="row">{r.speciesZh}</th>
                    <td><Inline text={r.choices} /></td>
                    <td><Inline text={r.firstRoundZh} /></td>
                    <td><Inline text={r.splitZh} /></td>
                    <td><Inline text={r.nonresidentZh} /></td>
                    <td><Inline text={r.resetZh} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {ps.keyPointsZh && (
          <div className="keypoints">
            <h3>必须记住</h3>
            <ul>
              {ps.keyPointsZh.map((k, i) => (
                <li key={i}>
                  <Markdown text={k} />
                </li>
              ))}
            </ul>
          </div>
        )}
        <details className="more">
          <summary>完整规则（怎么得分、抽签顺序、组队、何时清零）</summary>
          <Markdown text={ps.explainZh} />
        </details>
      </section>

      <section className="panel">
        <h2>要花多少钱</h2>
        <div className="calc-grid">
          <CostCalculator st={st} list={list} />
          <details className="more fees-all">
            <summary>全部执照与费用（{st.licenses.length} 项）</summary>
            <table className="fees">
              <thead>
                <tr>
                  <th>项目</th>
                  <th className="n">居民</th>
                  <th className="n">外州</th>
                </tr>
              </thead>
              {GROUPS.map((g) => {
                const items = st.licenses.filter((f) => (f.group ?? 'other') === g.id);
                if (items.length === 0) return null;
                return (
                  <tbody key={g.id}>
                    <tr className="fee-group">
                      <th colSpan={3}>{g.nameZh}</th>
                    </tr>
                    {items.map((f) => (
                      <FeeRow key={f.id ?? f.nameEn} f={f} />
                    ))}
                  </tbody>
                );
              })}
            </table>
          </details>
        </div>
      </section>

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
                  {d.noteZh && (
                    <details className="fee-note">
                      <summary>说明</summary>
                      <Inline text={d.noteZh} />
                    </details>
                  )}
                </span>
                {d.url && (
                  <a href={d.url} target="_blank" rel="noreferrer">
                    官方 →
                  </a>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="panel">
        <h2>必须知道的规定</h2>
        <div className="rules">
          {st.rules.map((r) => (
            <div key={r.id} id={`rule-${r.id}`} className={r.essential ? 'rule essential' : 'rule'}>
              <h3>{r.titleZh}</h3>
              {r.summaryZh && <p className="rule-sum"><Inline text={r.summaryZh} /></p>}
              <details>
                <summary>细节</summary>
                <Markdown text={r.bodyZh} />
                {r.url && (
                  <a href={r.url} target="_blank" rel="noreferrer">
                    官方说明 →
                  </a>
                )}
              </details>
            </div>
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
                      {x.status === 'prohibited' ? (
                        <Chip tone="stop">禁猎</Chip>
                      ) : (
                        x.access.map((a) => (
                          <Chip key={a} tone={a === 'draw' ? 'blaze' : 'ink'}>
                            {accessZh[a]}
                          </Chip>
                        ))
                      )}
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
                  <span className="pin-dot" style={{ background: businessColor[b.type] }}>
                    {businessLetter[b.type]}
                  </span>
                  <Link to={`/business/${b.id}`}>{b.name}</Link>
                  <small>
                    {b.city}
                    {b.county ? ` · ${b.county}` : ''}
                    {b.website ? (
                      <>
                        {' · '}
                        <a href={b.website} target="_blank" rel="noreferrer">
                          官网
                        </a>
                      </>
                    ) : (
                      ' · 无官网记录'
                    )}
                  </small>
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
