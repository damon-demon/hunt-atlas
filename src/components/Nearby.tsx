import { Link } from 'react-router';
import type { Business, BusinessType } from '../types';
import { nearest } from '../lib/geo';
import { businessColor, businessLetter, businessZh } from '../lib/format';

const TYPES: BusinessType[] = ['guide', 'taxidermist', 'butcher'];

export function Nearby({
  from,
  pool,
  types = TYPES,
  radiusMiles = 120,
  limit = 4,
  title,
}: {
  from: [number, number];
  pool: Business[];
  types?: BusinessType[];
  radiusMiles?: number;
  limit?: number;
  title: string;
}) {
  return (
    <section className="nearby">
      <h3>{title}</h3>
      <div className="nearby-cols">
        {types.map((t) => {
          const list = nearest(pool.filter((b) => b.type === t), from, { radiusMiles, limit });
          return (
            <div key={t} className="nearby-col">
              <h4>
                <span className="pin-dot" style={{ background: businessColor[t] }}>
                  {businessLetter[t]}
                </span>
                {businessZh[t]}
              </h4>
              {list.length === 0 ? (
                <p className="muted">{radiusMiles} 英里内还没有收录</p>
              ) : (
                <ul>
                  {list.map(({ item, miles }) => (
                    <li key={item.id}>
                      <Link to={`/business/${item.id}`}>{item.name}</Link>
                      <small>
                        {item.city} · 约 {Math.round(miles)} 英里
                        {item.website && (
                          <>
                            {' · '}
                            <a href={item.website} target="_blank" rel="noreferrer">官网</a>
                          </>
                        )}
                        {item.phone && (
                          <>
                            {' · '}
                            <a href={`tel:${item.phone}`}>{item.phone}</a>
                          </>
                        )}
                      </small>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
