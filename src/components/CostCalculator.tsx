import { useState } from 'react';
import { Inline } from './Markdown';
import type { Fee, StateInfo, StateSpecies } from '../types';
import { categories, speciesById } from '../data';
import { residencyIn, usePlanner } from '../lib/planner';
import type { Residency } from '../lib/scoring';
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
  // Defaults to how you'd apply here (resident only in your home state); the toggle is a what-if for this calculator only.
  const [pick, setPick] = useState<{ code: string; r: Residency }>();
  const residency = pick?.code === st.code ? pick.r : residencyIn(planner, st.code);
  const resident = residency === 'resident';
  const open = list.filter((x) => x.status !== 'prohibited');
  const [sid, setSid] = useState(open.find((x) => x.speciesId === 'mule-deer')?.speciesId ?? open[0]?.speciesId);
  const ss = open.find((x) => x.speciesId === sid);
  const base = st.licenses.filter((f) => f.required);
  // some states repeat the base license in species fees (MT/NM/WY) — count it once
  const baseNames = new Set(base.map((f) => f.nameEn));
  const fees = (ss?.tagFees ?? []).filter((f) => !baseNames.has(f.nameEn));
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
              aria-checked={residency === r}
              className={residency === r ? 'on' : undefined}
              onClick={() => setPick({ code: st.code, r })}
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
      {missingPrice && <p className="hint">有项目没有{resident ? '居民' : '外州'}价格（不对这类人开放，或官方没公布价格），合计已跳过。</p>}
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
      {st.feesNoteZh && <p className="hint"><Inline text={st.feesNoteZh} /></p>}
    </div>
  );
}
