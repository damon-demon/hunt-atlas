import { DEFAULT_WEIGHTS, METRICS, type Weights } from '../lib/scoring';
import { metricZh } from '../lib/format';

export function WeightPanel({ weights, onChange }: { weights: Weights; onChange: (w: Weights) => void }) {
  const total = METRICS.reduce((s, k) => s + weights[k], 0) || 1;
  return (
    <fieldset className="weights">
      <legend>综合评分权重</legend>
      {METRICS.map((k) => (
        <label key={k} className="w-row">
          <span className="w-name">{metricZh[k]}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={weights[k]}
            onChange={(e) => onChange({ ...weights, [k]: Number(e.target.value) })}
            aria-valuetext={`${Math.round((weights[k] / total) * 100)}%`}
          />
          <span className="w-val">{Math.round((weights[k] / total) * 100)}%</span>
        </label>
      ))}
      <button type="button" className="link-btn" onClick={() => onChange(DEFAULT_WEIGHTS)}>
        恢复默认 40 / 35 / 25
      </button>
    </fieldset>
  );
}
