import { useState } from 'react';
import type { Eating, Recipe, SafetyTopic } from '../types';
import { plannerActions, usePlanner } from '../lib/planner';

export const ratingZh = ['通常不吃', '能吃，但不推荐', '一般', '不错', '很好吃', '顶级'] as const;

const safetyZh: Record<SafetyTopic, string> = {
  trichinella: '旋毛虫',
  tularemia: '兔热病',
  cwd: '慢性消耗病 CWD',
  brucellosis: '布鲁氏菌病',
  toxoplasma: '弓形虫',
  roundworm: '浣熊蛔虫',
  salmonella: '沙门氏菌',
  lead: '铅弹碎片',
  mercury: '汞',
  selenium: '硒',
  other: '其他',
};

/** Five small marks; filled = rating. Text label carries the value, so the marks are decorative. */
export function EatPips({ rating, mine, inferred }: { rating?: number; mine?: number; inferred?: boolean }) {
  if (rating === undefined && mine === undefined) return null;
  const shown = mine ?? rating ?? 0;
  if (shown === 0) return <span className="eat eat-none">通常不吃</span>;
  const guess = inferred && mine === undefined;
  return (
    <span
      className="eat"
      title={`${mine !== undefined ? '我的评分' : '食用评级'} ${shown}/5：${ratingZh[shown]}${guess ? '（没有这个物种本身的口味资料，按近缘种或食性推断）' : ''}`}
    >
      <span className="eat-pips" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={i <= shown ? 'on' : undefined} />
        ))}
      </span>
      <span className="eat-v">
        {mine !== undefined ? '我' : '食'} {shown}/5
      </span>
      {guess && <span className="eat-guess">推断</span>}
    </span>
  );
}

/** Card badge for a group hub: the range of its members' eating ratings. */
export function EatRange({ ratings }: { ratings: number[] }) {
  if (ratings.length === 0) return null;
  const lo = Math.min(...ratings);
  const hi = Math.max(...ratings);
  return (
    <span className="eat" title={`这一组 ${ratings.length} 种已评级：${lo === hi ? `都是 ${lo}/5` : `${lo}–${hi}/5`}`}>
      <span className="eat-pips" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={i <= lo ? 'on' : i <= hi ? 'part' : undefined} />
        ))}
      </span>
      <span className="eat-v">组内 {lo === hi ? lo : `${lo}–${hi}`}/5</span>
    </span>
  );
}

function RecipeCard({ r }: { r: Recipe }) {
  return (
    <article className="recipe">
      <p className="recipe-style">{r.style === 'zh' ? '中式' : '西式'}</p>
      <h4>
        {r.nameZh}
        {r.nameEn && <small>{r.nameEn}</small>}
      </h4>
      <p className="recipe-meta">
        {r.cutZh}
        {r.servings ? ` · ${r.servings} 人份` : ''}
        {r.timeZh ? ` · ${r.timeZh}` : ''}
      </p>
      <h5>材料</h5>
      <ul>
        {r.ingredientsZh.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      <h5>做法</h5>
      <ol>
        {r.stepsZh.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ol>
      {r.tipsZh && (
        <p className="recipe-tip">
          <b>野味要点：</b>
          {r.tipsZh}
        </p>
      )}
      {r.adaptedFrom && (
        <p className="recipe-src">
          参考：
          <a href={r.adaptedFrom.url} target="_blank" rel="noreferrer">
            {r.adaptedFrom.label}
          </a>
        </p>
      )}
    </article>
  );
}

export function EatingSection({ e, speciesId }: { e: Eating; speciesId: string }) {
  const planner = usePlanner();
  const mine = planner.myRatings[speciesId];
  const [hover, setHover] = useState<number | null>(null);
  const featured = [e.recipes.find((r) => r.style === 'zh'), e.recipes.find((r) => r.style === 'west')].filter((r): r is Recipe => !!r);
  const extra = e.recipes.filter((r) => !featured.includes(r));
  const links = (kind: 'game' | 'domestic') => e.moreRecipes.filter((l) => l.kind === kind);

  return (
    <section className="panel eating" aria-labelledby="eat-h">
      <h2 id="eat-h">怎么吃</h2>
      <div className="eat-head">
        <div className="eat-score">
          <b>{e.rating === 0 ? '—' : `${e.rating}/5`}</b>
          <span>{ratingZh[e.rating]}</span>
          {e.inferred && <small className="eat-guess" title="没有这个物种本身的口味资料，按近缘种或食性推断，依据见右侧说明">推断</small>}
        </div>
        <div className="eat-text">
          <p className="eat-sum">{e.summaryZh}</p>
          <p>{e.detailZh}</p>
        </div>
        <div className="eat-mine">
          <span>我的评分</span>
          <div className="stars" role="radiogroup" aria-label="我的食用评分" onMouseLeave={() => setHover(null)}>
            {[1, 2, 3, 4, 5].map((i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={mine === i}
                aria-label={`${i} 分`}
                className={(hover ?? mine ?? 0) >= i ? 'on' : undefined}
                onMouseEnter={() => setHover(i)}
                onClick={() => plannerActions.setMyRating(speciesId, mine === i ? undefined : i)}
              />
            ))}
          </div>
          <small>{mine ? `${mine}/5 · 再点一次清除` : '吃过后给自己打个分'}</small>
        </div>
      </div>

      {e.safety.length > 0 && (
        <div className="eat-safety">
          <h3>吃之前要知道</h3>
          <ul>
            {e.safety.map((x, i) => (
              <li key={i}>
                <b>{safetyZh[x.topic]}：</b>
                {x.noteZh}{' '}
                <a href={x.source.url} target="_blank" rel="noreferrer">
                  {x.source.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {e.fieldCareZh && (
        <p className="note">
          <b>野外处理：</b>
          {e.fieldCareZh}
        </p>
      )}

      {featured.length > 0 && (
        <div className="recipes">
          {featured.map((r) => (
            <RecipeCard key={r.id} r={r} />
          ))}
        </div>
      )}

      {(extra.length > 0 || e.moreRecipes.length > 0) && (
        <details className="more">
          <summary>更多菜谱（{extra.length + e.moreRecipes.length}）</summary>
          {extra.length > 0 && (
            <div className="recipes">
              {extra.map((r) => (
                <RecipeCard key={r.id} r={r} />
              ))}
            </div>
          )}
          {(['game', 'domestic'] as const).map((k) =>
            links(k).length > 0 ? (
              <div key={k} className="recipe-links">
                <h4>{k === 'game' ? '野味菜谱' : '家养做法（换成野味要调整）'}</h4>
                <ul>
                  {links(k).map((l) => (
                    <li key={l.url}>
                      <a href={l.url} target="_blank" rel="noreferrer">
                        {l.title}
                      </a>{' '}
                      <small>
                        {l.site} · {l.style === 'zh' ? '中式' : l.style === 'west' ? '西式' : '其他'}
                      </small>
                      {l.noteZh && <span>{l.noteZh}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          {links('domestic').length > 0 && (
            <p className="hint">野味比家养的瘦、个头小、运动量大：红肉快煎烤一般别过五分熟，炖煮时间要更长，需要时补油脂。</p>
          )}
        </details>
      )}
    </section>
  );
}
