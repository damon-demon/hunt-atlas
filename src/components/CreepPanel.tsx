import { useMemo, useState } from 'react';
import type { DrawStats, Hunt } from '../types';
import { seriesFor, useHistory, type History } from '../lib/history';
import { accessFor, drawFor, pointKey, type Residency } from '../lib/scoring';
import { fitCreep, fitDrift, observedCutoff, pooledModel, projectYears, projectYearsDrift, staticModel, type CreepModel, type DriftModel } from '../lib/creep';
import { pct } from '../lib/format';

const CUT = '#2A6FB0';
const ME = '#E8590C';
const YEARS = 10;

type Forecast = { kind: 'fit'; m: CreepModel } | { kind: 'drift'; m: DriftModel; trend: Residency };

/** States where the applicant-flow model lost to simpler methods in backtests: they use the pool's cutoff drift. */
const DRIFT_STATES = new Set(['OR', 'UT', 'WY', 'GA']);
/**
 * Whose cutoff trend a nonresident forecast follows, by state (backtested): Oregon's nonresident tables are small and
 * noisy, so the hunt's resident trend; Utah's nonresident cutoffs rise faster than residents', and the nonresident
 * pool's average change is unbiased (2019–2024 origins, 1–3 years ahead: −0.2 to +0.1 points vs −0.6 to −1.3).
 */
const NR_TREND: Record<string, 'resident' | 'pool'> = { OR: 'resident', UT: 'pool', WY: 'pool', GA: 'resident' }; // GA: one shared drawing

/**
 * Weighted draws where holding this year's field fixed (only your points rise) beat the applicant-flow model 1–3 drawings
 * ahead: per-level odds error, applicant-weighted, without knowing next year's licenses. Rows: [1 yr, 3 yr, 3-yr bias]
 * and the flow model's [1 yr, 3 yr], in percentage points. MT 2019–2026 FWP tables; SD 2022–2026 GFP Draw Statistics.
 * The flow model assumes every loser carries a point forward; in these states many applicants skip buying one.
 */
const STATIC_FIT: Record<string, { src: string; resident: number[]; nonresident: number[]; flow: Record<Residency, number[]> }> = {
  MT: { src: '2019–2026 年 FWP 各积分档抽签结果', resident: [3.3, 4.9, 3.5], nonresident: [8.9, 13.2, 9.9], flow: { resident: [3.8, 6.0], nonresident: [14.8, 32.1] } },
  SD: { src: '2022–2026 年 GFP Draw Statistics', resident: [3.8, 8.6, 6.7], nonresident: [7.0, 12.8, -4.2], flow: { resident: [5.4, 15.3], nonresident: [9.7, 17.5] } },
};

/**
 * Preference draws where points are statewide (applicants switch areas freely), so one area's applicant flow can't be
 * fitted: the field is held fixed instead. MN bear: 2016–2025 DNR minimum levels drawn, 15 BMUs, origins 2018–2024 —
 * static cutoff error 0.20 / 0.34 / 0.50 points 1 / 2 / 3 drawings ahead (bias −0.1 / −0.2 / −0.4: cutoffs creep up),
 * the pool's cutoff drift 0.30 / 0.46 / 0.58. The flow model (one per-level year pair) projects falling cutoffs.
 * IA: one published year (2026), no backtest possible.
 */
const STATIC_NOTE: Record<string, (h: Hunt) => string> = {
  MN: (h) =>
    h.pointPool === 'bear'
      ? '回测（2016–2025 年 DNR 黑熊状况报告，15 个配额区的最低中签级）：1 年后分数线平均差约 0.2 分，3 年后约 0.5 分（多数区分数线在慢慢涨，模型略偏乐观），比按历年分数线趋势外推（0.3 / 0.6 分）准。“申请人流动”模型不适用：熊积分全州通用、可以随时换区，另有 5,000 多人只攒分（Area 99），按单个配额区拟合会得出分数线逐年下降，和 2016–2025 年普遍上升相反。'
      : '鹿抽签只有 2024–2025 两年分档数据，没法回测；积分全州通用、可以随时换 DPA，按单个区拟合申请人流动不可靠，所以按今年的申请人分布不变来算。',
  IA: () =>
    'DNR 只公布了 2026 年一年的分档结果，没法回测；积分全州通用（各区、枪猎和弓猎共用一个积分），可以随时换区。只买分不申请的人不在 DNR 的统计里，他们以后申请时会把分数线推高，所以这个预测偏乐观。',
  MI: () =>
    'DNR 网页只公布了 2026 年一年的各机会档数据，没法回测。密歇根叫“机会”（chances），本站的“分” = 机会数 − 1（今年申请那一次不算）；没抽中的人每年都多一次机会，所以实际竞争会比“其他人不变”更激烈，预测偏乐观。',
};

function modelFor(h: Hunt, hist: History, residency: Residency, pool: Hunt[]): Forecast | undefined {
  const cur = drawFor(h, residency);
  const key = pointKey(h);
  // Pool hunts this residency draws for (WY general licenses: residents buy them, nonresidents draw).
  const same = pool.filter((x) => accessFor(x, residency) === 'draw' && pointKey(x) === key && drawFor(x, residency));
  // The static forecast needs the per-level table (a published cutoff alone can't be carried forward).
  if (STATIC_FIT[h.state] || STATIC_NOTE[h.state]) return cur && cur.tags !== undefined && (cur.byPoints?.length ?? 0) > 0 ? { kind: 'fit', m: staticModel() } : undefined;
  if (DRIFT_STATES.has(h.state)) {
    if (!cur) return undefined;
    // The hunt's own resident trend, shrunk toward similar hunts. Nonresidents are ranked in the same drawing but
    // their tables are small and noisy, so they use the resident trend too (backtested better); else their pool's trend.
    const useRes = residency === 'resident' || NR_TREND[h.state] !== 'pool';
    const res = useRes && drawFor(h, 'resident') ? fitDrift(seriesFor(h, hist, 'resident'), pool.filter((x) => x.access === 'draw' && pointKey(x) === key && drawFor(x, 'resident')).map((x) => seriesFor(x, hist, 'resident')), 'own+level') : undefined;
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
type MaeTable = Record<string, Partial<Record<Residency, Partial<Record<'all' | 'cut0' | 'cut1-4' | 'cut5', Mae>>>>>;
const OR_DRIFT_MAE: MaeTable = {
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
/**
 * Utah drift backtest (DWR draw results 2017–2026, cutoffs from each year's applicants per point level under R657-62-8;
 * origins 2019–2024, fitted only on years up to the origin): mean absolute error of the points-round cutoff 1–3 drawings
 * ahead. Residents: the hunt's own trend shrunk toward its pool, by pool. Nonresidents: the nonresident pool average
 * (366 / 268 / 170 cases). `*` = every bonus pool. The applicant-flow model ran 1–2 points low here, like Oregon.
 * Rebuild: the ut backtests in hunt-work/notes/UT-FOLLOWUPS.md.
 */
const UT_DRIFT_MAE: MaeTable = {
  '*': { resident: { all: [1.33, 1.64, 2.01] }, nonresident: { all: [1.42, 1.78, 1.73] } },
  'le-deer': { resident: { all: [1.48, 1.81, 2.27] } },
  'le-elk': { resident: { all: [1.66, 1.99, 2.34] } },
  'le-pronghorn': { resident: { all: [0.89, 1.1, 1.34] } },
  'le-bear': { resident: { all: [1.2, 1.63, 2.03] } },
  'oial-moose': { resident: { all: [0.48, 0.67, 0.58] } },
  'oial-desert-bighorn': { resident: { all: [0.75, 0.89, 1.07] } },
  'oial-rocky-mountain-bighorn': { resident: { all: [0.96, 0.79, 1.19] } },
  'oial-mountain-goat': { resident: { all: [1.03, 1.08, 1.35] } },
  // Preference pools (strict points order; same drift method).
  'antlerless-elk': { resident: { all: [0.61, 0.74, 0.87] }, nonresident: { all: [0.77, 0.98, 1.05] } },
  'antlerless-deer': { resident: { all: [0.62, 0.78, 1.25] }, nonresident: { all: [0.62, 0.78, 1.25] } }, // one shared pool
  'doe-pronghorn': { resident: { all: [0.42, 0.57, 0.76] }, nonresident: { all: [1.39, 1.38, 0.78] } },
  // General deer: 53/15/8 nonresident cases; too few resident (9/3/0) or dedicated-hunter ones, so they borrow these.
  'general-deer': { resident: { all: [0.41, 0.51, 0.63] }, nonresident: { all: [0.41, 0.51, 0.63] } },
  'dedicated-hunter': { resident: { all: [0.41, 0.51, 0.63] }, nonresident: { all: [0.41, 0.51, 0.63] } },
};
/**
 * Wyoming drift backtest (WGFD draw reports 2021–2026; origins 2022–2025; nonresident pool average): nonresident
 * deer, elk and antelope have points (residents draw at random); moose and sheep below. The applicant-flow model was no better and can't be
 * fitted on many hunts, because WGFD prints everyone below the cutoff as one row.
 */
const WY_DRIFT_MAE: MaeTable = {
  '*': { nonresident: { all: [1.2, 1.5, 1.6] } },
  'nr-elk': { nonresident: { all: [1.2, 1.37, 1.5] } },
  'nr-deer': { nonresident: { all: [1.03, 1.86, 1.75] } },
  'nr-antelope': { nonresident: { all: [1.47, 1.73, 1.71] } },
  // Moose and sheep: residents have points too (own trend shrunk to the pool); history 2020–2025, origins 2021–2025.
  moose: { resident: { all: [1.1, 1.26, 1.84] }, nonresident: { all: [1.73, 1.31, 2.38] } },
  // Nonresident sheep: 16 / 15 / 7 cases (errors 0.1–0.5) are too few to trust, so it uses the all-pool figure.
  'bighorn-sheep': { resident: { all: [1.25, 0.77, 1.88] }, nonresident: { all: [1.2, 1.5, 1.6] } },
};
/**
 * Georgia drift backtest (WRD Lottery Odds Reports 2014–2026: each hunt's Random Draw Point; origins 2016–2025; the
 * hunt's own trend shrunk toward its point category at similar cutoffs, fitted only on years up to the origin). One
 * drawing for residents and nonresidents, so both use the same rows. `cut0` = everyone at 0 points still had a chance.
 * Rebuild: python3 -I hunt-work/tools/ga-creep/backtest.py <repo> (variants.py compares static / pool / level drift).
 */
const both = (t: Partial<Record<'all' | 'cut0' | 'cut1-4' | 'cut5', Mae>>) => ({ resident: t, nonresident: t });
const GA_DRIFT_MAE: MaeTable = {
  '*': both({ all: [0.52, 0.7, 0.77], cut0: [0.29, 0.43, 0.5], 'cut1-4': [0.61, 0.82, 0.97], cut5: [0.98, 1.23, 1.22] }),
  'ga-alligator': both({ all: [0.4, 0.57, 0.59], 'cut1-4': [0.41, 0.58, 0.58], cut5: [0.38, 0.54, 0.61] }),
  'ga-deer': both({ all: [0.28, 0.37, 0.48], cut0: [0.15, 0.24, 0.29], 'cut1-4': [0.48, 0.59, 0.8], cut5: [0.98, 1.23, 1.22] }),
  'ga-dog-deer': both({ all: [0.33, 0.33, 0.21], cut5: [0.4, 0.41, 0.41] }),
  'ga-dove': both({ all: [0.37, 0.52, 0.57], cut0: [0.33, 0.53, 0.64], 'cut1-4': [0.38, 0.51, 0.53] }),
  'ga-quail': both({ all: [0.5, 0.68, 0.75], cut0: [0.5, 0.76, 0.85], 'cut1-4': [0.5, 0.64, 0.69] }),
  'ga-state-park-deer': both({ all: [0.37, 0.58, 0.7], 'cut1-4': [0.36, 0.57, 0.7], cut5: [0.98, 1.23, 1.22] }),
  'ga-turkey': both({ all: [0.29, 0.4, 0.47], cut0: [0.15, 0.19, 0.23], 'cut1-4': [0.4, 0.6, 0.72], cut5: [0.98, 1.23, 1.22] }),
  'ga-waterfowl': both({ all: [1.06, 1.51, 1.81], cut0: [0.75, 1.04, 1.18], 'cut1-4': [1.17, 1.64, 2.25], cut5: [1.13, 1.68, 1.72] }),
  'ga-youth-deer': both({ all: [0.39, 0.53, 0.59], cut0: [0.27, 0.4, 0.5] }),
  'ga-youth-dove': both({ all: [0.12, 0.14, 0.15], cut0: [0.07, 0.09, 0.12] }),
  'ga-youth-quail': both({ all: [0.5, 0.73, 0.49], cut0: [0.24, 0.56, 0.19] }),
  'ga-youth-turkey': both({ all: [0.7, 0.87, 1.01], cut0: [0.37, 0.45, 0.48], 'cut1-4': [0.98, 1.31, 1.61], cut5: [0.98, 1.23, 1.22] }),
  'ga-youth-waterfowl': both({ all: [1.55, 1.74, 1.63], 'cut1-4': [1.2, 1.6, 1.71], cut5: [1.55, 1.74, 1.63] }),
};
/** Mean signed error 1–3 drawings ahead (projected − actual cutoff) where it isn't near zero, by state and point pool. */
const DRIFT_BIAS: Record<string, Record<string, Mae>> = { GA: { '*': [-0.08, -0.19, -0.28], 'ga-alligator': [0.03, 0.09, 0.1], 'ga-deer': [0, 0.02, -0.03], 'ga-dog-deer': [0.13, 0.13, -0.07], 'ga-dove': [-0.08, -0.12, -0.2], 'ga-quail': [-0.06, -0.16, -0.3], 'ga-state-park-deer': [-0.07, -0.26, -0.15], 'ga-turkey': [-0.07, -0.15, -0.24], 'ga-waterfowl': [-0.47, -0.94, -1.21], 'ga-youth-deer': [0.06, 0.14, 0.37], 'ga-youth-dove': [-0.01, -0.01, -0.05], 'ga-youth-quail': [0.07, -0.06, -0.11], 'ga-youth-turkey': [0, -0.04, 0.06], 'ga-youth-waterfowl': [0.11, -0.2, -0.67] } };
const DRIFT_MAE: Record<string, MaeTable> = { OR: OR_DRIFT_MAE, UT: UT_DRIFT_MAE, WY: WY_DRIFT_MAE, GA: GA_DRIFT_MAE };
/** Per-state wording for the drift explanation: where the past cutoffs come from, the backtest, and why not the flow model. */
const DRIFT_TEXT: Record<string, { cutoff: string; backtest: string; whyNotFlow: string }> = {
  OR: {
    cutoff: '历年分数线为积分轮最低中签分（按 ODFW 报告各积分档中签人数）。',
    backtest: '2017–2026 年 ODFW 报告、竞争程度相近的狩猎',
    whyNotFlow: '加州用的“申请人流动”模型在俄勒冈系统性低估分数线，所以这里不用。',
  },
  UT: {
    cutoff: '历年分数线为积分轮最低中签分（按 DWR 公布的各积分档申请人数和名额，依规则推算）。',
    backtest: '2017–2026 年 DWR 抽签结果',
    whyNotFlow: '加州用的“申请人流动”模型在犹他系统性低估分数线（1 年后约低 1 分，3 年后约低 2 分），所以这里不用。',
  },
  GA: {
    cutoff: '历年分数线为 WRD 报告的 Random Draw Point（第一志愿押这个分数的人随机抽一部分，押得更高的全中），本站的积分 = 你押的分。',
    backtest: '2014–2026 年 WRD Lottery Odds Reports',
    whyNotFlow: 'WRD 只公布分数线那一档的人数，不公布其他各积分档，“申请人流动”模型没法用。',
  },
  WY: {
    cutoff: '历年分数线为积分轮最低中签分（按 WGFD 报告各积分档申请人数和积分轮名额）。',
    backtest: '2021–2026 年 WGFD 抽签报告，同一积分池的平均走势',
    whyNotFlow: 'WGFD 把分数线以下的人合并成一行，“申请人流动”模型拿不到逐分数据，回测也不比这个准，所以这里不用。',
  },
};
/** The weighted draw's chance formula as a clause (empty for points-order draws). */
function weightRule(d: DrawStats): string {
  if (d.weighting !== 'squared-points') return '';
  if (d.weightFormula === 'one-plus-squared') return '，抽签机会数 = 1 +（积分 + 1）²（含申请时买的 1 分）';
  if (d.weightFormula === 'doubled-then-cubed') return '，抽签机会数：0 分 1 次，1–3 分 1 + 2×积分，4 分起 1 + 积分³';
  if (d.weightFormula === 'cubed') return `，抽签机会数 =（积分 + 1）³${d.tiers?.length ? `，按 ${d.tiers.map((t) => `${t.minPoints}+`).join(' → ')} 分档依次抽` : ''}`;
  return '，抽签权重 =（积分 + 1）²';
}

function StaticText({ hunt, year, residency, rule }: { hunt: Hunt; year: number; residency: Residency; rule: string }) {
  const state = hunt.state;
  const note = STATIC_NOTE[state];
  if (note) return <>模型：其他申请人按 {year} 年各积分档人数不变，只有你每年没抽中 +1 分{rule}；名额和规则按 {year} 年不变。{note(hunt)}</>;
  const f = STATIC_FIT[state];
  const [a, b, bias] = f[residency];
  const [fa, fb] = f.flow[residency];
  const who = residency === 'nonresident' ? '外州' : '本州';
  const lean = bias >= 0.5 ? `偏乐观约 ${Math.round(bias)} 个点` : bias <= -0.5 ? `偏保守约 ${Math.round(-bias)} 个点` : '基本不偏';
  return (
    <>
      模型：其他申请人按 {year} 年各积分档人数不变，只有你每年没抽中 +1 分（要记得每年买分）{rule}；名额和规则按 {year} 年不变。回测（{f.src}，{who}）：1 年后各积分档中签率平均差约 {a.toFixed(1)} 个百分点，3 年后约 {b.toFixed(1)} 个（{lean}）。“申请人流动”模型（没抽中的人都 +1 分继续申请）在这里更差（1 年后 {fa.toFixed(1)}，3 年后 {fb.toFixed(1)}），所以不用。
    </>
  );
}

const fmtCut = (c: number) => (Math.abs(c - Math.round(c)) < 0.05 ? String(Math.round(c)) : c.toFixed(1));

function errorFor(h: Hunt, f: Forecast, residency: Residency): ((k: number) => number) | undefined {
  if (f.kind === 'fit') return h.id.startsWith('ca-deer') ? deerError : undefined;
  const table = DRIFT_MAE[h.state];
  const t = table && ((h.pointPool && table[h.pointPool]?.[residency]) || table['*']?.[residency]);
  const d = drawFor(h, residency);
  const c = d && observedCutoff(d);
  const g = c === undefined ? undefined : c >= 5 ? 'cut5' : c >= 1 ? 'cut1-4' : 'cut0';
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
  if (!d || accessFor(hunt, residency) !== 'draw') return null;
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
  // One shared table for both residencies (Georgia): no 本州 / 外州 labels in the method text.
  const shared = !hunt.drawNonresident && d.pool === undefined && hunt.state === 'GA';
  const whoTrend = shared ? '' : residency === 'nonresident' ? '外州' : '本州';
  const bias = hunt.pointPool ? DRIFT_BIAS[hunt.state]?.[hunt.pointPool] ?? DRIFT_BIAS[hunt.state]?.['*'] : undefined;
  const lean = !bias || Math.abs(bias[2]) < 0.2
    ? '基本不偏高也不偏低'
    : bias[2] < 0
      ? `3 年后平均偏低约 ${(-bias[2]).toFixed(1)} 分（分数线实际涨得更快，预测偏乐观）`
      : `3 年后平均偏高约 ${bias[2].toFixed(1)} 分（预测偏保守）`;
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
        {weighted && <>{d.weightFormula === 'doubled-then-cubed' ? '积分加权抽签' : d.weightFormula === 'cubed' ? '积分立方加权抽签' : '积分平方加权抽签'}，没有分数线。</>}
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
          10 年内你的积分追不上分数线，主要靠随机轮（每年约 {pct(proj[proj.length - 1].odds, 1)}）。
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
        {model.kind === 'fit' && model.m.basis === 'static' ? (
          <StaticText hunt={hunt} year={d.year} residency={residency} rule={weightRule(d)} />
        ) : model.kind === 'fit' ? (
          <>
            模型：没抽中的人每年 +1 分{weightRule(d)}
            {d.randomWeight && d.preferenceShare !== undefined
              ? `，${d.preferenceShare > 0 ? `约 ${Math.round(d.preferenceShare * 100)}% 名额按积分从高到低发，其余` : '名额全部'}随机抽，每人有“积分 + 1”个抽签号、取最小的一个`
              : ''}
            ；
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
            {!shared && model.trend === 'resident' && residency === 'nonresident' && '外州和本州在同一抽签里按积分排队，外州样本小、走势太吵，所以用这个狩猎本州分数线的走势：'}
            {model.m.method === 'own+level'
              ? `这个狩猎自己 ${model.m.ownPairs} 组相邻年份的${shared ? '' : model.trend === 'resident' ? '本州' : ''}分数线变化，向同一积分池里分数线相近的狩猎（${model.m.poolPairs} 组）拉近`
              : `同一积分池 ${model.m.hunts} 个狩猎、${model.m.poolPairs} 组相邻年份的${whoTrend}分数线平均变化`}
            ，预计每年 {model.m.perYear >= 0 ? '+' : ''}
            {model.m.perYear.toFixed(2)} 分；把 {d.year} 年{whoTrend}各积分档的中签率整体每年平移这么多，{err ? '中签概率已按回测误差打了折扣，' : ''}名额和规则按 {d.year} 年不变。{DRIFT_TEXT[hunt.state]?.cutoff}
            {err && DRIFT_TEXT[hunt.state]
              ? ` 回测（${DRIFT_TEXT[hunt.state].backtest}${whoTrend ? `，${whoTrend}` : ''}）：预测 1 年后平均误差约 ${err(1).toFixed(1)} 分，3 年后约 ${err(3).toFixed(1)} 分，${lean}。${DRIFT_TEXT[hunt.state].whyNotFlow}`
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
