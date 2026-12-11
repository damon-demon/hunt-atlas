import { Link } from 'react-router';
import type { Species } from '../types';
import { coveredStatesFor } from '../data';

export function SpeciesCard({ s }: { s: Species }) {
  const covered = coveredStatesFor(s.id);
  return (
    <Link to={`/species/${s.id}`} className="scard">
      <div className="scard-img">
        {s.image ? <img src={s.image.url.startsWith('http') ? s.image.url : `${import.meta.env.BASE_URL}${s.image.url}`} alt={s.nameZh} loading="lazy" /> : <div className="noimg">{s.nameEn}</div>}
      </div>
      <div className="scard-body">
        <span className="scard-zh">{s.nameZh}</span>
        <span className="scard-en">{s.nameEn}</span>
        <span className="scard-meta">
          {s.usStates.length > 0 && <span>{s.usStates.length} 州可猎</span>}
          {covered.length > 0 && <span className="scard-covered">{covered.join(' · ')} 已收录</span>}
        </span>
      </div>
    </Link>
  );
}
