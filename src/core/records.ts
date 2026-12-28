import { z } from 'zod'
import { backend, type SaveRow } from './backend'

/** Reads a JSON column. Missing or old parts get their default. */
function json<T extends z.ZodType>(schema: T) {
  return z.string().transform((text): z.output<T> => {
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      value = {}
    }
    const parsed = schema.safeParse(value)
    return parsed.success ? parsed.data : schema.parse({})
  })
}

const text = z.string()
const texts = z.array(z.string()).catch([])
const optional = z.string().catch('')
const id = z.number()
const labels = z.array(z.string())
const flag = z.number().transform((value) => value === 1)

// ---------------------------------------------------------------- projects

export const styles = ['either', 'faceless', 'on camera'] as const
export const depths = { quick: 3, normal: 5, deep: 10 } as const
export type Depth = keyof typeof depths

export const projectDetailsSchema = z.object({
  audience: optional,
  style: z.enum(styles).catch('either'),
  budget: optional,
  skills: optional,
  timePerWeek: optional,
  avoid: optional,
  depth: z.enum(['quick', 'normal', 'deep']).catch('normal'),
  searches: z.array(z.object({ text, reason: optional })).catch([]),
  runs: z
    .array(
      z.object({
        at: text,
        provider: text,
        model: text,
        promptVersion: text,
        used: z.number(),
        total: z.number(),
        found: z.number(),
      }),
    )
    .catch([]),
})
export type ProjectDetails = z.infer<typeof projectDetailsSchema>

const projectSchema = z.object({
  id,
  name: text,
  goal: text,
  language: text.nullable(),
  region: text.nullable(),
  details: json(projectDetailsSchema),
  created_at: text,
})
export type Project = z.infer<typeof projectSchema>

// ------------------------------------------------------ niches and topics

export const checks = ['interest', 'skill', 'cost', 'twenty'] as const

export const nicheDetailsSchema = z.object({
  formats: texts,
  risks: texts,
  searches: texts,
  unsure: optional,
  checks: z.array(z.enum(checks)).catch([]),
})
export type NicheDetails = z.infer<typeof nicheDetailsSchema>

const nicheSchema = z.object({
  id,
  project_id: z.number(),
  name: text,
  description: text,
  audience: text,
  reason: text,
  details: json(nicheDetailsSchema),
  source: z.enum(['user', 'ai']),
  status: z.enum(['new', 'shortlisted', 'rejected']),
  notes: text,
  evidence: z.array(text),
  labels,
  created_at: text,
})
export type Niche = z.infer<typeof nicheSchema>

export const topicStatuses = [
  'idea',
  'researching',
  'ready',
  'filming',
  'published',
  'rejected',
] as const
export type TopicStatus = (typeof topicStatuses)[number]

export const topicDetailsSchema = z.object({
  question: optional,
  keywords: texts,
  difference: optional,
  effort: z.enum(['low', 'medium', 'high']).nullable().catch(null),
})
export type TopicDetails = z.infer<typeof topicDetailsSchema>

const topicSchema = z.object({
  id,
  niche_id: z.number().nullable(),
  title: text,
  angle: text,
  hook: text,
  /** One step per line. */
  outline: text,
  details: json(topicDetailsSchema),
  source: z.enum(['user', 'ai']),
  status: z.enum(topicStatuses),
  notes: text,
  evidence: z.array(text),
  labels,
  created_at: text,
})
export type Topic = z.infer<typeof topicSchema>

// ----------------------------------------------------------------- planner

export const briefSchema = z.object({
  goal: optional,
  viewer: optional,
  promise: optional,
  hook: optional,
  outline: optional,
  visuals: optional,
  facts: optional,
})
export type Brief = z.infer<typeof briefSchema>

export const draftDetailsSchema = z.object({
  brief: briefSchema.catch(() => briefSchema.parse({})),
  references: texts,
  worked: optional,
  /** The day on which the reminder was shown. */
  reminded: optional,
})
export type DraftDetails = z.infer<typeof draftDetailsSchema>

const draftSchema = z.object({
  id,
  topic_id: z.number().nullable(),
  title: text,
  description: text,
  tags: json(z.array(text).catch([])),
  script: text,
  /** Local date such as 2026-01-31, or null. */
  planned_at: text.nullable(),
  published_video_id: text.nullable(),
  details: json(draftDetailsSchema),
  notes: text,
  created_at: text,
})
export type Draft = z.infer<typeof draftSchema>

export const transcriptDetailsSchema = z.object({
  summary: optional,
  hook: optional,
  structure: texts,
})

const transcriptSchema = z.object({
  id,
  video_id: text.nullable(),
  title: text,
  text,
  details: json(transcriptDetailsSchema),
  created_at: text,
})
export type Transcript = z.infer<typeof transcriptSchema>

// ------------------------------------------------- library and following

const savedItemSchema = z.object({
  id,
  kind: z.enum(['video', 'channel']),
  youtube_id: text,
  folder: text,
  note: text,
  labels,
  created_at: text,
})
export type SavedItem = z.infer<typeof savedItemSchema>

const watchedSchema = z.object({
  id,
  channel_id: text,
  group_name: text,
  auto_refresh: flag,
  note: text,
  added_at: text,
  checked_at: text.nullable(),
})
export type Watched = z.infer<typeof watchedSchema>

const searchFiltersSchema = z.object({
  order: z.enum(['relevance', 'date', 'views']).optional(),
  length: z.enum(['any', 'short', 'medium', 'long']).optional(),
  withinDays: z.number().nullish(),
  after: z.string().nullish(),
  before: z.string().nullish(),
  region: z.string().nullish(),
  language: z.string().nullish(),
  pages: z.number().catch(1),
})

const searchSchema = z.object({
  id,
  query: text,
  filters: json(searchFiltersSchema),
  pages: z.number(),
  project_id: z.number().nullable(),
  saved: flag,
  watch: flag,
  created_at: text,
})
export type SavedSearch = z.infer<typeof searchSchema>

const alertSchema = z.object({
  id,
  kind: z.enum(['upload', 'title', 'match']),
  channel_id: text,
  video_id: text,
  old_title: text.nullable(),
  search_query: text.nullable(),
  is_read: flag,
  fetched_at: text,
})
export type Alert = z.infer<typeof alertSchema>

// -------------------------------------------------------------------- API

const tables = {
  projects: projectSchema,
  niches: nicheSchema,
  topics: topicSchema,
  drafts: draftSchema,
  transcripts: transcriptSchema,
  saved_items: savedItemSchema,
  watchlist: watchedSchema,
  searches: searchSchema,
  alerts: alertSchema,
}
export type TableName = keyof typeof tables
export type RecordOf<T extends TableName> = z.infer<(typeof tables)[T]>

export const records = {
  /** Newest first. */
  async list<T extends TableName>(
    table: T,
    filter?: { column: string; value: string | number },
  ): Promise<RecordOf<T>[]> {
    const rows = await backend.listRecords(table, filter)
    return z.array(tables[table]).parse(rows) as RecordOf<T>[]
  },
  /** Everything in one call is saved together, or not at all. */
  save: (table: TableName, rows: SaveRow[]) => backend.changeRecords(table, rows, []),
  remove: (table: TableName, ids: number[]) => backend.changeRecords(table, [], ids),
  change: backend.changeRecords,
}

/** For the JSON columns. */
export const asJson = (value: unknown) => JSON.stringify(value)
