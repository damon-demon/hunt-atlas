import { useState } from 'react';
import type { Fee, StateInfo, StateSpecies } from '../types';
import { categories, speciesById } from '../data';
import { plannerActions, usePlanner } from '../lib/planner';
import { usd } from '../lib/format';

const stageZh: Record<NonNullable<Fee['stage']>, string> = {
  always: '必买',
  buy: '购买',
  apply: '申请时',
  'if-drawn': '抽中后',
};

function price(f: Fee, resident: boolean) {
  return resident ? f.residentFee : f.nonresidentFee;
}

/** "我要打 X，需要买什么" — base license + required items for the species, split into pay-now / pay-if-drawn. */
export function CostCalculator({ st, list }: { st: StateInfo; list: StateSpecies[] }) {
  const planner = usePlanner();
  const resident = planner.residency === 'resident';
  const open = list.filter((x) => x.status !== 'prohibited');
  const [sid, setSid] = useState(open.find((x) => x.speciesId === 'mule-deer')?.speciesId ?? open[0]?.speciesId);
  const ss = open.find((x) => x.speciesId === sid);
  const base = st.licenses.filter((f) => f.required);
  const fees = ss?.tagFees ?? [];
  const required = [...base, ...fees.filter((f) => !f.optional)];
  const optional = fees.filter((f) => f.optional);
  const now = required.filter((f) => f.stage !== 'if-drawn');
  const later = required.filter((f) => f.stage === 'if-drawn');
  const sum = (xs: Fee[]) => xs.reduce((s, f) => s + (price(f, resident) ?? 0), 0);
  const missingPrice = required.some((f) => price(f, resident) === undefined);

  return (
    <div className="calc">
      <div className="calc-controls">
        <label>
          我要打
          <select value={sid} onChange={(e) => setSid(e.target.value)}>
            {categories.map((c) => {
              const items = open.filter((x) => speciesById.get(x.speciesId)?.category === c.id);
              if (items.length === 0) return null;
              return (
                <optgroup key={c.id} label={c.nameZh}>
                  {items.map((x) => (
                    <option key={x.speciesId} value={x.speciesId}>
                      {speciesById.get(x.speciesId)?.nameZh} {speciesById.get(x.speciesId)?.nameEn}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </label>
        <div className="seg" role="radiogroup" aria-label="居民身份">
          {(['resident', 'nonresident'] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={planner.residency === r}
              className={planner.residency === r ? 'on' : undefined}
              onClick={() => plannerActions.setResidency(r)}
            >
              {r === 'resident' ? `${st.code} 居民` : '外州'}
            </button>
          ))}
        </div>
      </div>

      <ul className="calc-lines">
        {required.map((f) => (
          <li key={f.id ?? f.nameEn} className={f.stage === 'if-drawn' ? 'later' : undefined}>
            <span className="calc-stage">{f.required ? '必买' : stageZh[f.stage ?? 'buy']}</span>
            <span className="calc-name">
              {f.nameZh}
              <small>{f.nameEn}</small>
            </span>
            <span className="calc-price">{usd(price(f, resident))}</span>
          </li>
        ))}
      </ul>
      <div className="calc-total">
        <div>
          <span>现在要付</span>
          <b>{usd(sum(now))}</b>
        </div>
        {later.length > 0 && (
          <div className="later">
            <span>抽中后再付</span>
            <b>{usd(sum(later))}</b>
          </div>
        )}
      </div>
      {missingPrice && <p className="hint">有项目没有{resident ? '居民' : '外州'}价格（不对这类人开放），合计已跳过。</p>}
      {optional.length > 0 && (
        <p className="calc-optional">
          <b>看情况：</b>
          {optional.map((f, i) => (
            <span key={f.nameEn}>
              {i > 0 && '、'}
              {f.nameZh} {usd(price(f, resident))}
            </span>
          ))}
        </p>
      )}
      {ss?.residentOnly && <p className="hint">这个物种只对居民开放。</p>}
      <p className="hint">16 岁以下可以用青少年执照代替年度执照。价格已含 3% 申请费；在代理点购买另加 5% 手续费。</p>
    </div>
  );
}
