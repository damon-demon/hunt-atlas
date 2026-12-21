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
  | 'exotics'
  | 'reptiles';

// ---------- src/data/species/<id>.json ----------
export interface Species {
  id: string; // kebab-case, e.g. "mule-deer"
  nameZh: string;
  nameEn: string;
  scientificName?: string;
  category: CategoryId;
  group?: string; // sub-group inside a category, e.g. "鹿 Deer", "鸭 Ducks"
  summaryZh: string; // 2-4 sentences: appearance, habits, why hunt it
  aliasesEn?: string[]; // other common names hunters use, e.g. pronghorn -> ["Antelope", "Pronghorn antelope"]
  aliasesZh?: string[]; // other Chinese names, e.g. ["美洲羚羊", "羚羊"]
  // Recognized subspecies / record-book categories (e.g. Boone & Crockett), for display only.
  subspecies?: { nameZh: string; nameEn: string; rangeZh?: string }[];
  image?: ImageRef;
  // Overview of US states (2-letter codes) where this species can be legally hunted.
  usStates: string[];
  usStatesNoteZh?: string;
  // Group hub this species belongs to (e.g. mallard -> ducks). The hub's state rules/hunts apply when the species has none of its own.
  memberOf?: string;
  // How it can be hunted in the US: wild/free-ranging populations, and/or only inside high-fence (escape-proof) private ranches.
  settings?: HuntSetting[];
  settingsNoteZh?: string;
}

// ---------- src/data/states/<code>/state.json ----------
export type FeeGroup = 'license' | 'validation' | 'tag' | 'application' | 'access' | 'other';

export interface Fee {
  id?: string;
  nameZh: string;
  nameEn: string;
  residentFee?: number; // USD
  nonresidentFee?: number;
  noteZh?: string;
  group?: FeeGroup;
  /** when you pay it: always (with license), apply (application), if-drawn (only when drawn), buy (over the counter) */
  stage?: 'always' | 'apply' | 'if-drawn' | 'buy';
  /** species this item is required for; omit for items that are not species-specific */
  speciesIds?: string[];
  /** required base license for every hunter (16+) */
  required?: boolean;
  /** not needed for every hunt of this species (special hunt applications, area passes, 2nd tag) */
  optional?: boolean;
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
  summaryZh?: string; // one-sentence takeaway shown before the details
  essential?: boolean; // shown in the "before you go" quick facts
  bodyZh: string; // markdown allowed (simple: paragraphs, **bold**, lists)
  url?: string;
}

export interface PointRow {
  speciesZh: string; // e.g. "高级鹿区"
  speciesIds: string[];
  choices: string; // e.g. "3 个志愿"
  firstRoundZh: string; // "先积分轮" / "先随机轮"
  splitZh: string; // "90% 积分 / 10% 随机"
  nonresidentZh: string; // "不限" / "全州每年 1 名"
  resetZh: string; // when points reset
}

export interface StateInfo {
  code: string; // "CA"
  nameZh: string;
  nameEn: string;
  agency: { name: string; url: string };
  licenseYear: string; // "2026-27"
  center: [number, number]; // [lat, lng] for map
  zoom: number;
  mapNoteZh?: string; // shown under zone maps (boundary source, simplification, what governs)
  mapWithheld?: boolean; // zone boundaries exist but may not be redistributed (licence): pages show mapNoteZh instead of a zone map
  licenses: Fee[]; // base licenses, stamps, validations, tag fees
  feesNoteZh?: string; // one line under the cost calculator (e.g. what the prices include)
  pointSystem: {
    type: 'preference' | 'bonus' | 'modified-preference' | 'random' | 'hybrid' | 'none';
    summaryZh: string; // one-liner
    headlineZh?: string; // very short version for the quick-facts card
    explainZh: string; // markdown (full rules)
    rows?: PointRow[]; // per-species comparison table
    keyPointsZh?: string[]; // the few things to remember
  };
  deadlines: Deadline[];
  rules: Rule[]; // nonlead ammo, hunter ed, carcass/CWD transport, etc.
  sources: Source[];
  verifiedAt: ISODate;
}

/** What pages need before a state's full files load (built at compile time by vite.config.ts `virtual:state-index`). */
export type StateSpeciesBrief = Pick<StateSpecies, 'speciesId' | 'status' | 'access' | 'zoneLayer' | 'residentOnly'> & { summaryZh?: string };
export type StateSummary = Pick<StateInfo, 'code' | 'nameZh' | 'nameEn' | 'agency' | 'licenseYear' | 'center' | 'zoom' | 'mapNoteZh' | 'mapWithheld' | 'deadlines'> & {
  species: StateSpeciesBrief[];
};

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
  zonesNotDrawnZh?: string; // zoned, but the zone map can't be shown (e.g. licence): why, shown instead of the map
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

export type HuntSetting = 'wild' | 'high-fence';

export interface DrawPointRow {
  points: number; // may be fractional (party average, e.g. 7.5)
  applicants: number; // first-choice applicants at this point level
  drawn?: number; // drawn in the POINTS round at this level (official or simulated from published rules)
  /**
   * The agency prints everyone below this many points as one row (Wyoming "< 14"). The row sits at `points` = lumpBelow − 1
   * for the math (they all rank below the cutoff) and is labelled "<lumpBelow" on screen.
   */
  lumpBelow?: number;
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
  /**
   * Random round weighted by points: every applicant holds points + 1 draw numbers and the lowest one counts
   * (Utah R657-62-8(5)). With it, byPoints[].drawn counts permits from both rounds.
   */
  randomWeight?: 'points+1';
  /** who these numbers cover (default 'all'): one shared pool, or residents / nonresidents drawn or reported separately */
  pool?: 'all' | 'resident' | 'nonresident';
  /**
   * No preference round; one random draw where more points = more weight.
   * 'squared-points': weight = (points + 1)², modelled per point level (Nevada's NAC 502.4189 is 1 + points², lowest of the numbers used: only matters once per-level tables exist). 'points': weighted, but the agency's formula isn't
   * published in a source we can use (WA: WAC 220-412-080 only says "weighted point selection system") — average odds only.
   */
  weighting?: 'squared-points' | 'points';
  /**
   * With 'squared-points', the agency's exact formula when it differs from (points + 1)².
   * 'one-plus-squared': weight = 1 + (points held + 1)² — Montana: "3² = 9 + original application", counting the point bought
   * with this application. Applicants who didn't buy a point (in `applicants` but not in `byPoints`) weigh 1.
   * 'doubled-then-cubed': North Dakota — "Existing Bonus Points * Multiplier + 1 (the current year's application)", points
   * "doubled" in years 2–4 and "cubed" from year 5: chances = 1 at 0 points, 1 + 2P at 1–3, 1 + P³ at 4+ (P = points held).
   * 'cubed': weight = (points held + 1)³ — South Dakota: names entered "once for the current application, and once for each
   * year of preference" and GFP "will cube the number of times a person's name is in the draw".
   */
  weightFormula?: 'one-plus-squared' | 'doubled-then-cubed' | 'cubed';
  /**
   * Ordered preference pools inside a weighted draw (South Dakota): tier i is offered `share` × tags plus what earlier tiers
   * left (no `share` = everything still unissued), drawn by weight among applicants holding ≥ `minPoints` who haven't drawn.
   * Deer/antelope/turkey: 2+ → 1+ → 0+, each taking all that's left; Black Hills elk 10+ / 2+ / 0+ with fixed shares.
   * `tierCarry: false` = losers of a tier don't enter later tiers (only applicants below the earlier tiers' minimums do).
   */
  tiers?: { minPoints: number; share?: number }[];
  tierCarry?: boolean;
  /**
   * Who the random share (1 − preferenceShare) is drawn among. Default: everyone the points round left.
   * 'no-points': only applicants outside the point table — Montana's nonresident combination licenses give 25% "to applicants
   * who have not purchased any preference points" (MCA 87-2-115); anyone holding or buying points gets the points round only.
   * Those applicants are in `applicants`/`drawn`/`tags` but not in `byPoints`.
   */
  randomPool?: 'no-points';
  /**
   * Points decide the order (highest first, random within a level) but the agency publishes no per-level numbers
   * (Iowa nonresident turkey, Minnesota prairie chicken): the odds shown are tags ÷ applicants, lower at few points.
   */
  pointsUnpublished?: boolean;
  /**
   * The agency publishes only the odds, as "1 in N" for this pool, not the counts behind them (Kentucky elk: "1/159").
   * Used for a pure lottery when `applicants` is missing.
   */
  oneIn?: number;
  noteZh?: string;
}

export interface HarvestStats {
  year: number;
  hunters?: number; // tags issued / hunters afield
  harvest?: number;
  successRate?: number; // 0..1
  /** Bird hunts: average birds per hunter-visit (used instead of successRate; season or multi-season average — say which in noteZh). */
  perHunter?: number;
  hunterVisits?: number; // hunter-visits (hunter-days) behind perHunter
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
  /** the same hunt's code in the next season's booklet when the agency renames codes (New Mexico 2027-28); only for 1:1 matches */
  huntCodeNext?: { code: string; season: string };
  /** which preference/bonus point pool this draw uses, when the zone layer doesn't say it (e.g. OR "deer", WA "deer-quality"); see pointKey */
  pointPool?: string;
  name: string; // official hunt name in English
  nameZh?: string;
  weapon: Weapon;
  access: AccessType; // how residents get the tag (and nonresidents too, unless accessNonresident says otherwise)
  /** how nonresidents get the tag when it differs from residents, e.g. Idaho nonresident general deer/elk tags by draw */
  accessNonresident?: AccessType;
  sexZh?: string; // "雄性", "任意性别", "2叉以上雄鹿" ...
  seasonZh?: string; // human readable season dates
  quota?: number;
  nonresidentQuota?: number;
  /** closed to nonresidents (e.g. AK Tier II, many AK general moose seasons) */
  residentOnly?: boolean;
  /** open only to nonresidents (e.g. NV nonresident guided deer hunts); `draw` is then omitted */
  nonresidentOnly?: boolean;
  /** nonresidents must hunt with a licensed guide (or a qualifying resident relative), e.g. AK brown bear, Dall sheep, goat */
  nonresidentGuideRequired?: boolean;
  /** valid only on private land, and the hunter arranges access with a landowner (e.g. Utah private-lands-only permits; not CWMUs, whose permit includes access) */
  privateLandOnly?: boolean;
  draw?: DrawStats; // all applicants, or residents when draw.pool === 'resident'
  drawNonresident?: DrawStats; // separate nonresident numbers (pool 'nonresident'), when the state draws or reports them apart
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

/** Prior years' draw statistics for one hunt (same shape as Hunt.draw), oldest first. Used for point-creep projection. */
export interface DrawHistory {
  huntId: string;
  years: DrawStats[]; // same pool as Hunt.draw
  yearsNonresident?: DrawStats[]; // same pool as Hunt.drawNonresident
  noteZh?: string;
  sources: Source[];
  verifiedAt: string;
}

// ---------- eating ----------
/** 0 = usually not eaten; 1–5 = how good it is to eat (consensus of named sources). */
export type EatingRating = 0 | 1 | 2 | 3 | 4 | 5;

export interface Recipe {
  id: string; // unique within the species, e.g. "hongshao-venison"
  style: 'zh' | 'west';
  nameZh: string;
  nameEn?: string;
  cutZh: string; // which cut / part
  servings?: number;
  timeZh?: string; // e.g. "腌 2 小时 + 烤 20 分钟"
  ingredientsZh: string[];
  stepsZh: string[];
  tipsZh?: string; // game-specific: doneness, fat, de-gaming
  adaptedFrom?: Source; // published recipe it was adapted from, if any
}

export interface RecipeLink {
  title: string;
  site: string;
  url: string;
  style: 'zh' | 'west' | 'other';
  kind: 'game' | 'domestic'; // domestic = recipe for the farmed animal; adjust for wild meat
  noteZh?: string;
}

export type SafetyTopic =
  | 'trichinella'
  | 'tularemia'
  | 'cwd'
  | 'brucellosis'
  | 'toxoplasma'
  | 'roundworm'
  | 'salmonella'
  | 'lead'
  | 'mercury'
  | 'selenium'
  | 'other';

export interface SafetyNote {
  topic: SafetyTopic;
  noteZh: string;
  source: Source;
}

export interface Eating {
  speciesId: string;
  rating: EatingRating;
  inferred?: boolean; // no source describes this species' taste; rated from relatives / diet (detailZh says how)
  summaryZh: string; // card one-liner
  detailZh: string; // taste/texture and what changes it (age, sex, season, diet, field care)
  safety: SafetyNote[];
  fieldCareZh?: string;
  recipes: Recipe[]; // featured, written for this site
  moreRecipes: RecipeLink[];
  sources: Source[];
  verifiedAt: string;
}

// ---------- per-state notes (from the 2026-12 state-by-state census) ----------
export type LegalBasis = 'season' | 'draw' | 'otc-quota' | 'year-round' | 'invasive-removal' | 'trapping-only';

export interface StateNote {
  state: string;
  basis: LegalBasis;
  publicLand?: boolean;
  closed?: boolean; // listed but closed this season (e.g. harlequin duck)
  noteZh: string;
  url: string;
  verification: 'official' | 'secondary' | 'partial';
}

export interface SpeciesStateNotes {
  speciesId: string;
  verifiedAt: string;
  notes: StateNote[];
}
