import { useEffect, useMemo, useState } from 'react';
import type { DrawHistory, DrawStats, Hunt } from '../types';
import { loadDrawHistory } from '../data';
import { drawFor, pointKey, type Residency } from '../lib/scoring';
import { fitCreep, fitDrift, observedCutoff, pooledModel, projectYears, projectYearsDrift, type CreepModel, type DriftModel } from '../lib/creep';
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

type Forecast = { kind: 'fit'; m: CreepModel } | { kind: 'drift'; m: DriftModel; trend: Residency };

/** States where the applicant-flow model lost to simpler methods in backtests: they use the pool's cutoff drift. */
const DRIFT_STATES = new Set(['OR']);

function modelFor(h: Hunt, hist: History, residency: Residency, pool: Hunt[]): Forecast | undefined {
  const cur = drawFor(h, residency);
  const key = pointKey(h);
  const same = pool.filter((x) => x.access === 'draw' && pointKey(x) === key && drawFor(x, residency));
  if (DRIFT_STATES.has(h.state)) {
    if (!cur) return undefined;
    // The hunt's own resident trend, shrunk toward similar hunts. Nonresidents are ranked in the same drawing but
    // their tables are small and noisy, so they use the resident trend too (backtested better); else their pool's trend.
    const res = drawFor(h, 'resident') ? fitDrift(seriesFor(h, hist, 'resident'), pool.filter((x) => x.access === 'draw' && pointKey(x) === key && drawFor(x, 'resident')).map((x) => seriesFor(x, hist, 'resident')), 'own+level') : undefined;
    if (res) return { kind: 'drift', m: res, trend: 'resident' };
    const m = fitDrift(seriesFor(h, hist, residency), same.map((x) => seriesFor(x, hist, residency)), 'pool');
    return m && { kind: 'drift', m, trend: residency };
  }
  const own = fitCreep(seriesFor(h, hist, residency));
  if (own || !cur) return own && { kind: 'fit', m: own };
  const others = same.filter((x) => x.id !== h.id && hist.has(x.id)).map((x) => seriesFor(x, hist, residency));
  const m = pooledModel(cur, others);
  return m && { kind: 'fit', m };
}

function useHistory(state: string, speciesId: string): History | undefined {
  const key = `${state}:${speciesId}`;
  const [hist, setHist] = useState<{ key: string; map: History }>();
  useEffect(() => {
    let live = true;
    loadDrawHistory(state, speciesId).then((map) => {
      if (live) setHist({ key, map });
    });
    return () => {
      live = false;
    };
  }, [state, speciesId, key]);
  return hist?.key === key ? hist.map : undefined;
}

const histCutoff = observedCutoff;

/** Mean absolute error of the projected cutoff k years ahead, from the CA premium-deer backtest (2019–2025). */
const DEER_MAE = [0.4, 0.66, 0.89, 1.1];
/** Error k years ahead from a backtest table: never shrinking with k (small samples can dip), extended linearly past its end. */
const extend = (raw: number[]) => {
  const mae = raw.map((_, i) => Math.max(...raw.slice(0, i + 1)));
  const slope = (mae[mae.length - 1] - mae[0]) / Math.max(1, mae.length - 1);
  return (k: number) => mae[k - 1] ?? mae[mae.length - 1] + slope * (k - mae.length);
};
const deerError = extend(DEER_MAE);

/**
 * Oregon drift backtest (ODFW point reports 2017–2026; origins 2018–2025; drift fitted only on years up to the origin):
 * mean absolute error of the projected points-round cutoff 1–3 drawings ahead, by point pool, residency and how
 * competitive the hunt is now (cutoff 1–4 / 5+ points; `all` when a group has too few cases). Nonresident rows
 * project the nonresident cutoff with the hunt's resident trend.
 * Rebuild: python3 -I hunt-work/tools/creep-eval/final.py <repo> (resident) and nr_eval.py <repo> (nonresident).
 */
type Mae = [number, number, number];
const OR_DRIFT_MAE: Record<string, Record<Residency, Partial<Record<'all' | 'cut1-4' | 'cut5', Mae>>>> = {
  bear: { nonresident: { all: [0.34, 0.45, 0.53], 'cut1-4': [0.32, 0.44, 0.51] }, resident: { all: [0.23, 0.32, 0.36], 'cut1-4': [0.19, 0.27, 0.3] } },
  deer: {
    nonresident: { all: [0.92, 1.51, 1.68], 'cut1-4': [0.61, 0.81, 1.19], cut5: [1.69, 2.68, 2.89] },
    resident: { all: [0.42, 0.58, 0.76], 'cut1-4': [0.17, 0.24, 0.33], cut5: [1.09, 1.5, 1.91] },
  },
  'deer-antlerless': {
    nonresident: { all: [1.93, 2.77, 2.23], 'cut1-4': [1.6, 2.04, 1.09], cut5: [2.19, 3.2, 3.24] },
    resident: { all: [0.43, 0.64, 0.91], 'cut1-4': [0.29, 0.4, 0.52], cut5: [0.66, 1.06, 1.58] },
  },
  elk: {
    nonresident: { all: [0.64, 0.83, 0.85], 'cut1-4': [0.47, 0.53, 0.58], cut5: [1.55, 2.16, 2.14] },
    resident: { all: [0.23, 0.32, 0.4], 'cut1-4': [0.17, 0.25, 0.31], cut5: [0.6, 0.75, 0.92] },
  },
  pronghorn: {
    nonresident: { all: [2.04, 2.26, 2.41], 'cut1-4': [1.51, 1.77, 1.2], cut5: [2.09, 2.32, 2.54] },
    resident: { all: [0.65, 0.71, 0.88], 'cut1-4': [0.54, 0.7, 0.83], cut5: [0.68, 0.72, 0.9] },
  },
};
const fmtCut = (c: number) => (Math.abs(c - Math.round(c)) < 0.05 ? String(Math.round(c)) : c.toFixed(1));

function errorFor(h: Hunt, f: Forecast, residency: Residency): ((k: number) => number) | undefined {
  if (f.kind === 'fit') return h.id.startsWith('ca-deer') ? deerError : undefined;
  const t = h.state === 'OR' && h.pointPool ? OR_DRIFT_MAE[h.pointPool]?.[residency] : undefined;
  const d = drawFor(h, residency);
  const c = d && observedCutoff(d);
  const g = c === undefined ? undefined : c >= 5 ? 'cut5' : c >= 1 ? 'cut1-4' : undefined;
  const mae = t && ((g && t[g]) || t.all);
  return mae ? extend(mae) : undefined;
}

interface Props {
  hunt: Hunt;
  points: number;
  residency: Residency;
  pool: Hunt[]; // the state's hunts (to borrow a model from the same point pool)
}

/** Point-creep forecast: past and projected points cutoff vs. your points, plus cumulative draw odds. */
export function CreepPanel({ hunt, points, residency, pool }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const hist = useHistory(hunt.state, hunt.speciesIds[0]);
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
  const err = errorFor(hunt, model, residency);
  const proj = model.kind === 'fit' ? projectYears(d, model.m, points, YEARS) : projectYearsDrift(d, model.m, points, YEARS, err);
  const next = proj[0];
  const within = (n: number) => proj[Math.min(n, proj.length) - 1]?.cumulative ?? 0;
  const catchYear = proj.find((r) => r.cutoff !== undefined && r.points >= r.cutoff);
  const neverCatch = !catchYear && proj.every((r) => r.cutoff !== undefined && r.points < r.cutoff);
  const lastCut = past[past.length - 1];

  // ---- chart geometry
  const W = 780;
  const H = 250;
  const pad = { l: 34, r: 92, t: 16, b: 24 };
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
  const backtested = err !== undefined;
  const band =
    err && projPts.length > 0
      ? [
          ...projPts.map(([yr, c], i) => [yr, c + err(i + 1)] as [number, number]),
          ...[...projPts].reverse().map(([yr, c], i) => [yr, Math.max(0, c - err(projPts.length - i))] as [number, number]),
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
            {next.year} 年预计分数线 <b>{fmtCut(next.cutoff)} 分</b>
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
          {endCut && <text x={sx(endCut[0]) + 6} y={sy(endCut[1]) + 4} className="end">分数线 {fmtCut(endCut[1])}</text>}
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
                {hp.cutoff !== undefined && <span>分数线约 {fmtCut(hp.cutoff)} 分（预测）</span>}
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
        {model.kind === 'fit' ? (
          <>
            模型：没抽中的人每年 +1 分{weighted ? '，抽签权重 =（积分 + 1）²' : ''}；
            {model.m.basis === 'fitted'
              ? `按这个狩猎 ${model.m.pairs} 组相邻年份拟合`
              : `这个狩猎历史数据不足，借用同类狩猎 ${model.m.pairs} 组相邻年份拟合`}
            ，约 {Math.round(model.m.retention * 100)}% 的人第二年继续申请（含从别的狩猎转来的人），每年新进 0 分申请约 {Math.round(model.m.newEntrants)} 人；名额和规则按 {d.year} 年不变。
            {hunt.id.startsWith('ca-deer')
              ? `历年分数线为 CDFW 官方最低中签分（团体平均分可能带小数），${d.year} 年及以后为按申请分布推算。`
              : '分数线按每年申请分布推算，不是官方数字。'}
            {hunt.id.startsWith('ca-deer') ? ' 回测（2019–2025 年加州高级鹿区，对比 CDFW 官方最低中签分）：预测 1 年后平均误差约 0.4 分，3 年后约 0.9 分，与“照抄去年”差不多准，但不会系统性低估积分膨胀。' : ' 这类狩猎没有官方分数线可回测。'}
          </>
        ) : (
          <>
            方法：
            {model.trend === 'resident' && residency === 'nonresident' && '外州和本州在同一抽签里按积分排队，外州样本小、走势太吵，所以用这个狩猎本州分数线的走势：'}
            {model.m.method === 'own+level'
              ? `这个狩猎自己 ${model.m.ownPairs} 组相邻年份的${model.trend === 'resident' ? '本州' : ''}分数线变化，向同一积分池里分数线相近的狩猎（${model.m.poolPairs} 组）拉近`
              : `同一积分池 ${model.m.hunts} 个狩猎、${model.m.poolPairs} 组相邻年份的${residency === 'nonresident' ? '外州' : '本州'}分数线平均变化`}
            ，预计每年 {model.m.perYear >= 0 ? '+' : ''}
            {model.m.perYear.toFixed(2)} 分；把 {d.year} 年{residency === 'nonresident' ? '外州' : '本州'}各积分档的中签率整体每年平移这么多，{err ? '中签概率已按回测误差打了折扣，' : ''}名额和规则按 {d.year} 年不变。历年分数线为积分轮最低中签分（按 ODFW 报告各积分档中签人数）。
            {err
              ? ` 回测（2017–2026 年 ODFW 报告，${residency === 'nonresident' ? '外州' : '本州'}、竞争程度相近的狩猎）：预测 1 年后平均误差约 ${err(1).toFixed(1)} 分，3 年后约 ${err(3).toFixed(1)} 分，基本不偏高也不偏低。加州用的“申请人流动”模型在俄勒冈系统性低估分数线，所以这里不用。`
              : ''}
          </>
        )}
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
                <tr key={r.year}><td>{r.year}</td><td className="n">{r.cutoff !== undefined ? fmtCut(r.cutoff) : '—'}</td><td className="n">{r.points}</td><td className="n">{pct(r.odds, r.odds < 0.1 ? 1 : 0)}</td><td className="n">{pct(r.cumulative, 0)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
