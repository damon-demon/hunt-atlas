import { useEffect, useMemo, useState } from 'react';
import type { DrawHistory, DrawStats, Hunt } from '../types';
import { loadDrawHistory } from '../data';
import { drawFor, pointKey, type Residency } from '../lib/scoring';
import { cutoffPoints, fitCreep, pooledModel, projectYears, type CreepModel } from '../lib/creep';
import { pct } from '../lib/format';

const CUT = '#2A6FB0';
const ME = '#E8590C';
const YEARS = 10;

type History = Map<string, DrawHistory>;

/** Past years + current drawing for the applicant's residency (nonresident history only where it's kept apart). */
function seriesFor(h: Hunt, hist: History, residency: Residency): DrawStats[] {
  const cur = drawFor(h, residency);
  const past = hist.get(h.id);
  const years = cur && cur === h.drawNonresident ? (past?.yearsNonresident ?? []) : (past?.years ?? []);
  return [...years, ...(cur ? [cur] : [])];
}

function modelFor(h: Hunt, hist: History, residency: Residency, pool: Hunt[]): CreepModel | undefined {
  const own = fitCreep(seriesFor(h, hist, residency));
  const cur = drawFor(h, residency);
  if (own || !cur) return own;
  const key = pointKey(h);
  const others = pool
    .filter((x) => x.id !== h.id && x.access === 'draw' && pointKey(x) === key && hist.has(x.id))
    .map((x) => seriesFor(x, hist, residency));
  return pooledModel(cur, others);
}

function useHistory(state: string): History | undefined {
  const [hist, setHist] = useState<{ state: string; map: History }>();
  useEffect(() => {
    let live = true;
    loadDrawHistory(state).then((map) => {
      if (live) setHist({ state, map });
    });
    return () => {
      live = false;
    };
  }, [state]);
  return hist?.state === state ? hist.map : undefined;
}

const histCutoff = (d: DrawStats) => d.minPointsDrawn ?? cutoffPoints(d);

/** Mean absolute error of the projected cutoff k years ahead, from the CA premium-deer backtest (2019–2025). */
const DEER_MAE = [0.4, 0.66, 0.89, 1.1];
const deerError = (k: number) => DEER_MAE[k - 1] ?? DEER_MAE[DEER_MAE.length - 1] + 0.22 * (k - DEER_MAE.length);

interface Props {
  hunt: Hunt;
  points: number;
  residency: Residency;
  pool: Hunt[]; // the state's hunts (to borrow a model from the same point pool)
}

/** Point-creep forecast: past and projected points cutoff vs. your points, plus cumulative draw odds. */
export function CreepPanel({ hunt, points, residency, pool }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const hist = useHistory(hunt.state);
  const model = useMemo(() => (hist ? modelFor(hunt, hist, residency, pool) : undefined), [hunt, hist, residency, pool]);
  const d = drawFor(hunt, residency);
  if (!d || hunt.access !== 'draw') return null;
  const weighted = d.weighting === 'squared-points';
  if (!hist) {
    return (
      <section className="creep">
        <h3>积分膨胀预测</h3>
        <p className="note">正在载入历年抽签数据…</p>
      </section>
    );
  }
  if (!model) {
    return (
      <section className="creep">
        <h3>积分膨胀预测</h3>
        <p className="note">这个狩猎还没有足够的历年抽签数据，暂不预测。</p>
      </section>
    );
  }

  const past = seriesFor(hunt, hist, residency)
    .map((x) => ({ year: x.year, cutoff: histCutoff(x) }))
    .filter((x): x is { year: number; cutoff: number } => x.cutoff !== undefined);
  const proj = projectYears(d, model, points, YEARS);
  const next = proj[0];
  const within = (n: number) => proj[Math.min(n, proj.length) - 1]?.cumulative ?? 0;
  const catchYear = proj.find((r) => r.cutoff !== undefined && r.points >= r.cutoff);
  const neverCatch = !catchYear && proj.every((r) => r.cutoff !== undefined && r.points < r.cutoff);
  const lastCut = past[past.length - 1];

  // ---- chart geometry
  const W = 780;
  const H = 250;
  const pad = { l: 34, r: 70, t: 16, b: 24 };
  const years = [...past.map((x) => x.year), ...proj.map((x) => x.year)];
  const x0 = Math.min(...years);
  const x1 = Math.max(...years);
  const ymax = Math.max(1, ...past.map((x) => x.cutoff), ...proj.map((x) => Math.max(x.cutoff ?? 0, x.points))) + 1;
  const sx = (yr: number) => pad.l + ((yr - x0) / Math.max(1, x1 - x0)) * (W - pad.l - pad.r);
  const sy = (v: number) => pad.t + (1 - v / ymax) * (H - pad.t - pad.b);
  const line = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? 'L' : 'M'}${sx(a).toFixed(1)},${sy(b).toFixed(1)}`).join(' ');
  const pastLine = line(past.map((x) => [x.year, x.cutoff]));
  const projPts: [number, number][] = proj.filter((r) => r.cutoff !== undefined).map((r) => [r.year, r.cutoff!]);
  const projLine = line([...(lastCut ? [[lastCut.year, lastCut.cutoff] as [number, number]] : []), ...projPts]);
  const meLine = line(proj.map((r) => [r.year, r.points]));
  const yTicks = Array.from(new Set([0, Math.round(ymax / 2), Math.round(ymax)]));
  const xTicks: number[] = [d.year];
  for (const y of [x0, x1, ...years.filter((y) => (y - x0) % 3 === 0)]) if (xTicks.every((t) => Math.abs(t - y) >= 2)) xTicks.push(y);
  const backtested = hunt.id.startsWith('ca-deer');
  const band =
    backtested && projPts.length > 0
      ? [
          ...projPts.map(([yr, c], i) => [yr, c + deerError(i + 1)] as [number, number]),
          ...[...projPts].reverse().map(([yr, c], i) => [yr, Math.max(0, c - deerError(projPts.length - i))] as [number, number]),
        ]
      : [];
  const hp = hover !== null ? proj.find((r) => r.year === hover) : undefined;
  const hh = hover !== null ? past.find((r) => r.year === hover) : undefined;
  const endCut = projPts[projPts.length - 1];
  const endMe = proj[proj.length - 1];

  return (
    <section className="creep" aria-labelledby="creep-h">
      <h3 id="creep-h">积分膨胀预测</h3>
      <p className="creep-lede">
        {weighted && <>积分平方加权抽签，没有分数线。</>}
        {next.cutoff !== undefined && (
          <>
            {next.year} 年预计分数线 <b>{next.cutoff} 分</b>
            {lastCut ? `（${lastCut.year} 年 ${lastCut.cutoff} 分）` : ''}。
          </>
        )}
        你现在 {points} 分，每年都申请：{next.year} 年 <b>{pct(next.odds, next.odds < 0.1 ? 1 : 0)}</b> · 3 年内 <b>{pct(within(3), 0)}</b> · 5 年内{' '}
        <b>{pct(within(5), 0)}</b> · 10 年内 <b>{pct(within(10), 0)}</b>
      </p>
      {catchYear && <p className="creep-flag ok">预计 {catchYear.year} 年你的积分能追上分数线（那年 {catchYear.points} 分）。</p>}
      {neverCatch && (
        <p className="creep-flag warn">
          分数线涨得和你攒分一样快：10 年内按积分追不上，主要靠随机轮（每年约 {pct(proj[proj.length - 1].odds, 1)}）。
        </p>
      )}

      {!weighted && (
      <>
      <div className="creep-legend" aria-hidden="true">
        <span><i style={{ background: CUT }} />分数线（实线历年，虚线预测{backtested ? '，浅色带为回测平均误差' : ''}）</span>
        <span><i style={{ background: ME }} />你的积分</span>
      </div>
      <div className="creep-chart">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`历年与预测分数线，以及你的积分，${x0}–${x1}`} onMouseLeave={() => setHover(null)}>
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} className="grid" />
              <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" className="axis">{t}</text>
            </g>
          ))}
          {xTicks.map((y) => (
            <text key={y} x={sx(y)} y={H - 6} textAnchor="middle" className="axis">{y}</text>
          ))}
          <line x1={sx(d.year)} x2={sx(d.year)} y1={pad.t} y2={H - pad.b} className="now" />
          {hover !== null && <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={H - pad.b} className="cross" />}
          {band.length > 0 && <path d={`${line(band)} Z`} fill={CUT} className="band" />}
          {proj.length > 4 && <text x={sx(proj[4].year)} y={pad.t + 10} className="axis">往后仅供参考 →</text>}
          <path d={pastLine} stroke={CUT} className="ln" />
          <path d={projLine} stroke={CUT} className="ln dash" />
          <path d={meLine} stroke={ME} className="ln" />
          {past.map((p) => <circle key={p.year} cx={sx(p.year)} cy={sy(p.cutoff)} r={4} fill={CUT} className="dot" />)}
          {catchYear && <circle cx={sx(catchYear.year)} cy={sy(catchYear.points)} r={5} fill={ME} className="dot" />}
          {endCut && <text x={sx(endCut[0]) + 6} y={sy(endCut[1]) + 4} className="end">分数线 {endCut[1]}</text>}
          <text x={sx(endMe.year) + 6} y={sy(endMe.points) + (endCut && Math.abs(sy(endMe.points) - sy(endCut[1])) < 14 ? 16 : 4)} className="end">
            你 {endMe.points}
          </text>
          {years.map((y) => (
            <rect key={y} x={sx(y) - 10} y={pad.t} width={20} height={H - pad.t - pad.b} className="hit" onMouseEnter={() => setHover(y)} />
          ))}
        </svg>
        {hover !== null && (hp || hh) && (
          <div className="chart-tip" style={{ left: `${(sx(hover) / W) * 100}%` }}>
            <b>{hover}</b>
            {hh && <span>分数线 {hh.cutoff} 分（历年）</span>}
            {hp && (
              <>
                {hp.cutoff !== undefined && <span>分数线约 {hp.cutoff} 分（预测）</span>}
                <span>你 {hp.points} 分 · 当年 {pct(hp.odds, hp.odds < 0.1 ? 1 : 0)}</span>
                <span>累计 {pct(hp.cumulative, 0)}</span>
              </>
            )}
          </div>
        )}
      </div>
      </>
      )}

      <p className="chart-sub">
        模型：没抽中的人每年 +1 分{weighted ? '，抽签权重 =（积分 + 1）²' : ''}；
        {model.basis === 'fitted'
          ? `按这个狩猎 ${model.pairs} 组相邻年份拟合`
          : `这个狩猎历史数据不足，借用同类狩猎 ${model.pairs} 组相邻年份拟合`}
        ，约 {Math.round(model.retention * 100)}% 的人第二年继续申请（含从别的狩猎转来的人），每年新进 0 分申请约 {Math.round(model.newEntrants)} 人；名额和规则按 {d.year} 年不变。
        {backtested
          ? `历年分数线为 CDFW 官方最低中签分（团体平均分可能带小数），${d.year} 年及以后为按申请分布推算。`
          : '分数线按每年申请分布推算，不是官方数字。'}
        {backtested ? ' 回测（2019–2025 年加州高级鹿区，对比 CDFW 官方最低中签分）：预测 1 年后平均误差约 0.4 分，3 年后约 0.9 分，与“照抄去年”差不多准，但不会系统性低估积分膨胀。' : ' 这类狩猎没有官方分数线可回测。'}
      </p>

      <details className="more">
        <summary>逐年数字</summary>
        <div className="table-wrap">
          <table className="fees">
            <thead>
              <tr><th>年份</th><th className="n">分数线</th><th className="n">你的积分</th><th className="n">当年概率</th><th className="n">累计</th></tr>
            </thead>
            <tbody>
              {past.map((p) => (
                <tr key={`p${p.year}`}><td>{p.year}（历年）</td><td className="n">{p.cutoff}</td><td className="n">—</td><td className="n">—</td><td className="n">—</td></tr>
              ))}
              {proj.map((r) => (
                <tr key={r.year}><td>{r.year}</td><td className="n">{r.cutoff ?? '—'}</td><td className="n">{r.points}</td><td className="n">{pct(r.odds, r.odds < 0.1 ? 1 : 0)}</td><td className="n">{pct(r.cumulative, 0)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
