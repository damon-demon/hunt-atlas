import { Link } from 'react-router';
import type { Species } from '../types';
import { coveredStatesFor, eatingInferred, eatingRating, membersOf } from '../data';
import { usePlanner } from '../lib/planner';
import { EatPips, EatRange } from './Eating';
import { FitImage } from './FitImage';

export function SpeciesCard({ s }: { s: Species }) {
  const covered = coveredStatesFor(s.id);
  const planner = usePlanner();
  const rating = eatingRating.get(s.id);
  const memberRatings = rating !== undefined ? [] : (membersOf.get(s.id) ?? []).flatMap((m) => {
    const r = eatingRating.get(m.id);
    return r === undefined ? [] : [r];
  });
  return (
    <Link to={`/species/${s.id}`} className="scard">
      <div className="scard-img">
        {s.image ? <FitImage src={s.image.url.startsWith('http') ? s.image.url : `${import.meta.env.BASE_URL}${s.image.url}`} alt={s.nameZh} lazy /> : <div className="noimg">{s.nameEn}</div>}
      </div>
      <div className="scard-body">
        <span className="scard-zh">
          {s.nameZh}
          {s.settings && !s.settings.includes('wild') && <span className="fence-tag">仅围栏</span>}
        </span>
        <span className="scard-en">{s.nameEn}</span>
        {memberRatings.length > 0 && planner.myRatings[s.id] === undefined ? (
          <EatRange ratings={memberRatings} />
        ) : (
          <EatPips rating={rating} mine={planner.myRatings[s.id]} inferred={eatingInferred.has(s.id)} />
        )}
        <span className="scard-meta">
          {s.usStates.length > 0 && <span>{s.usStates.length} 州可猎</span>}
          {covered.length > 0 && <span className="scard-covered">{covered.join(' · ')} 已收录</span>}
        </span>
      </div>
    </Link>
  );
}
