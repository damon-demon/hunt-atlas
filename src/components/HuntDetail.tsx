import type { Business, DrawStats, Hunt } from '../types';
import { accessFor, pointsMatter, SHRINK_K, type ScoredHunt } from '../lib/scoring';
import { accessZh, huntLabel, isLongLabel, num, pct, scoreColor, weaponZh } from '../lib/format';
import { plannerActions, usePlanner } from '../lib/planner';
import { noPointsOdds, rateAt } from '../lib/creep';
import { PointsChart } from './PointsChart';
import { CreepPanel } from './CreepPanel';
import { LotteryPanel } from './LotteryPanel';
import { Nearby } from './Nearby';
import { Sources } from './bits';
import { Inline } from './Markdown';

interface Props {
  s: ScoredHunt;
  points?: number;
  zoneCenter?: [number, number];
  businesses: Business[];
  siblings: ScoredHunt[]; // other hunts in the same zone
  pool: Hunt[]; // the state's hunts (point-creep model borrows from the same point pool)
  onSelect: (id: string) => void;
}

export function HuntDetail({ s, points, zoneCenter, businesses, siblings, pool, onSelect }: Props) {
  const planner = usePlanner();
  const h = s.hunt;
  const wished = planner.wishlist.includes(h.id);
  const d = s.draw; // numbers for your residency
  const access = accessFor(h, s.residency); // how you (this residency) get the tag
  const split = !!h.drawNonresident || h.draw?.pool === 'resident';
  const who = s.residency === 'nonresident' ? '外州' : '居民';
  const weighted = !!d?.weighting;
  // Your own drawing decides; an empty table (nobody of your residency applied) borrows the other residency's kind.
  // Wyoming: residents draw at random while nonresidents use points, in the same hunt.
  const byPointsDraw = (x?: DrawStats) =>
    !!x && (x.weighting === 'squared-points' || (x.byPoints?.length ?? 0) > 0 || x.minPointsDrawn !== undefined || x.preferenceShare !== undefined);
  const pointsDraw = !!d && (byPointsDraw(d) || (!d.applicants && [h.draw, h.drawNonresident].some(byPointsDraw)));
  const usesPoints = !!d && (weighted || pointsDraw);
  // Only the cutoff level is published, with its own drawn share (Georgia's "Random Draw Point"): one bar says nothing.
  const cut = d && !d.tags && d.byPoints?.length === 1 && d.byPoints[0].points === d.minPointsDrawn && d.byPoints[0].drawn !== undefined ? d.byPoints[0] : undefined;
  // Shared drawing with a nonresident cap (Idaho): both pools carry the hunt's total; elsewhere tags are the pool's own licenses.
  const sharedTags = h.draw?.tags !== undefined && h.draw.tags === h.drawNonresident?.tags;
  const counts = !d
    ? ''
    : d.oneIn !== undefined && !d.applicants
      ? `${d.year} 年官方公布的${split ? who : ''}中签率 1/${num(d.oneIn)}（只公布了比例，没公布申请人数）`
    : split && d.drawn !== undefined && d.preferenceShare === undefined
      ? `${d.year} 年${who} ${num(d.applicants)} 份申请、抽中 ${num(d.drawn)} 人${d.tags !== undefined ? (sharedTags ? `（全狩猎 ${num(d.tags)} 个名额）` : `（本池 ${num(d.tags)} 张）`) : ''}`
      : `${d.year} 年${d.applicants !== undefined ? ` ${num(d.applicants)} 份申请` : ''}${d.tags !== undefined ? `、${num(d.tags)} 个名额` : ''}`;

  return (
    <article className="detail" aria-labelledby="detail-title">
      <div className="tag">
        <div className="tag-stub">
          <span className="grommet" aria-hidden="true" />
          <span className={isLongLabel(huntLabel(h)) ? 'tag-code long' : 'tag-code'}>{huntLabel(h)}</span>
          <span className="tag-state">{h.state} · {d?.year ?? h.harvest?.year ?? ''}</span>
        </div>
        <div className="tag-body">
          <h2 id="detail-title">{h.nameZh ?? h.name}</h2>
          <p className="tag-en">{h.name}</p>
          {h.huntCodeNext && <p className="tag-en">{h.huntCodeNext.season} 季起代码改为 <b>{h.huntCodeNext.code}</b>，申请时用新代码</p>}
          {(h.residentOnly || h.nonresidentOnly || h.nonresidentGuideRequired || h.privateLandOnly) && (
            <p className="tag-flags">
              {h.residentOnly && <span className="chip stop">仅限本州居民</span>}
              {h.nonresidentGuideRequired && <span className="chip blaze">外州须雇向导</span>}
              {h.nonresidentOnly && <span className="chip ink">仅限外州</span>}
              {h.privateLandOnly && <span className="chip blaze">仅限私人土地，须自己取得地主许可</span>}
            </p>
          )}
          <dl className="tag-facts">
            <div><dt>方式</dt><dd>{weaponZh[h.weapon]} · {accessZh[access]}</dd></div>
            {h.sexZh && <div><dt>猎物</dt><dd><Inline text={h.sexZh} /></dd></div>}
            {h.seasonZh && <div><dt>季节</dt><dd><Inline text={h.seasonZh} /></dd></div>}
            {(h.quota ?? d?.tags) !== undefined && <div><dt>名额</dt><dd>{num(h.quota ?? d?.tags)}{h.nonresidentQuota !== undefined ? `（外州 ${h.nonresidentQuota}）` : ''}</dd></div>}
          </dl>
          <button type="button" className={wished ? 'btn on' : 'btn'} onClick={() => plannerActions.toggleWish(h.id)} aria-pressed={wished}>
            {wished ? '已在我的规划里' : '加入我的规划'}
          </button>
        </div>
        <div className="tag-score" style={{ background: scoreColor(s.score) }}>
          <span>综合分</span>
          <b>{s.score === undefined ? '—' : Math.round(s.score)}</b>
          {s.missing.length > 0 && <small>缺 {s.missing.length} 项数据</small>}
        </div>
      </div>

      <div className="metrics">
        <div className="metric">
          <span className="m-label">你的抽中概率{split && access === 'draw' ? `（${who}）` : ''}</span>
          <b className="m-val">{pct(s.raw.odds, s.raw.odds !== undefined && s.raw.odds < 0.1 ? 1 : 0)}</b>
          <span className="m-note">
            {access !== 'draw'
              ? '不用抽签'
              : !d
                ? split ? `没有${who}的抽签数据` : '暂无抽签数据'
                : s.raw.odds === undefined
                  ? d.minPointsDrawn !== undefined && (points ?? 0) === d.minPointsDrawn
                    ? `${d.year} 年最低 ${d.minPointsDrawn} 分中签：正好 ${d.minPointsDrawn} 分的人中了一部分，没公布比例；多 1 分就稳中`
                    : `${d.year} 年${d.applicants === 0 ? `没有${who}首选申请人` : '数据不全'}，无法估算`
                  : d.tags === 0
                    ? `${d.year} 年${who} ${num(d.applicants)} 人首选申请，没有人中签`
                : weighted
                  ? (d.byPoints?.length ?? 0) > 0 && d.weighting === 'squared-points'
                    ? d.weightFormula === 'one-plus-squared'
                      ? `积分平方加权抽签（申请时再买 1 分，机会数 = 1 + 分数²）· 按你现有的 ${points ?? 0} 分 · 用 ${d.year} 年各积分档申请人数推算`
                      : d.weightFormula === 'cubed'
                        ? `积分立方加权${d.tiers?.length ? `、分档抽签（${d.tiers.map((t) => `${t.minPoints} 分以上`).join(' → ')}）` : ''}，档内机会数 =（分数 + 1）³ · 按你的 ${points ?? 0} 分 · 用 ${d.year} 年各积分档申请人数推算`
                      : d.weightFormula === 'doubled-then-cubed'
                        ? `积分加权抽签（机会数：0 分 1 次，1–3 分 1 + 2×分数，4 分起 1 + 分数³）· 按你的 ${points ?? 0} 分 · 用 ${d.year} 年各积分档申请人数推算`
                        : `积分平方加权抽签 · 按你的 ${points ?? 0} 分 · ${d.year} 年数据`
                    : (d.byPoints?.length ?? 0) > 0
                      ? `积分加权抽签 · 按你的 ${points ?? 0} 分 · ${d.year} 年这一积分档的实际中签率`
                      : `按积分加权的随机抽签 · 没公布各积分档数据，这是所有申请人的平均中签率（积分少的人更低）· ${counts}`
                  : d.pointsUnpublished
                    ? `偏好积分抽签（分高先中）· 没公布各积分档数据，这是所有申请人的平均中签率（积分少的人更低）· ${counts}`
                  : !usesPoints
                    ? `随机抽签，不看积分 · 单次申请的中签率 · ${counts}`
                    : d.randomPool === 'no-points'
                      ? (points ?? 0) <= 0
                        ? `75% 按偏好分、25% 只在没有分也不买分的人里随机抽 · ${d.year} 年：不买分 ${pct(noPointsOdds(d), 1)}；买分进 0 分档 ${pct(rateAt(d, 0), 1)}，下一年有 1 分时 ${pct(rateAt(d, 1), 1)}`
                        : `偏好分抽签 · 按你的 ${points} 分 · ${d.year} 年这一档的中签率（有分的人不进 25% 随机池）`
                    : d.randomWeight
                      ? d.preferenceShare === 0
                        ? `加权随机抽签（机会数 = 积分 + 1）· 按你的 ${points ?? 0} 分 · 用 ${d.year} 年各积分档申请人数推算`
                        : `奖励积分抽签 · 按你的 ${points ?? 0} 分 · 用 ${d.year} 年各积分档申请人数按 DWR 规则推算（积分轮 + 随机轮）`
                      : cut
                        ? cut.drawn === cut.applicants && cut.points === 0
                          ? `按你的 ${points ?? 0} 分 · ${d.year} 年第一志愿的人全部中签`
                          : `按你的 ${points ?? 0} 分 · ${d.year} 年：${cut.points + 1} 分及以上全中，正好 ${cut.points} 分的 ${num(cut.applicants)} 人中了 ${num(cut.drawn!)} 人${cut.points > 0 ? '，更少的没中' : ''}`
                      : `按你的 ${points ?? 0} 分 · ${d.year} 年数据${d.minPointsDrawn !== undefined ? ` · 最低中签 ${d.minPointsDrawn} 分` : ''}`}
          </span>
        </div>
        {s.raw.perHunter !== undefined ? (
          <div className="metric">
            <span className="m-label">平均每人猎获</span>
            <b className="m-val">{s.raw.perHunter.toFixed(1)} 只</b>
            <span className="m-note">
              {h.harvest!.year} 年起{h.harvest!.hunterVisits !== undefined ? ` · ${num(h.harvest!.hunterVisits)} 人次` : ''}
              {h.harvest!.harvest !== undefined ? ` · 共 ${num(h.harvest!.harvest)} 只` : ''}
            </span>
          </div>
        ) : (
          <div className="metric">
            <span className="m-label">猎获成功率</span>
            <b className="m-val">{pct(s.raw.success)}</b>
            <span className="m-note">
              {h.harvest ? `${h.harvest.year} 年${h.harvest.hunters !== undefined ? ` · ${num(h.harvest.hunters)} 人` : ''}${h.harvest.harvest !== undefined ? ` · 打到 ${num(h.harvest.harvest)}` : ''}` : '暂无数据'}
              {h.harvest?.successRate !== undefined && h.harvest.hunters !== undefined && h.harvest.hunters < SHRINK_K && ' · 样本很小，综合分里已向平均值拉近'}
            </span>
          </div>
        )}
        <div className="metric">
          <span className="m-label">猎物质量</span>
          <b className="m-val">{h.quality ? `${h.quality.score}/5` : '—'}</b>
          <span className="m-note">{h.quality?.basisZh ?? '暂无可靠依据'}</span>
        </div>
      </div>

      {d?.byPoints && d.byPoints.length > 0 && !cut && <PointsChart draw={d} myPoints={points} />}
      {d && access === 'draw' && pointsMatter(h) && pointsDraw && d.weighting !== 'points' && !d.randomPool && <CreepPanel hunt={h} points={points ?? 0} residency={s.residency} pool={pool} />}
      {d && access === 'draw' && (!usesPoints || (d.weighting === 'points' && !pointsDraw)) && d.preferenceShare === undefined && <LotteryPanel hunt={h} residency={s.residency} />}
      {d?.noteZh && <p className="note"><Inline text={d.noteZh} /></p>}
      {h.harvest?.noteZh && <p className="note"><Inline text={h.harvest.noteZh} /></p>}
      {h.publicLandZh && (
        <p className="note">
          <b>公共土地：</b>
          <Inline text={h.publicLandZh} />
        </p>
      )}
      {h.notesZh && <p className="note"><Inline text={h.notesZh} /></p>}

      {siblings.length > 1 && (
        <section className="siblings">
          <h3>同一区的其他狩猎</h3>
          <ul>
            {siblings
              .filter((x) => x.hunt.id !== h.id)
              .map((x) => (
                <li key={x.hunt.id}>
                  <button type="button" className="link-btn" onClick={() => onSelect(x.hunt.id)}>
                    {huntLabel(x.hunt)} {x.hunt.nameZh ?? ''} · {weaponZh[x.hunt.weapon]} · 综合分 {x.score === undefined ? '—' : Math.round(x.score)}
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}

      {zoneCenter && <Nearby from={zoneCenter} pool={businesses} title="这个区附近" />}

      <label className="note-input">
        <span>我的笔记</span>
        <textarea
          rows={2}
          value={planner.notes[h.id] ?? ''}
          placeholder="比如：去年在这里看到大群，营地在…"
          onChange={(e) => plannerActions.setNote(h.id, e.target.value)}
        />
      </label>

      <Sources sources={h.sources} verifiedAt={h.verifiedAt} />
    </article>
  );
}
