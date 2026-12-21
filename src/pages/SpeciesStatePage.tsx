import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { businesses, fullStateSpeciesFor, huntCount, huntsFor, speciesById, stateByCode, stateSpeciesFor } from '../data';
import { useStateFull } from '../lib/useStateFull';
import type { AccessType, BusinessType, Weapon } from '../types';
import { ZoneMap } from '../components/ZoneMap';
import { HuntTable } from '../components/HuntTable';
import { HuntDetail } from '../components/HuntDetail';
import { WeightPanel } from '../components/WeightPanel';
import { Inline, Markdown } from '../components/Markdown';
import { Nearby } from '../components/Nearby';
import { Chip, Empty, Sources } from '../components/bits';
import { plannerActions, residencyIn, usePlanner } from '../lib/planner';
import { accessFor, pointKey, pointsMatter, scoreHunts } from '../lib/scoring';
import { useHuntsFor } from '../lib/useHunts';
import { accessZh, huntLabel, isLongLabel, poolLabel, businessColor, businessLetter, businessZh, NO_DATA_FILL, SCORE_RAMP, usd, weaponZh } from '../lib/format';
import { geometryCenter, useGeoLayers, type ZoneProps } from '../lib/useGeo';

const BTYPES: BusinessType[] = ['guide', 'taxidermist', 'butcher'];

/** Fee lists with long notes get two columns' width; very long ones (WV quotes every stamp rule) the whole row. */
function feeClass(fees: { noteZh?: string }[]): string {
  const chars = fees.reduce((n, f) => n + (f.noteZh?.length ?? 0), 0);
  if (chars > 1700) return 'ss-fees full';
  return fees.length > 3 || chars > 300 ? 'ss-fees wide' : 'ss-fees';
}

export function SpeciesStatePage() {
  const { id = '', state: rawState = '' } = useParams();
  const code = rawState.toUpperCase();
  const [params, setParams] = useSearchParams();
  const planner = usePlanner();
  const [weapon, setWeapon] = useState<Weapon | 'all'>('all');
  const [access, setAccess] = useState<AccessType | 'all'>('all');
  const [showPins, setShowPins] = useState<Record<BusinessType, boolean>>({ guide: true, taxidermist: false, butcher: false });

  const s = speciesById.get(id);
  const st = stateByCode.get(code);
  const brief = stateSpeciesFor(id, code)?.ss; // status, access, zone layer: no loading needed (summary comes with the full state)
  const stateFull = useStateFull(code);
  const ssFull = stateFull ? fullStateSpeciesFor(stateFull, id, code)?.ss : undefined;
  const ss: (typeof brief & Partial<NonNullable<typeof ssFull>>) | undefined = ssFull ?? brief;
  const stateHunts = useHuntsFor(id, code); // this species' hunt files (point-pool neighbours for the creep model are in them too)
  const all = useMemo(() => (stateHunts ? huntsFor(id, code, stateHunts) : []), [id, code, stateHunts]);
  const loadingHunts = !stateHunts && huntCount(id, code) > 0;
  // Zone layer first (big polygons), then any area layers (e.g. waterfowl areas) drawn on top.
  // A state whose boundaries may not be redistributed has no zone files to load (zone ids stay on the hunts as labels).
  const layers = st?.mapWithheld ? [] : [...new Set([ss?.zoneLayer, ...all.map((h) => h.zoneLayer)].filter((l): l is string => !!l))];
  const layer = layers[0];
  const { data: zones } = useGeoLayers<ZoneProps>(layers.map((l) => `${code.toLowerCase()}/${l}`));

  const residency = residencyIn(planner, code);
  const filtered = all.filter((h) => (weapon === 'all' || h.weapon === weapon) && (access === 'all' || accessFor(h, residency) === access));
  const scored = useMemo(
    () => scoreHunts(filtered, (h) => planner.points[pointKey(h)], planner.weights, (h) => residencyIn(planner, h.state)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered.map((h) => h.id).join(), planner.points, planner.weights, planner.residency, planner.homeState],
  );

  const scoreByZone = new Map<string, number | undefined>();
  for (const x of scored)
    for (const z of x.hunt.zoneIds) {
      const prev = scoreByZone.get(z);
      if (x.score !== undefined && (prev === undefined || x.score > prev)) scoreByZone.set(z, x.score);
      else if (!scoreByZone.has(z)) scoreByZone.set(z, undefined);
    }
  const activeZones = new Set(scored.flatMap((x) => x.hunt.zoneIds));

  const selectedId = params.get('hunt') ?? undefined;
  const selected = scored.find((x) => x.hunt.id === selectedId);
  const selectedZone = selected?.hunt.zoneIds[0];
  const zoneFeature = zones?.features.find((f) => f.properties.zoneId === selectedZone);
  const zoneCenter = zoneFeature ? geometryCenter(zoneFeature.geometry) : undefined;
  const siblings = selectedZone ? scored.filter((x) => x.hunt.zoneIds.includes(selectedZone)) : [];

  const select = (huntId: string) => {
    setParams((p) => {
      p.set('hunt', huntId);
      return p;
    }, { replace: true });
    requestAnimationFrame(() => document.getElementById('detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const selectZone = (zoneId: string) => {
    const best = scored
      .filter((x) => x.hunt.zoneIds.includes(zoneId))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))[0];
    if (best) select(best.hunt.id);
  };

  // Only draws where points matter (some drawings, e.g. reservations, are pure lotteries).
  const pointKeys = [...new Set(all.filter(pointsMatter).map(pointKey))];
  const weapons = [...new Set(all.map((h) => h.weapon))];
  const accesses = [...new Set(all.map((h) => accessFor(h, residency)))];
  const relevantBiz = businesses.filter(
    (b) => b.lat && (b.type !== 'guide' || !b.speciesIds || b.speciesIds.length === 0 || b.speciesIds.includes(id)),
  );
  const pins = relevantBiz.filter((b) => showPins[b.type] && b.lat && b.lng);

  if (!s || !st) return <Empty title="找不到这个页面">{!st ? `还没有收录 ${code} 的数据。` : '没有这个物种。'} <Link to="/">返回物种列表</Link></Empty>;

  return (
    <article className="ss">
      <nav className="crumbs" aria-label="位置">
        <Link to="/">物种</Link> / <Link to={`/species/${s.id}`}>{s.nameZh}</Link> / <span>{st.nameZh}</span>
      </nav>
      <header className="ss-head">
        <div>
          <h1>
            {s.nameZh} <span className="ss-state">· {st.nameZh}</span>
          </h1>
          <p className="sp-en">
            {s.nameEn} · {st.nameEn} · {st.licenseYear} 猎季
          </p>
        </div>
        <div className="ss-chips">
          {ss?.status === 'prohibited' ? <Chip tone="stop">禁猎</Chip> : ss?.access.map((a) => <Chip key={a} tone={a === 'draw' ? 'blaze' : 'ink'}>{accessZh[a]}</Chip>)}
          {ss?.residentOnly && <Chip tone="muted">仅限居民</Chip>}
          <Link to={`/state/${code}`} className="chip link">州规则、费用、积分制度 →</Link>
        </div>
      </header>

      {ss?.status === 'prohibited' && (
        <div className="stop-banner" role="note">
          <b>{st.nameZh}禁止狩猎{s.nameZh}。</b> {ss.summaryZh && <Inline text={ss.summaryZh} />}
        </div>
      )}

      {ss && ss.status !== 'prohibited' && (
        <section className="panel ss-summary">
          <div>
            <h2>怎么打</h2>
            {ss.summaryZh && <p><Inline text={ss.summaryZh} /></p>}
            {ss.bagLimitZh &&
              (ss.bagLimitZh.includes('\n') ? (
                <div className="bag-md">
                  <b>限额：</b>
                  <Markdown text={ss.bagLimitZh} />
                </div>
              ) : (
                <p><b>限额：</b><Inline text={ss.bagLimitZh} /></p>
              ))}
          </div>
          {ss.seasonsZh && (
            <div>
              <h2>季节</h2>
              <Markdown text={ss.seasonsZh} />
            </div>
          )}
          {ss.tagFees && ss.tagFees.length > 0 && (
            <div className={feeClass(ss.tagFees)}>
              <h2>标签与费用</h2>
              <table className="fees">
                <thead><tr><th>项目</th><th className="n">居民</th><th className="n">外州</th></tr></thead>
                <tbody>
                  {ss.tagFees.map((f) => (
                    <tr key={f.nameEn}>
                      <td>{f.nameZh}<small>{f.nameEn}{f.noteZh ? <> · <Inline text={f.noteZh} /></> : ''}</small></td>
                      <td className="n">{usd(f.residentFee)}</td>
                      <td className="n">{usd(f.nonresidentFee)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {ss.sources && ss.verifiedAt ? <Sources sources={ss.sources} verifiedAt={ss.verifiedAt} /> : <p className="note">正在载入季节、限额和费用…</p>}
        </section>
      )}

      {all.length > 0 && (
        <>
          <section className="bench" aria-label="猎区地图与评分">
            <div className="bench-map">
              {st.mapWithheld ? (
                <Empty title="没有分区地图">{st.mapNoteZh}</Empty>
              ) : layer ? (
                <ZoneMap
                  center={st.center}
                  zoom={st.zoom}
                  zones={zones}
                  scoreByZone={scoreByZone}
                  activeZones={activeZones}
                  selectedZone={selectedZone}
                  onSelectZone={selectZone}
                  businesses={pins}
                />
              ) : ss?.zonesNotDrawnZh ? (
                <Empty title="没有分区地图">{ss.zonesNotDrawnZh}</Empty>
              ) : (
                <Empty title="全州通用，没有分区地图">这个物种在{st.nameZh}按全州季节狩猎。</Empty>
              )}
              {!st.mapWithheld && <div className="map-legend">
                <span className="ramp" aria-label="综合分颜色：浅 = 低，深 = 高">
                  <small>综合分 低</small>
                  {SCORE_RAMP.map((c) => <i key={c} style={{ background: c }} />)}
                  <small>高</small>
                  <i style={{ background: NO_DATA_FILL }} className="nd" />
                  <small>数据不全</small>
                </span>
                <span className="pin-toggles">
                  {BTYPES.map((t) => (
                    <label key={t}>
                      <input type="checkbox" checked={showPins[t]} onChange={(e) => setShowPins({ ...showPins, [t]: e.target.checked })} />
                      <span className="pin-dot" style={{ background: businessColor[t] }}>{businessLetter[t]}</span>
                      {businessZh[t]}
                    </label>
                  ))}
                </span>
              </div>}
              {layer && st.mapNoteZh && <p className="hint map-note">{st.mapNoteZh}</p>}
            </div>
            <aside className="bench-side">
              {pointKeys.length > 0 && (
                <fieldset className="mypoints">
                  <legend>我的积分</legend>
                  {pointKeys.map((k) => (
                    <label key={k}>
                      <span title={k}>{poolLabel(k)}</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        inputMode="numeric"
                        value={planner.points[k] ?? 0}
                        onChange={(e) => plannerActions.setPoints(k, Number(e.target.value))}
                      />
                      <small>分</small>
                    </label>
                  ))}
                  <p className="hint">按上一年抽签结果估算你的中签率；积分只存在这台设备的浏览器里。</p>
                </fieldset>
              )}
              <WeightPanel weights={planner.weights} onChange={plannerActions.setWeights} />
              {(weapons.length > 1 || accesses.length > 1) && (
                <fieldset className="filters">
                  <legend>筛选</legend>
                  {weapons.length > 1 && (
                    <label>
                      武器
                      <select value={weapon} onChange={(e) => setWeapon(e.target.value as Weapon | 'all')}>
                        <option value="all">全部</option>
                        {weapons.map((w) => <option key={w} value={w}>{weaponZh[w]}</option>)}
                      </select>
                    </label>
                  )}
                  {accesses.length > 1 && (
                    <label>
                      方式
                      <select value={access} onChange={(e) => setAccess(e.target.value as AccessType | 'all')}>
                        <option value="all">全部</option>
                        {accesses.map((a) => <option key={a} value={a}>{accessZh[a]}</option>)}
                      </select>
                    </label>
                  )}
                </fieldset>
              )}
              {!scored.some((x) => x.score !== undefined) && scored.length > 0 && (
                <p className="hint">这里的狩猎数据不够（官方多半没公布中签率和成功率），算不出综合分；在下面的“全部狩猎”表里挑。</p>
              )}
              <ol className="top-list" aria-label="综合分最高的狩猎">
                {[...scored]
                  .filter((x) => x.score !== undefined)
                  .sort((a, b) => b.score! - a.score!)
                  .slice(0, 6)
                  .map((x) => (
                    <li key={x.hunt.id}>
                      <button type="button" onClick={() => select(x.hunt.id)} className={x.hunt.id === selectedId ? 'on' : undefined}>
                        <b className={isLongLabel(huntLabel(x.hunt)) ? 'long' : undefined}>{huntLabel(x.hunt)}</b>
                        <span>{x.hunt.nameZh ?? x.hunt.name}</span>
                        <em>{Math.round(x.score!)}</em>
                      </button>
                    </li>
                  ))}
              </ol>
            </aside>
          </section>

          <div id="detail">
            {selected ? (
              <HuntDetail
                s={selected}
                points={planner.points[pointKey(selected.hunt)]}
                zoneCenter={zoneCenter}
                businesses={relevantBiz}
                siblings={siblings}
                pool={stateHunts ?? []}
                onSelect={select}
              />
            ) : (
              <p className="pick-hint">{st.mapWithheld ? '点表格里的一行' : '点地图上的猎区，或表格里的一行'}，看详细数据和附近的 guide、标本师、肉类加工。</p>
            )}
          </div>

          <section className="panel">
            <h2>全部狩猎（{scored.length}）</h2>
            <HuntTable rows={scored} selectedId={selectedId} onSelect={select} />
          </section>
        </>
      )}

      {loadingHunts && <p className="pick-hint">正在载入狩猎数据…</p>}

      {!loadingHunts && all.length === 0 && ss?.status !== 'prohibited' && relevantBiz.length > 0 && (
        <Nearby from={st.center} pool={relevantBiz} radiusMiles={2000} limit={6} title={`${st.nameZh}的相关商家`} />
      )}
    </article>
  );
}
