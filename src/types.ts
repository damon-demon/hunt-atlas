// Canonical data schema. Every JSON file under src/data must conform (checked by `npm test`).
// Rule: never invent data. If a value cannot be verified from a source, omit the optional field.

export type ISODate = string; // "YYYY-MM-DD"

export interface Source {
  label: string; // e.g. "CDFW 2026 Big Game Digest p.12"
  url: string;
  accessed?: ISODate;
}

export interface ImageRef {
  url: string; // direct image URL (Wikimedia upload.wikimedia.org, USFWS, NPS ...)
  credit: string; // author / agency
  license: string; // "Public domain", "CC BY-SA 4.0", ...
  sourceUrl: string; // file description page
}

// ---------- src/data/categories.json ----------
export interface Category {
  id: CategoryId;
  nameZh: string;
  nameEn: string;
  descriptionZh: string;
  order: number;
}
export type CategoryId =
  | 'big-game'
  | 'mountain-game'
  | 'turkey'
  | 'upland'
  | 'waterfowl'
  | 'small-game'
  | 'predators'
  | 'exotics';

// ---------- src/data/species/<id>.json ----------
export interface Species {
  id: string; // kebab-case, e.g. "mule-deer"
  nameZh: string;
  nameEn: string;
  scientificName?: string;
  category: CategoryId;
  group?: string; // sub-group inside a category, e.g. "鹿 Deer", "鸭 Ducks"
  summaryZh: string; // 2-4 sentences: appearance, habits, why hunt it
  image?: ImageRef;
  // Overview of US states (2-letter codes) where this species can be legally hunted.
  usStates: string[];
  usStatesNoteZh?: string;
}

// ---------- src/data/states/<code>/state.json ----------
export interface Fee {
  nameZh: string;
  nameEn: string;
  residentFee?: number; // USD
  nonresidentFee?: number;
  noteZh?: string;
}

export interface Deadline {
  id: string;
  titleZh: string;
  date: ISODate;
  speciesIds: string[]; // empty = general
  noteZh?: string;
  url?: string;
}

export interface Rule {
  id: string;
  titleZh: string;
  bodyZh: string; // markdown allowed (simple: paragraphs, **bold**, lists)
  url?: string;
}

export interface StateInfo {
  code: string; // "CA"
  nameZh: string;
  nameEn: string;
  agency: { name: string; url: string };
  licenseYear: string; // "2026-27"
  center: [number, number]; // [lat, lng] for map
  zoom: number;
  licenses: Fee[]; // base licenses, stamps, validations, tag fees
  pointSystem: {
    type: 'preference' | 'bonus' | 'modified-preference' | 'random' | 'hybrid' | 'none';
    summaryZh: string; // one-liner
    explainZh: string; // markdown
  };
  deadlines: Deadline[];
  rules: Rule[]; // nonlead ammo, hunter ed, carcass/CWD transport, etc.
  sources: Source[];
  verifiedAt: ISODate;
}

// ---------- src/data/states/<code>/species.json ----------
export type AccessType = 'draw' | 'otc' | 'otc-quota' | 'landowner' | 'auction-raffle';

export interface StateSpecies {
  speciesId: string;
  status: 'open' | 'prohibited' | 'limited'; // limited = only special hunts
  access: AccessType[];
  summaryZh: string; // how to hunt it in this state, in brief
  seasonsZh?: string; // markdown summary of seasons
  bagLimitZh?: string;
  tagFees?: Fee[];
  zoneLayer?: string; // name of public/geo/<code>/<layer>.geojson if zone based
  residentOnly?: boolean;
  sources: Source[];
  verifiedAt: ISODate;
}

// ---------- src/data/states/<code>/hunts-*.json ----------
export type Weapon =
  | 'general' // any legal method
  | 'archery'
  | 'muzzleloader'
  | 'shotgun'
  | 'rifle'
  | 'apprentice'
  | 'mobility-impaired'
  | 'other';

export interface DrawPointRow {
  points: number; // may be fractional (party average, e.g. 7.5)
  applicants: number; // first-choice applicants at this point level
  drawn?: number; // drawn in the POINTS round at this level (official or simulated from published rules)
}

export interface DrawStats {
  year: number; // drawing year of the stats
  applicants?: number; // total first-choice applicants
  tags?: number; // tags available in the drawing
  drawn?: number;
  minPointsDrawn?: number; // lowest point level drawn via preference portion
  byPoints?: DrawPointRow[];
  preferenceShare?: number; // fraction of tags allocated by points (e.g. 0.9)
  order?: 'points-first' | 'random-first'; // which round is drawn first (default points-first)
  noteZh?: string;
}

export interface HarvestStats {
  year: number;
  hunters?: number; // tags issued / hunters afield
  harvest?: number;
  successRate?: number; // 0..1
  noteZh?: string;
}

export interface Quality {
  score: 1 | 2 | 3 | 4 | 5;
  basisZh: string; // why: e.g. "% 3pt+ bucks", B&C entries
}

export interface Hunt {
  id: string; // "ca-deer-x9a-general"
  state: string; // "CA"
  speciesIds: string[];
  zoneLayer?: string;
  zoneIds: string[]; // matches feature `zoneId` in the GeoJSON layer
  huntCode?: string; // official hunt code
  name: string; // official hunt name in English
  nameZh?: string;
  weapon: Weapon;
  access: AccessType;
  sexZh?: string; // "雄性", "任意性别", "2叉以上雄鹿" ...
  seasonZh?: string; // human readable season dates
  quota?: number;
  nonresidentQuota?: number;
  draw?: DrawStats;
  harvest?: HarvestStats;
  quality?: Quality;
  publicLandZh?: string;
  notesZh?: string;
  sources: Source[];
  verifiedAt: ISODate;
}

// ---------- src/data/states/<code>/businesses.json ----------
export type BusinessType = 'guide' | 'taxidermist' | 'butcher';

export interface Business {
  id: string;
  type: BusinessType;
  name: string;
  city: string;
  county?: string;
  lat: number; // approximate (city centroid is OK; set geoPrecision)
  lng: number;
  geoPrecision: 'address' | 'city';
  phone?: string;
  website?: string;
  speciesIds?: string[]; // guides: species guided
  licenseNo?: string;
  descriptionZh?: string;
  sources: Source[];
  verifiedAt: ISODate;
}

// ---------- public/geo/<code>/<layer>.geojson ----------
// FeatureCollection; each feature.properties = { zoneId: string, name: string }
