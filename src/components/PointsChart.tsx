import { useState } from 'react';
import type { DrawStats } from '../types';
import { num, pct } from '../lib/format';

/**
 * Applicants per preference-point level (magnitude, one hue). When points-round drawn counts exist,
 * the drawn part is a second, darker segment (legend shown). The user's level gets a blaze outline.
 */
export function PointsChart({ draw, myPoints }: { draw: DrawStats; myPoints?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const data = [...(draw.byPoints ?? [])].filter((r) => r.applicants > 0).sort((a, b) => a.points - b.points);
  if (data.length === 0) return null;
  const hasDrawn = data.some((r) => r.drawn !== undefined);
  // Bonus and weighted draws publish each level's draws from every round; elsewhere the count is the points round's.
  const allRandom = draw.randomWeight !== undefined && draw.preferenceShare === 0; // one weighted lottery (Michigan elk)
  const drawnLabel = allRandom ? '抽中' : draw.randomWeight ? '抽中（两轮合计）' : draw.weighting ? '抽中' : '积分轮抽中';
  const p = myPoints ?? 0;
  const myRow = [...data].reverse().find((r) => r.points <= p)?.points;
  // A merged below-cutoff row (Wyoming "< 14") that spans your level isn't "ahead" of you: count it apart.
  const spans = (r: (typeof data)[number]) => r.lumpBelow !== undefined && p < r.lumpBelow;
  const ahead = data.filter((r) => r.points > p && !spans(r)).reduce((s, r) => s + r.applicants, 0);
  const lump = data.find((r) => r.points > p && spans(r));
  const pointsTags = draw.tags !== undefined ? Math.round(draw.tags * (draw.preferenceShare ?? 1)) : undefined;

  const W = 560;
  const H = 190;
  const pad = { l: 44, r: 8, t: 14, b: 26 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = Math.max(...data.map((r) => r.applicants));
  const slot = iw / data.length;
  const bw = Math.max(3, Math.min(26, slot - 2));
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max].map((t) => Math.round(t));
  const hovered = data.find((r) => r.points === hover);
  const labelEvery = Math.ceil(data.length / 14);

  const barPath = (x: number, v: number, round: boolean) => {
    const h = Math.max((v / max) * ih, v > 0 ? 1.5 : 0);
    if (h <= 0) return '';
    const top = pad.t + ih - h;
    const rad = round ? Math.min(4, bw / 2, h) : 0;
    return `M${x},${pad.t + ih} V${top + rad} Q${x},${top} ${x + rad},${top} H${x + bw - rad} Q${x + bw},${top} ${x + bw},${top + rad} V${pad.t + ih} Z`;
  };

  return (
    <figure className="chart">
      <figcaption>
        {draw.year} 年抽签：各积分档首选志愿申请人数
        <span className="chart-note">
          {hasDrawn && (
            <>
              <i className="sw-bar drawn" /> {drawnLabel} <i className="sw-bar" /> 未抽中 ·{' '}
            </>
          )}
          橙框 = 你的积分档
        </span>
      </figcaption>
      <p className="chart-sub">
        比你积分高的申请人：<b>{num(ahead)}</b>
        {lump && <>（另有 {num(lump.applicants)} 人不到 {lump.lumpBelow} 分，官方没公布细分）</>}
        {allRandom && draw.tags !== undefined ? (
          <> · {num(draw.tags)} 个名额全部加权随机抽（机会数 = 积分 + 1）</>
        ) : pointsTags !== undefined && (
          <>
            {' '}
            · 积分轮名额 <b>{num(pointsTags)}</b>
            {draw.tags !== undefined && pointsTags < draw.tags && <> · 随机轮 {num(draw.tags - pointsTags)}</>}
          </>
        )}
        {draw.order && <> · {draw.order === 'random-first' ? '先抽随机轮' : '先抽积分轮'}</>}
      </p>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${draw.year} 年各积分档申请人数柱状图`}>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="grid" />
              <text x={pad.l - 6} y={y(t) + 4} className="axis" textAnchor="end">
                {t >= 1000 ? `${(t / 1000).toFixed(t >= 10000 ? 0 : 1)}k` : t}
              </text>
            </g>
          ))}
          {data.map((r, i) => {
            const x = pad.l + i * slot + (slot - bw) / 2;
            const drawn = r.drawn ?? 0;
            const isMe = r.points === myRow;
            const showLabel = i % labelEvery === 0 || isMe;
            return (
              <g key={r.points} onMouseEnter={() => setHover(r.points)} onMouseLeave={() => setHover(null)}>
                <rect x={pad.l + i * slot} y={pad.t} width={slot} height={ih} fill="transparent" />
                <path d={barPath(x, r.applicants, true)} className={hover === r.points ? 'bar hot' : 'bar'} />
                {hasDrawn && drawn > 0 && (
                  <path
                    d={barPath(x, drawn, drawn === r.applicants)}
                    className="bar drawn"
                    transform={drawn < r.applicants ? undefined : undefined}
                  />
                )}
                {isMe && (
                  <rect
                    x={x - 2}
                    y={y(r.applicants) - 2}
                    width={bw + 4}
                    height={pad.t + ih - y(r.applicants) + 2}
                    className="bar-me"
                    rx={3}
                  />
                )}
                {showLabel && (
                  <text x={x + bw / 2} y={H - 8} className={isMe ? 'axis me' : 'axis'} textAnchor="middle">
                    {r.lumpBelow !== undefined ? `<${r.lumpBelow}` : r.points}
                  </text>
                )}
              </g>
            );
          })}
          <line x1={pad.l} x2={W - pad.r} y1={pad.t + ih} y2={pad.t + ih} className="baseline" />
        </svg>
        {hovered && (
          <div className="tip" role="status">
            <b>{hovered.lumpBelow !== undefined ? `不到 ${hovered.lumpBelow} 分（合并一档）` : `${hovered.points} 分`}</b> · 申请 {num(hovered.applicants)}
            {hovered.drawn !== undefined && ` · ${drawnLabel} ${num(hovered.drawn)}（${pct(hovered.drawn / hovered.applicants, 0)}）`}
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>查看表格</summary>
        <table>
          <thead>
            <tr>
              <th>积分</th>
              <th className="n">申请人数</th>
              {hasDrawn && <th className="n">{drawnLabel}</th>}
            </tr>
          </thead>
          <tbody>
            {[...data].reverse().map((r) => (
              <tr key={r.points} className={r.points === myRow ? 'me' : undefined}>
                <td>{r.lumpBelow !== undefined ? `<${r.lumpBelow}` : r.points}</td>
                <td className="n">{num(r.applicants)}</td>
                {hasDrawn && <td className="n">{num(r.drawn)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
