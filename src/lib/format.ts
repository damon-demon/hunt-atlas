import type { AccessType, BusinessType, Weapon } from '../types';

export const weaponZh: Record<Weapon, string> = {
  general: '通用',
  archery: '弓',
  muzzleloader: '前膛枪',
  shotgun: '霰弹枪',
  rifle: '步枪',
  apprentice: '学徒',
  'mobility-impaired': '行动不便',
  other: '其他',
};

export const accessZh: Record<AccessType, string> = {
  draw: '抽签',
  otc: '直接购买',
  'otc-quota': '限量直购',
  landowner: '土地主',
  'auction-raffle': '拍卖/抽奖',
};

export const businessZh: Record<BusinessType, string> = {
  guide: 'Guide 向导',
  taxidermist: '标本师',
  butcher: '肉类加工',
};

/** Pin colors validated for CVD separation (dataviz validator). Letters are the secondary encoding. */
export const businessColor: Record<BusinessType, string> = {
  guide: '#0F8F6A',
  taxidermist: '#4A55C9',
  butcher: '#D0462B',
};
export const businessLetter: Record<BusinessType, string> = { guide: 'G', taxidermist: 'T', butcher: 'B' };

export const metricZh = { odds: '抽中概率', success: '成功率', quality: '猎物质量' } as const;

export const pct = (n: number | undefined, digits = 0) => {
  if (n === undefined) return '—';
  const s = (n * 100).toFixed(digits);
  // A real but tiny chance shouldn't read as zero.
  return n > 0 && Number(s) === 0 ? `<${(10 ** -digits).toFixed(digits)}%` : `${s}%`;
};
export const num = (n: number | undefined) => (n === undefined ? '—' : n.toLocaleString('en-US'));
export const usd = (n: number | undefined) =>
  n === undefined ? '—' : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function daysUntil(date: string, today = new Date()): number {
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((new Date(y, m - 1, d).getTime() - t) / 86_400_000);
}

/** Sequential single-hue ramp (ochre/contour brown), light -> dark, for scores 0..100. */
export const SCORE_RAMP = ['#F4E9D8', '#E6CBA4', '#D3A46C', '#B3773E', '#7E4A1E'];
export const NO_DATA_FILL = '#E3E6E1';
export function scoreColor(score: number | undefined): string {
  if (score === undefined) return NO_DATA_FILL;
  const i = Math.min(SCORE_RAMP.length - 1, Math.floor(score / (100 / SCORE_RAMP.length)));
  return SCORE_RAMP[i];
}

const SLUG = /^[a-z][a-z0-9-]*$/;
const LAYER_LABEL: Record<string, string> = {
  'waterfowl-areas': '水禽区',
  'upland-areas': '高地鸟区',
  'management-areas': '管理区',
  'elk-damage-areas': '损害区',
};

/** Short label for a hunt: official code, else zone (or "多区" when it spans many zones).
 *  Map-only slug ids ("fern-ridge") are not shown; the label names the kind of area instead. */
export function huntLabel(h: { huntCode?: string; zoneIds: string[]; state: string; zoneLayer?: string }): string {
  if (h.huntCode) return h.huntCode;
  if (h.zoneIds.length === 0) return h.zoneLayer ? '猎区' : '全州'; // no zone on a zoned layer: an area the map can't draw (e.g. a county)
  if (h.zoneIds.every((z) => SLUG.test(z))) return LAYER_LABEL[h.zoneLayer ?? ''] ?? '猎区';
  if (h.zoneIds.length > 2) return '多区';
  return h.zoneIds.join(', ');
}

/** True when a label is too wide for the 18px code slot (CJK counts as a full em, Latin as ~0.55). */
export function isLongLabel(label: string): boolean {
  let w = 0;
  for (const ch of label) w += /[\u3000-\u9fff]/.test(ch) ? 1 : 0.55;
  return w > 3.2;
}

/** Text without the **bold** markers, for one-line spots that can't hold markup (e.g. a row inside a button). */
export function plainText(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1');
}

/** Google Maps search link (documented Maps URLs API) for a business by name + city. */
export function mapsSearchUrl(name: string, city: string, state = 'CA'): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${city} ${state}`)}`;
}

// ---------- point pools ----------
const POOL_ZH: Record<string, string> = {
  // CA: pools are named by zone layer
  'CA:deer': '鹿',
  'CA:elk': '马鹿',
  'CA:pronghorn': '叉角羚',
  'CA:bighorn-sheep': '大角羊',
  'CA:upland-areas': '高地鸟猎区',
  'CA:waterfowl-areas': '水禽猎区',
  // OR: points belong to a hunt series
  'OR:deer': '雄鹿（100 系列）',
  'OR:deer-antlerless': '无角鹿（600 系列）',
  'OR:elk': '马鹿（200 系列）',
  'OR:pronghorn': '叉角羚（400 系列）',
  'OR:bear': '春季熊（700 系列）',
  // WA: one pool per special-permit category
  'WA:deer-quality': '优质鹿',
  'WA:deer-buck': '雄鹿',
  'WA:deer-antlerless': '无角鹿',
  'WA:deer-second': '第二头鹿',
  'WA:elk-quality': '优质马鹿',
  'WA:elk-bull': '公马鹿',
  'WA:elk-antlerless': '无角马鹿',
  'WA:moose-antlered-bull': '公驼鹿',
  'WA:moose-antlerless': '无角驼鹿',
  'WA:sheep-any-ram': '大角羊 · 任意公羊',
  'WA:sheep-ewe': '大角羊 · 母羊',
  'WA:sheep-juvenile-ram': '大角羊 · 幼公羊',
  'WA:sheep-disabled-ewe': '大角羊 · 残障猎人（母羊）',
  'WA:sheep-disabled-juvenile-ram': '大角羊 · 残障猎人（幼公羊）',
  'WA:mountain-goat': '雪羊',
  'WA:turkey-fall': '秋季火鸡',
  'WA:multi-season-deer': '多季鹿',
  'WA:multi-season-elk': '多季马鹿',
};
const POOL_SPECIES_ZH: Record<string, string> = { deer: '鹿', elk: '马鹿', moose: '驼鹿', sheep: '大角羊' };
const POOL_GROUP_ZH: Record<string, string> = { youth: '青少年', '65-plus': '65 岁以上', disabled: '残障猎人', 'master-hunter': 'Master Hunter' };

/** "WA:deer-youth" -> "WA · 鹿 · 青少年"; unknown pools fall back to the raw id. */
export function poolLabel(key: string): string {
  const [state, pool = ''] = key.split(':');
  const known = POOL_ZH[key];
  if (known) return `${state} · ${known}`;
  const m = pool.match(/^(deer|elk|moose|sheep)-(youth|65-plus|disabled|master-hunter)$/);
  if (m) return `${state} · ${POOL_SPECIES_ZH[m[1]]} · ${POOL_GROUP_ZH[m[2]]}`;
  return `${state} · ${pool}`;
}
