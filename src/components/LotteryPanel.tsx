import { useState } from 'react';
import type { DrawStats, Hunt } from '../types';
import { seriesFor, useHistory } from '../lib/history';
import type { Residency } from '../lib/scoring';
import { num, pct } from '../lib/format';
import { Inline } from './Markdown';

const LINE = '#2A6FB0';
const RECENT = 3; // years averaged for the "if you keep applying" estimate

/** A pool's realized odds that year: drawn ÷ applicants where published, else tags ÷ applicants, else the agency's "1 in N". */
function rateOf(d: DrawStats): number | undefined {
  if (!d.applicants) return d.oneIn !== undefined ? Math.min(1, 1 / d.oneIn) : undefined;
  if (d.drawn !== undefined) return Math.min(1, d.drawn / d.applicants);
  if (d.tags !== undefined) return Math.min(1, d.tags / d.applicants);
  return undefined;
}

const NICE = [0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1];
const fmt = (r: number) => pct(r, r > 0 && r < 0.01 ? 2 : r > 0 && r < 0.1 ? 1 : 0);

interface Props {
  hunt: Hunt;
  residency: Residency;
}

/** Year-by-year odds for a pure lottery (no points), plus the chance of drawing at least once if you keep applying. */
export function LotteryPanel({ hunt, residency }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const hist = useHistory(hunt.state, hunt.speciesIds[0]);
  if (!hist || !hist.has(hunt.id)) return null;
  // Pure lotteries only, judged on your own drawing (Wyoming residents draw at random where nonresidents use points).
  const series = seriesFor(hunt, hist, residency);
  // Also weighted draws with no per-point table (Oklahoma, Washington): only the yearly average per application is known.
  if (series.some((x) => x.preferenceShare !== undefined || x.byPoints?.length || (x.weighting && x.weighting !== 'points'))) return null;
  const weighted = series.some((x) => x.weighting === 'points');
  const pref = series.some((x) => x.pointsUnpublished);
  const rows = series
    .map((d) => ({ d, r: rateOf(d) }))
    .filter((x): x is { d: DrawStats; r: number } => x.r !== undefined)
    .sort((a, b) => a.d.year - b.d.year);
  if (rows.length < 2) return null;

  // One drawing for everyone (no separate nonresident pool): the counts are all applicants.
  const shared = !hunt.drawNonresident && hunt.draw?.pool === undefined;
  const who = shared ? '' : residency === 'nonresident' ? '外州' : '本州';
  const cur = rows[rows.length - 1];
  const recent = rows.slice(-RECENT);
  const p = recent.reduce((s, x) => s + x.r, 0) / recent.length;
  const within = (n: number) => 1 - (1 - p) ** n;
  const first = rows[0];
  // Kentucky elk: only "1/N" is published, no counts.
  const ratioOnly = rows.every((x) => !x.d.applicants && x.d.oneIn !== undefined);
  const oneIn = (d: DrawStats) => `1/${num(d.oneIn)}`;

  // ---- chart geometry
  const W = 780;
  const H = 220;
  const pad = { l: 44, r: 64, t: 16, b: 24 };
  const x0 = first.d.year;
  const x1 = cur.d.year;
  const ymax = NICE.find((v) => v >= Math.max(...rows.map((x) => x.r)) * 1.1) ?? 1;
  const sx = (yr: number) => pad.l + ((yr - x0) / Math.max(1, x1 - x0)) * (W - pad.l - pad.r);
  const sy = (v: number) => pad.t + (1 - v / ymax) * (H - pad.t - pad.b);
  const path = rows.map((x, i) => `${i ? 'L' : 'M'}${sx(x.d.year).toFixed(1)},${sy(x.r).toFixed(1)}`).join(' ');
  const yTicks = [0, ymax / 2, ymax];
  const xTicks = rows.map((x) => x.d.year).filter((y, i, a) => i === 0 || i === a.length - 1 || ((y - x0) % 2 === 0 && x1 - y >= 2));
  const h = hover !== null ? rows.find((x) => x.d.year === hover) : undefined;

  return (
    <section className="creep" aria-labelledby="lottery-h">
      <h3 id="lottery-h">历年抽签{who && `（${who}）`}</h3>
      <p className="creep-lede">
        {ratioOnly ? (
          <>{cur.d.year} 年{who}官方中签率 <b>{oneIn(cur.d)}</b>（{fmt(cur.r)}）</>
        ) : (
          <>
            {cur.d.year} 年{who}申请 {num(cur.d.applicants)} {weighted ? "份" : "人"}
            {cur.d.drawn !== undefined ? `，抽中 ${num(cur.d.drawn)} 人` : ''}，中签率 <b>{fmt(cur.r)}</b>
          </>
        )}
        {first.d.year < cur.d.year ? `（${first.d.year} 年 ${fmt(first.r)}）` : ''}。
        {weighted ? '按积分加权（没中的人每年多一次机会），没有公布各积分档数据，这是每份申请的平均中签率' : pref ? '偏好积分抽签（分高先中），没有公布各积分档数据，这是所有申请人的平均中签率' : '纯抽签、不攒分'}；按近 {recent.length} 年平均 {fmt(p)} 每年都申请{weighted || pref ? '（不计积分增加的好处）' : ''}：3 年内至少抽中一次{' '}
        <b>{pct(within(3), 0)}</b> · 5 年内 <b>{pct(within(5), 0)}</b> · 10 年内 <b>{pct(within(10), 0)}</b>
      </p>

      <div className="creep-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${who}历年中签率，${x0}–${x1}`} onMouseLeave={() => setHover(null)}>
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} className="grid" />
              <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" className="axis">{fmt(t)}</text>
            </g>
          ))}
          {xTicks.map((y) => (
            <text key={y} x={sx(y)} y={H - 6} textAnchor="middle" className="axis">{y}</text>
          ))}
          {hover !== null && <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={H - pad.b} className="cross" />}
          <path d={path} stroke={LINE} className="ln" />
          {rows.map((x) => <circle key={x.d.year} cx={sx(x.d.year)} cy={sy(x.r)} r={4} fill={LINE} className="dot" />)}
          <text x={sx(cur.d.year) + 8} y={sy(cur.r) + 4} className="end">{fmt(cur.r)}</text>
          {rows.map((x) => (
            <rect key={x.d.year} x={sx(x.d.year) - 14} y={pad.t} width={28} height={H - pad.t - pad.b} className="hit" onMouseEnter={() => setHover(x.d.year)} />
          ))}
        </svg>
        {h && (
          <div className="chart-tip" style={{ left: `${(sx(h.d.year) / W) * 100}%` }}>
            <b>{h.d.year}</b>
            {ratioOnly ? <span>官方 {oneIn(h.d)}</span> : <span>{who}申请 {num(h.d.applicants)}{h.d.drawn !== undefined ? ` · 抽中 ${num(h.d.drawn)}` : ''}</span>}
            {h.d.tags !== undefined && <span>名额 {num(h.d.tags)}</span>}
            <span>中签率 {fmt(h.r)}</span>
          </div>
        )}
      </div>

      <p className="chart-sub">
        {ratioOnly ? `中签率 = 官方每年公布的${who}「1/N」（没有公布申请人数）。` : weighted ? `中签率 = 当年名额 ÷ ${who}申请数（官方抽签统计）。` : `中签率 = 当年${who}抽中人数 ÷ ${who}申请人数（官方抽签结果）。`}“至少抽中一次”假设名额和申请人数保持近 {recent.length} 年的水平，只是参考。
        {hist.get(hunt.id)?.noteZh ? <> <Inline text={hist.get(hunt.id)!.noteZh!} /></> : ''}
      </p>

      <details className="more">
        <summary>逐年数字</summary>
        <div className="table-wrap">
          <table className="fees">
            <thead>
              <tr><th>年份</th><th className="n">名额</th><th className="n">{who}申请</th><th className="n">{who}抽中</th><th className="n">中签率</th></tr>
            </thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.d.year}>
                  <td>{x.d.year}</td>
                  <td className="n">{x.d.tags !== undefined ? num(x.d.tags) : '—'}</td>
                  <td className="n">{num(x.d.applicants)}</td>
                  <td className="n">{x.d.drawn !== undefined ? num(x.d.drawn) : '—'}</td>
                  <td className="n">{ratioOnly ? `${oneIn(x.d)}（${fmt(x.r)}）` : fmt(x.r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
