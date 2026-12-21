// Runtime validation mirroring src/types.ts. Used by src/data.test.ts.
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const source = z.object({ label: z.string().min(1), url: z.string().url(), accessed: isoDate.optional() }).strict();
const sources = z.array(source);
const image = z.object({ url: z.string().min(1), credit: z.string(), license: z.string(), sourceUrl: z.string().url() }).strict();
const categoryId = z.enum(['big-game', 'mountain-game', 'turkey', 'upland', 'waterfowl', 'small-game', 'predators', 'exotics', 'reptiles']);
const stateCode = z.string().regex(/^[A-Z]{2}$/);
const access = z.enum(['draw', 'otc', 'otc-quota', 'landowner', 'auction-raffle']);
const fee = z
  .object({
    id: z.string().optional(),
    nameZh: z.string(),
    nameEn: z.string(),
    residentFee: z.number().nonnegative().optional(),
    nonresidentFee: z.number().nonnegative().optional(),
    noteZh: z.string().optional(),
    group: z.enum(['license', 'validation', 'tag', 'application', 'access', 'other']).optional(),
    stage: z.enum(['always', 'apply', 'if-drawn', 'buy']).optional(),
    speciesIds: z.array(z.string()).optional(),
    required: z.boolean().optional(),
    optional: z.boolean().optional(),
  })
  .strict();

const frac = z.number().min(0).max(1);

const drawStats = z
.object({
    year: z.number().int(),
    applicants: z.number().nonnegative().optional(),
    tags: z.number().nonnegative().optional(),
    drawn: z.number().nonnegative().optional(),
    minPointsDrawn: z.number().nonnegative().optional(),
    byPoints: z
      .array(z.object({ points: z.number().nonnegative(), applicants: z.number().nonnegative(), drawn: z.number().nonnegative().optional(), lumpBelow: z.number().positive().optional() }).strict())
      .optional(),
    preferenceShare: frac.optional(),
    order: z.enum(['points-first', 'random-first']).optional(),
    randomWeight: z.literal('points+1').optional(),
    pool: z.enum(['all', 'resident', 'nonresident']).optional(),
    weighting: z.enum(['squared-points', 'points']).optional(),
    weightFormula: z.enum(['one-plus-squared', 'doubled-then-cubed', 'cubed']).optional(),
    tiers: z.array(z.object({ minPoints: z.number(), share: z.number().min(0).max(1).optional() })).optional(),
    tierCarry: z.boolean().optional(),
    randomPool: z.literal('no-points').optional(),
    pointsUnpublished: z.boolean().optional(),
    oneIn: z.number().min(1).optional(),
    noteZh: z.string().optional(),
  })
  .strict();

export const categorySchema = z
  .object({ id: categoryId, nameZh: z.string(), nameEn: z.string(), descriptionZh: z.string(), order: z.number() })
  .strict();

export const speciesSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    nameZh: z.string(),
    nameEn: z.string(),
    scientificName: z.string().optional(),
    category: categoryId,
    group: z.string().optional(),
    summaryZh: z.string(),
    aliasesEn: z.array(z.string()).optional(),
    aliasesZh: z.array(z.string()).optional(),
    subspecies: z.array(z.object({ nameZh: z.string(), nameEn: z.string(), rangeZh: z.string().optional() }).strict()).optional(),
    image: image.optional(),
    usStates: z.array(stateCode),
    usStatesNoteZh: z.string().optional(),
    memberOf: z.string().optional(),
    settings: z.array(z.enum(['wild', 'high-fence'])).min(1).optional(),
    settingsNoteZh: z.string().optional(),
  })
  .strict();

export const stateInfoSchema = z
  .object({
    code: stateCode,
    nameZh: z.string(),
    nameEn: z.string(),
    agency: z.object({ name: z.string(), url: z.string().url() }).strict(),
    licenseYear: z.string(),
    center: z.tuple([z.number(), z.number()]),
    zoom: z.number(),
    mapNoteZh: z.string().optional(),
    mapWithheld: z.boolean().optional(),
    licenses: z.array(fee),
    feesNoteZh: z.string().optional(),
    pointSystem: z
      .object({
        type: z.enum(['preference', 'bonus', 'modified-preference', 'random', 'hybrid', 'none']),
        summaryZh: z.string(),
        headlineZh: z.string().optional(),
        explainZh: z.string(),
        rows: z
          .array(
            z
              .object({
                speciesZh: z.string(),
                speciesIds: z.array(z.string()),
                choices: z.string(),
                firstRoundZh: z.string(),
                splitZh: z.string(),
                nonresidentZh: z.string(),
                resetZh: z.string(),
              })
              .strict(),
          )
          .optional(),
        keyPointsZh: z.array(z.string()).optional(),
      })
      .strict(),
    deadlines: z.array(
      z
        .object({
          id: z.string(),
          titleZh: z.string(),
          date: isoDate,
          speciesIds: z.array(z.string()),
          noteZh: z.string().optional(),
          url: z.string().url().optional(),
        })
        .strict(),
    ),
    rules: z.array(
      z
        .object({
          id: z.string(),
          titleZh: z.string(),
          summaryZh: z.string().optional(),
          essential: z.boolean().optional(),
          bodyZh: z.string(),
          url: z.string().url().optional(),
        })
        .strict(),
    ),
    sources,
    verifiedAt: isoDate,
  })
  .strict();

export const stateSpeciesSchema = z
  .object({
    speciesId: z.string(),
    status: z.enum(['open', 'prohibited', 'limited']),
    access: z.array(access),
    summaryZh: z.string(),
    seasonsZh: z.string().optional(),
    bagLimitZh: z.string().optional(),
    tagFees: z.array(fee).optional(),
    zoneLayer: z.string().optional(),
    zonesNotDrawnZh: z.string().optional(),
    residentOnly: z.boolean().optional(),
    sources,
    verifiedAt: isoDate,
  })
  .strict();

export const huntSchema = z
  .object({
    id: z.string(),
    state: stateCode,
    speciesIds: z.array(z.string()).min(1),
    zoneLayer: z.string().optional(),
    zoneIds: z.array(z.string()),
    huntCode: z.string().optional(),
    huntCodeNext: z.object({ code: z.string(), season: z.string() }).optional(),
    pointPool: z.string().regex(/^[a-z0-9-]+$/).optional(),
    name: z.string(),
    nameZh: z.string().optional(),
    weapon: z.enum(['general', 'archery', 'muzzleloader', 'shotgun', 'rifle', 'apprentice', 'mobility-impaired', 'other']),
    access,
    accessNonresident: access.optional(),
    sexZh: z.string().optional(),
    seasonZh: z.string().optional(),
    quota: z.number().nonnegative().optional(),
    nonresidentQuota: z.number().nonnegative().optional(),
    residentOnly: z.boolean().optional(),
    nonresidentOnly: z.boolean().optional(),
    nonresidentGuideRequired: z.boolean().optional(),
    privateLandOnly: z.boolean().optional(),
    draw: drawStats.optional(),
    drawNonresident: drawStats.optional(),
    harvest: z
      .object({
        year: z.number().int(),
        hunters: z.number().nonnegative().optional(),
        harvest: z.number().nonnegative().optional(),
        successRate: frac.optional(),
        perHunter: z.number().nonnegative().optional(),
        hunterVisits: z.number().nonnegative().optional(),
        noteZh: z.string().optional(),
      })
      .strict()
      .optional(),
    quality: z.object({ score: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]), basisZh: z.string().min(1) }).strict().optional(),
    publicLandZh: z.string().optional(),
    notesZh: z.string().optional(),
    sources,
    verifiedAt: isoDate,
  })
  .strict();

export const businessSchema = z
  .object({
    id: z.string(),
    type: z.enum(['guide', 'taxidermist', 'butcher']),
    name: z.string(),
    city: z.string(),
    county: z.string().optional(),
    lat: z.number().min(18).max(72),
    lng: z.number().min(-180).max(-60),
    geoPrecision: z.enum(['address', 'city']),
    phone: z.string().optional(),
    website: z.string().url().optional(),
    speciesIds: z.array(z.string()).optional(),
    licenseNo: z.string().optional(),
    descriptionZh: z.string().optional(),
    sources: sources.min(1),
    verifiedAt: isoDate,
  })
  .strict();

export const drawHistorySchema = z
  .object({
    huntId: z.string(),
    years: z.array(drawStats), // empty for hunts drawn only by nonresidents (data.test checks)
    yearsNonresident: z.array(drawStats).min(1).optional(),
    noteZh: z.string().optional(),
    sources,
    verifiedAt: isoDate,
  })
  .strict();

const recipe = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    style: z.enum(['zh', 'west']),
    nameZh: z.string().min(1),
    nameEn: z.string().optional(),
    cutZh: z.string().min(1),
    servings: z.number().int().positive().optional(),
    timeZh: z.string().optional(),
    ingredientsZh: z.array(z.string().min(1)).min(2),
    stepsZh: z.array(z.string().min(1)).min(2),
    tipsZh: z.string().optional(),
    adaptedFrom: source.optional(),
  })
  .strict();

export const eatingSchema = z
  .object({
    speciesId: z.string(),
    rating: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
    inferred: z.literal(true).optional(),
    summaryZh: z.string().min(1).max(40),
    detailZh: z.string().min(1),
    safety: z.array(
      z
        .object({
          topic: z.enum(['trichinella', 'tularemia', 'cwd', 'brucellosis', 'toxoplasma', 'roundworm', 'salmonella', 'lead', 'mercury', 'selenium', 'other']),
          noteZh: z.string().min(1),
          source,
        })
        .strict(),
    ),
    fieldCareZh: z.string().optional(),
    recipes: z.array(recipe),
    moreRecipes: z.array(
      z
        .object({
          title: z.string().min(1),
          site: z.string().min(1),
          url: z.string().url(),
          style: z.enum(['zh', 'west', 'other']),
          kind: z.enum(['game', 'domestic']),
          noteZh: z.string().optional(),
        })
        .strict(),
    ),
    sources,
    verifiedAt: isoDate,
  })
  .strict();

export const stateNotesSchema = z
  .object({
    speciesId: z.string(),
    verifiedAt: isoDate,
    notes: z.array(
      z
        .object({
          state: stateCode,
          basis: z.enum(['season', 'draw', 'otc-quota', 'year-round', 'invasive-removal', 'trapping-only']),
          publicLand: z.boolean().optional(),
          closed: z.literal(true).optional(),
          noteZh: z.string().min(1),
          url: z.string().url(),
          verification: z.enum(['official', 'secondary', 'partial']),
        })
        .strict(),
    ),
  })
  .strict();
