/**
 * The way of a creator: my niche, my ideas, my videos. These steps are used by
 * several screens, so that one button can do several of them.
 */
import {
  expandSearches,
  findNiches,
  summarizeChannel,
  type AiVideo,
  type CreatorProfile,
  type Languages,
} from './ai/tasks'
import { backend, BackendError, toBackendError } from './backend'
import { toRows, type VideoRow } from './filters'
import {
  asJson,
  depths,
  draftDetailsSchema,
  briefSchema,
  nicheDetailsSchema,
  projectDetailsSchema,
  records,
  type Draft,
  type Project,
  type ProjectDetails,
  type Topic,
} from './records'
import { toLines } from './text'

/** Fewer videos than this give no good niches. */
export const ENOUGH_VIDEOS = 20

export const toAiVideo = ({ video, channel }: VideoRow): AiVideo => ({
  id: video.id,
  title: video.title,
  channel: channel?.title ?? '',
  date: video.publishedAt?.slice(0, 10) ?? '',
  description: video.description,
})

export const toProfile = ({ goal, region, details }: Project): CreatorProfile => ({
  interest: goal,
  style: details.style,
  ...(region && { region }),
  ...(details.audience && { audience: details.audience }),
  ...(details.budget && { budget: details.budget }),
  ...(details.skills && { skills: details.skills }),
  ...(details.timePerWeek && { timePerWeek: details.timePerWeek }),
  ...(details.avoid && { avoid: details.avoid }),
})

// ---------------------------------------------------------------- my niche

export interface NewProject extends Partial<ProjectDetails> {
  name: string
  goal: string
  language: string
  region: string
}

export async function createProject({ name, goal, language, region, ...details }: NewProject) {
  const [id] = await records.save('projects', [
    {
      fields: {
        name: name.trim().slice(0, 200),
        goal: goal.trim(),
        language: language.trim() || 'en',
        region: region.trim().toUpperCase() || null,
        details: asJson(projectDetailsSchema.parse(details)),
      },
    },
  ])
  const project = (await records.list('projects')).find((item) => item.id === id)
  if (!project) throw new BackendError('not_found', 'The project was not saved', true)
  return project
}

export const saveProjectDetails = (project: Project, part: Partial<ProjectDetails>) =>
  records.save('projects', [
    { id: project.id, fields: { details: asJson({ ...project.details, ...part }) } },
  ])

export interface AiChoice {
  provider: string
  languages: Languages
}

/** Lets the AI sort videos into niches, and saves them. Gives how many were found. */
export async function sortIntoNiches(
  project: Project,
  rows: readonly VideoRow[],
  { provider, languages }: AiChoice,
  options: { signal: AbortSignal },
) {
  const result = await findNiches(
    toProfile(project),
    rows.map(toAiVideo),
    provider,
    languages,
    options,
  )
  await records.save(
    'niches',
    result.niches.map((niche) => ({
      fields: {
        project_id: project.id,
        name: niche.name,
        description: niche.description,
        audience: niche.audience,
        reason: niche.fit,
        source: 'ai',
        details: asJson(nicheDetailsSchema.parse(niche)),
      },
      evidence: niche.evidence,
    })),
  )
  const run = {
    at: new Date().toISOString(),
    provider: result.provider,
    model: result.model,
    promptVersion: result.promptVersion,
    ...result.coverage,
    found: result.niches.length,
  }
  await saveProjectDetails(project, { runs: [run, ...project.details.runs].slice(0, 20) })
  return result.niches.length
}

export type FlowStep =
  | { step: 'channel' }
  | { step: 'thinking' }
  | { step: 'searching'; done: number; total: number }
  | { step: 'sorting'; videos: number }

interface FlowOptions {
  signal: AbortSignal
  onStep: (step: FlowStep) => void
}

/** Reads the creator's own channel and describes what it is about. */
export async function readOwnChannel(
  link: string,
  { provider, languages }: AiChoice,
  { signal, onStep }: FlowOptions,
) {
  onStep({ step: 'channel' })
  const { channel, videos } = await backend.channelUploads(link, 50, { signal })
  if (videos.length < 3) {
    throw new BackendError('channel_too_new', 'Not enough public videos', false)
  }
  const rows = toRows(videos, [channel])
  const summary = await patiently(signal, () =>
    summarizeChannel(rows.map(toAiVideo), provider, languages.answer, { signal }),
  )
  const themes = summary.themes.map((theme) => theme.name).join(', ')
  return {
    name: channel.title,
    goal: `${summary.summary} ${themes}`.trim().slice(0, 600),
  }
}

/**
 * Everything from an interest to niches: suggests searches, runs them, and
 * sorts the videos. What was done is saved after each step, so the user can go
 * on by hand if a later step fails.
 */
export async function findMyNiches(
  start: Project,
  ai: AiChoice,
  { signal, onStep }: FlowOptions,
): Promise<number> {
  let project = start
  onStep({ step: 'thinking' })
  const { searches } = await patiently(signal, () =>
    expandSearches(toProfile(project), depths[project.details.depth], ai.languages, { signal }),
  )
  project = { ...project, details: { ...project.details, searches } }
  await saveProjectDetails(project, {})

  let problem: unknown
  for (const [done, { text }] of searches.entries()) {
    onStep({ step: 'searching', done, total: searches.length })
    try {
      await searchForProject(project, text, signal)
    } catch (error) {
      // One search that fails does not lose the others.
      if (toBackendError(error).code === 'cancelled') throw error
      problem = error
    }
  }
  const ids = await backend.projectVideos(project.id)
  const known = await backend.knownDetails(ids)
  const rows = toRows(known.videos, known.channels)
  if (rows.length < ENOUGH_VIDEOS) {
    throw problem ?? new BackendError('too_few_videos', 'Not enough videos', false)
  }
  onStep({ step: 'sorting', videos: rows.length })
  return patiently(signal, () => sortIntoNiches(project, rows, ai, { signal }))
}

export const searchForProject = (project: Project, query: string, signal: AbortSignal) =>
  backend.search(
    {
      query,
      filters: {
        pages: 1,
        ...(project.region && { region: project.region }),
        ...(project.language && { language: project.language }),
      },
      refresh: false,
      project: project.id,
    },
    { signal },
  )

/** Free AI plans allow little text each minute. A short wait is done for the user. */
async function patiently<T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    const { code, retryAfter } = toBackendError(error)
    if (code !== 'ai_rate_limited' || !retryAfter || retryAfter > 90) throw error
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, (retryAfter + 1) * 1000)
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new BackendError('cancelled', 'Stopped while waiting', false))
      })
    })
    return work()
  }
}

/** The niche of the creator's channel. Home, ideas and videos start from it. */
export async function chooseNiche(id: number) {
  await records.save('niches', [{ id, fields: { status: 'shortlisted' } }])
  await backend.setSetting('my_niche', String(id))
}

// --------------------------------------------------------------- my videos

/** Starts a video from an idea, or finds the one that was started before. */
export async function startVideo(topic: Topic): Promise<number> {
  const known = await records.list('drafts', { column: 'topic_id', value: topic.id })
  if (known[0]) return known[0].id
  const brief = briefSchema.parse({ hook: topic.hook, outline: topic.outline })
  const [id] = await records.save('drafts', [
    {
      fields: {
        topic_id: topic.id,
        title: topic.title,
        details: asJson(draftDetailsSchema.parse({ brief, references: topic.evidence })),
      },
    },
  ])
  await records.save('topics', [{ id: topic.id, fields: { status: 'filming' } }])
  return id ?? 0
}

export const videoParts = ['title', 'brief', 'script', 'publish'] as const
export type VideoPart = (typeof videoParts)[number]

/** Which parts of a video are done. */
export function videoProgress(draft: Draft): Record<VideoPart, boolean> {
  const { brief } = draft.details
  return {
    title: draft.title.trim() !== '',
    // An idea brings a hook and steps. The plan also says who it is for and why.
    brief: brief.promise.trim() !== '' && toLines(brief.outline).length > 1,
    script: draft.script.trim().split(/\s+/).length >= 30,
    publish: draft.published_video_id !== null,
  }
}

export const nextPart = (draft: Draft): VideoPart | undefined => {
  const done = videoProgress(draft)
  return videoParts.find((part) => !done[part])
}
