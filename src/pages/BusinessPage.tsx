import { Link, useParams } from 'react-router';
import { businessById, businesses, speciesById } from '../data';
import { Empty, Sources } from '../components/bits';
import { Nearby } from '../components/Nearby';
import { ZoneMap } from '../components/ZoneMap';
import { businessColor, businessLetter, businessZh, mapsSearchUrl } from '../lib/format';

export function BusinessPage() {
  const { id = '' } = useParams();
  const b = businessById.get(id);
  if (!b) return <Empty title="没有找到这个商家"><Link to="/state/CA">返回州页面</Link></Empty>;
  const others = businesses.filter((x) => x.id !== b.id);
  return (
    <article className="bizp">
      <nav className="crumbs" aria-label="位置">
        <Link to="/state/CA">加州</Link> / <span>{businessZh[b.type]}</span>
      </nav>
      <header className="ss-head">
        <div>
          <p className="eyebrow">
            <span className="pin-dot" style={{ background: businessColor[b.type] }}>{businessLetter[b.type]}</span> {businessZh[b.type]}
          </p>
          <h1>{b.name}</h1>
          <p className="sp-en">
            {b.city}
            {b.county ? ` · ${b.county}` : ''}
            {b.geoPrecision === 'city' ? ' · 地图位置为城市级' : ''}
          </p>
        </div>
      </header>
      <section className="panel two">
        <div>
          {b.descriptionZh && <p className="lede-sm">{b.descriptionZh}</p>}
          <dl className="kv">
            {b.phone && (<><dt>电话</dt><dd><a href={`tel:${b.phone}`}>{b.phone}</a></dd></>)}
            <dt>网站</dt>
            <dd>
              {b.website ? (
                <a href={b.website} target="_blank" rel="noreferrer">{b.website.replace(/^https?:\/\//, '')}</a>
              ) : (
                <span className="muted">还没找到官网</span>
              )}
            </dd>
            <dt>查找</dt>
            <dd>
              <a href={mapsSearchUrl(b.name, b.city)} target="_blank" rel="noreferrer">在 Google 地图搜索（看评价、营业时间）→</a>
            </dd>
            {b.licenseNo && (<><dt>执照号</dt><dd>{b.licenseNo}</dd></>)}
            {b.speciesIds && b.speciesIds.length > 0 && (
              <><dt>物种</dt><dd>{b.speciesIds.map((s) => <Link key={s} to={`/species/${s}/CA`} className="chip">{speciesById.get(s)?.nameZh ?? s}</Link>)}</dd></>
            )}
          </dl>
          <Sources sources={b.sources} verifiedAt={b.verifiedAt} />
        </div>
        <div className="bench-map small">
          <ZoneMap center={[b.lat, b.lng]} zoom={9} zones={null} scoreByZone={new Map()} activeZones={new Set()} onSelectZone={() => {}} businesses={[b, ...others]} highlightId={b.id} />
        </div>
      </section>
      <Nearby from={[b.lat, b.lng]} pool={others} title="周边（直线距离）" radiusMiles={150} limit={5} />
    </article>
  );
}
