// Runtime validation mirroring src/types.ts. Used by src/data.test.ts.
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const source = z.object({ label: z.string().min(1), url: z.string().url(), accessed: isoDate.optional() }).strict();
const sources = z.array(source);
const image = z.object({ url: z.string().min(1), credit: z.string(), license: z.string(), sourceUrl: z.string().url() }).strict();
const categoryId = z.enum(['big-game', 'mountain-game', 'turkey', 'upland', 'waterfowl', 'small-game', 'predators', 'exotics']);
const stateCode = z.string().regex(/^[A-Z]{2}$/);
const access = z.enum(['draw', 'otc', 'otc-quota', 'landowner', 'auction-raffle']);
const fee = z
  .object({
    nameZh: z.string(),
    nameEn: z.string(),
    residentFee: z.number().nonnegative().optional(),
    nonresidentFee: z.number().nonnegative().optional(),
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
    image: image.optional(),
    usStates: z.array(stateCode),
    usStatesNoteZh: z.string().optional(),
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
    licenses: z.array(fee),
    pointSystem: z
      .object({
        type: z.enum(['preference', 'bonus', 'modified-preference', 'random', 'hybrid', 'none']),
        summaryZh: z.string(),
        explainZh: z.string(),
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
    rules: z.array(z.object({ id: z.string(), titleZh: z.string(), bodyZh: z.string(), url: z.string().url().optional() }).strict()),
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
    residentOnly: z.boolean().optional(),
    sources,
    verifiedAt: isoDate,
  })
  .strict();

const frac = z.number().min(0).max(1);
export const huntSchema = z
  .object({
    id: z.string(),
    state: stateCode,
    speciesIds: z.array(z.string()).min(1),
    zoneLayer: z.string().optional(),
    zoneIds: z.array(z.string()),
    huntCode: z.string().optional(),
    name: z.string(),
    nameZh: z.string().optional(),
    weapon: z.enum(['general', 'archery', 'muzzleloader', 'shotgun', 'rifle', 'apprentice', 'mobility-impaired', 'other']),
    access,
    sexZh: z.string().optional(),
    seasonZh: z.string().optional(),
    quota: z.number().nonnegative().optional(),
    nonresidentQuota: z.number().nonnegative().optional(),
    draw: z
      .object({
        year: z.number().int(),
        applicants: z.number().nonnegative().optional(),
        tags: z.number().nonnegative().optional(),
        drawn: z.number().nonnegative().optional(),
        minPointsDrawn: z.number().nonnegative().optional(),
        byPoints: z
          .array(z.object({ points: z.number().nonnegative(), applicants: z.number().nonnegative(), drawn: z.number().nonnegative().optional() }).strict())
          .optional(),
        preferenceShare: frac.optional(),
        order: z.enum(['points-first', 'random-first']).optional(),
        noteZh: z.string().optional(),
      })
      .strict()
      .optional(),
    harvest: z
      .object({
        year: z.number().int(),
        hunters: z.number().nonnegative().optional(),
        harvest: z.number().nonnegative().optional(),
        successRate: frac.optional(),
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
