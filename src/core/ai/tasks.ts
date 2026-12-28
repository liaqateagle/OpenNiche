import { z } from 'zod'
import briefPrompt from '../../../prompts/brief.md?raw'
import channelSummaryPrompt from '../../../prompts/channel_summary.md?raw'
import draftReviewPrompt from '../../../prompts/draft_review.md?raw'
import expandSearchesPrompt from '../../../prompts/expand_searches.md?raw'
import findNichesPrompt from '../../../prompts/find_niches.md?raw'
import findTopicsPrompt from '../../../prompts/find_topics.md?raw'
import scriptPrompt from '../../../prompts/script.md?raw'
import titlesPrompt from '../../../prompts/titles.md?raw'
import transcriptSummaryPrompt from '../../../prompts/transcript_summary.md?raw'
import translateSearchPrompt from '../../../prompts/translate_search.md?raw'
import viewerQuestionsPrompt from '../../../prompts/viewer_questions.md?raw'
import { BackendError } from '../backend'
import { cleanList, removeClaims, resolveRefs, uniqueList } from './clean'
import { dataBudget, fit, languageName, shorten } from './prompt'
import type { Brief } from '../records'
import { runTask, type TaskOptions } from './run'

const text = z.string().trim().min(1)
const list = z.array(z.string())

/** The only parts of a video that are sent to an AI provider. */
export interface AiVideo {
  id: string
  title: string
  channel: string
  /** Such as 2026-01-31. */
  date: string
  description: string
}

export interface AiComment {
  id: string
  videoId: string
  text: string
}

export interface Languages {
  /** The language of the videos. */
  content: string
  /** The language of the explanations. */
  answer: string
}

export interface CreatorProfile {
  interest: string
  audience?: string
  region?: string
  style?: 'faceless' | 'on camera' | 'either'
  budget?: string
  skills?: string
  timePerWeek?: string
  avoid?: string
}

/** How much of the data the AI read. */
export interface Coverage {
  used: number
  total: number
}

// Short refs instead of IDs: models copy them without mistakes, and they are cheaper.
function numbered<T>(items: readonly T[], letter: string) {
  return new Map(items.map((item, index) => [`${letter}${index + 1}`, item]))
}

function videoData(videos: readonly AiVideo[], provider: string) {
  const toSend = (video: AiVideo, ref = 'v000') => ({
    ref,
    title: video.title,
    channel: video.channel,
    date: video.date,
    description: shorten(video.description, 160),
  })
  const used = numbered(
    fit(videos, dataBudget(provider), (video) => toSend(video)),
    'v',
  )
  return {
    refs: used,
    data: [...used].map(([ref, video]) => toSend(video, ref)),
    coverage: { used: used.size, total: videos.length } satisfies Coverage,
  }
}

const noEvidence = () =>
  new BackendError('ai_no_evidence', 'No answer was supported by the videos', true)

// ---------------------------------------------------------------- searches

const searchesAnswer = z.object({
  searches: z.array(z.object({ text, reason: z.string() })).min(1),
})

export async function expandSearches(
  profile: CreatorProfile,
  count: number,
  languages: Languages,
  options?: TaskOptions,
) {
  const { answer, ...run } = await runTask(
    {
      name: 'expand_searches',
      prompt: expandSearchesPrompt,
      answer: searchesAnswer,
      input: { ...profile, contentLanguage: languages.content, count },
      answerLanguage: languages.answer,
    },
    options,
  )
  const seen = new Set<string>()
  const different = answer.searches.filter(({ text }) => {
    const known = seen.has(text.toLowerCase())
    seen.add(text.toLowerCase())
    return !known
  })
  const searches = different.slice(0, count).map((search) => ({
    text: shorten(search.text, 100),
    reason: removeClaims(search.reason),
  }))
  return { ...run, searches }
}

// ------------------------------------------------------------------ niches

const nichesAnswer = z.object({
  niches: z.array(
    z.object({
      name: text,
      description: text,
      audience: text,
      fit: z.string(),
      formats: list,
      evidence: list,
      risks: list,
      searches: list,
      unsure: z.string(),
    }),
  ),
})

export interface NicheIdea {
  name: string
  description: string
  audience: string
  fit: string
  formats: string[]
  /** Video IDs that were really in the input. */
  evidence: string[]
  risks: string[]
  searches: string[]
  unsure: string
}

export async function findNiches(
  profile: CreatorProfile,
  videos: readonly AiVideo[],
  provider: string,
  languages: Languages,
  options?: TaskOptions,
) {
  const { refs, data, coverage } = videoData(videos, provider)
  const { answer, ...run } = await runTask(
    {
      name: 'find_niches',
      prompt: findNichesPrompt,
      answer: nichesAnswer,
      input: { ...profile, contentLanguage: languages.content },
      data,
      answerLanguage: languages.answer,
    },
    options,
  )
  const niches = answer.niches
    .map((niche): NicheIdea => ({
      name: niche.name,
      description: removeClaims(niche.description),
      audience: removeClaims(niche.audience),
      fit: removeClaims(niche.fit),
      formats: cleanList(niche.formats, 6),
      evidence: resolveRefs(niche.evidence, refs)
        .slice(0, 8)
        .map((video) => video.id),
      risks: cleanList(niche.risks, 6),
      searches: uniqueList(niche.searches, 5),
      unsure: removeClaims(niche.unsure),
    }))
    .filter((niche) => niche.evidence.length > 0)
  if (niches.length === 0) throw noEvidence()
  return {
    ...run,
    niches,
    coverage,
    /** Ideas that were left out because no real video supports them. */
    unsupported: answer.niches.length - niches.length,
  }
}

// ------------------------------------------------------------------ topics

const topicsAnswer = z.object({
  topics: z.array(
    z.object({
      title: text,
      angle: text,
      question: z.string(),
      hook: z.string(),
      outline: list,
      keywords: list,
      evidence: list,
      difference: z.string(),
      effort: z.enum(['low', 'medium', 'high']),
    }),
  ),
})

export interface TopicRequest {
  niche: string
  nicheDescription?: string
  audience?: string
  count: 10 | 20 | 30
  format?: string
  viewerLevel?: 'beginner' | 'intermediate' | 'advanced'
  timing?: 'evergreen' | 'current'
  avoid?: string
}

export async function findTopics(
  request: TopicRequest,
  videos: readonly AiVideo[],
  provider: string,
  languages: Languages,
  options?: TaskOptions,
) {
  const { refs, data, coverage } = videoData(videos, provider)
  const { answer, ...run } = await runTask(
    {
      name: 'find_topics',
      prompt: findTopicsPrompt,
      answer: topicsAnswer,
      input: { ...request, contentLanguage: languages.content },
      data,
      answerLanguage: languages.answer,
    },
    options,
  )
  const topics = answer.topics
    .map((topic) => ({
      ...topic,
      angle: removeClaims(topic.angle),
      outline: cleanList(topic.outline, 8),
      keywords: uniqueList(topic.keywords, 5),
      evidence: resolveRefs(topic.evidence, refs)
        .slice(0, 5)
        .map((video) => video.id),
      difference: removeClaims(topic.difference),
    }))
    .filter((topic) => topic.evidence.length > 0)
    .slice(0, request.count)
  if (topics.length === 0) throw noEvidence()
  return { ...run, topics, coverage }
}

// --------------------------------------------------------------- questions

const questionsAnswer = z.object({
  questions: z.array(z.object({ question: text, evidence: list })),
})

export async function findViewerQuestions(
  comments: readonly AiComment[],
  provider: string,
  languages: Languages,
  options?: TaskOptions,
) {
  const toSend = (comment: AiComment, ref = 'c000') => ({ ref, text: shorten(comment.text, 400) })
  const refs = numbered(
    fit(comments, dataBudget(provider), (comment) => toSend(comment)),
    'c',
  )
  const { answer, ...run } = await runTask(
    {
      name: 'viewer_questions',
      prompt: viewerQuestionsPrompt,
      answer: questionsAnswer,
      input: { contentLanguage: languages.content },
      data: [...refs].map(([ref, comment]) => toSend(comment, ref)),
      answerLanguage: languages.answer,
    },
    options,
  )
  const questions = answer.questions
    .map(({ question, evidence }) => ({ question, comments: resolveRefs(evidence, refs) }))
    .filter(({ comments }) => comments.length > 0)
    .slice(0, 20)
  const coverage: Coverage = { used: refs.size, total: comments.length }
  return { ...run, questions, coverage }
}

// ---------------------------------------------------------- other language

export async function translateSearch(
  search: string,
  target: string,
  answerLanguage: string,
  options?: TaskOptions,
) {
  const { answer } = await runTask(
    {
      name: 'translate_search',
      prompt: translateSearchPrompt,
      answer: z.object({ text, note: z.string() }),
      input: { search, targetLanguage: languageName(target) },
      answerLanguage,
    },
    options,
  )
  return { text: shorten(answer.text, 100), note: removeClaims(answer.note) }
}

// ----------------------------------------------------------------- planner

export interface VideoPlan {
  title: string
  angle?: string
  question?: string
  audience?: string
  style?: string
}

export async function writeBrief(
  plan: VideoPlan,
  references: readonly AiVideo[],
  provider: string,
  languages: Languages,
  /** Writes one part again and keeps the rest. */
  redo?: { part: keyof Brief; current: Brief },
  options?: TaskOptions,
): Promise<Brief> {
  const { data } = videoData(references, provider)
  const { answer } = await runTask(
    {
      name: 'brief',
      prompt: briefPrompt,
      answer: z.object({
        goal: text,
        viewer: text,
        promise: text,
        hook: text,
        outline: list,
        visuals: list,
        facts: list,
      }),
      input: {
        ...plan,
        contentLanguage: languages.content,
        ...(redo && { redo: redo.part, current: redo.current }),
      },
      data,
      answerLanguage: languages.answer,
    },
    options,
  )
  const brief: Brief = {
    goal: removeClaims(answer.goal),
    viewer: removeClaims(answer.viewer),
    promise: removeClaims(answer.promise),
    hook: answer.hook,
    outline: uniqueList(answer.outline, 10).join('\n'),
    visuals: uniqueList(answer.visuals, 12).join('\n'),
    facts: uniqueList(answer.facts, 12).join('\n'),
  }
  return redo ? { ...redo.current, [redo.part]: brief[redo.part] } : brief
}

export async function suggestTitles(
  plan: VideoPlan,
  references: readonly AiVideo[],
  provider: string,
  languages: Languages,
  options?: TaskOptions,
) {
  const { answer } = await runTask(
    {
      name: 'titles',
      prompt: titlesPrompt,
      answer: z.object({ titles: z.array(z.object({ text, style: z.string() })).min(1) }),
      input: { ...plan, contentLanguage: languages.content },
      data: videoData(references, provider).data,
      answerLanguage: languages.answer,
    },
    options,
  )
  return answer.titles.slice(0, 10)
}

export async function writeScript(
  plan: VideoPlan,
  brief: Brief,
  references: readonly AiVideo[],
  provider: string,
  languages: Languages,
  options?: TaskOptions,
) {
  const { answer } = await runTask(
    {
      name: 'script',
      prompt: scriptPrompt,
      answer: z.object({ script: text, description: z.string(), tags: list }),
      input: { ...plan, plan: brief, contentLanguage: languages.content },
      // The script follows the plan. A few titles are enough to stay different.
      data: videoData(references.slice(0, 5), provider).data,
      answerLanguage: languages.content,
    },
    options,
  )
  return { ...answer, tags: uniqueList(answer.tags, 10) }
}

export async function reviewDraft(
  draft: { title: string; description: string; tags: string; opening: string },
  languages: Languages,
  options?: TaskOptions,
) {
  const { answer } = await runTask(
    {
      name: 'draft_review',
      prompt: draftReviewPrompt,
      answer: z.object({
        good: list,
        consider: z.array(
          z.object({ part: z.enum(['title', 'description', 'tags', 'opening']), advice: text }),
        ),
      }),
      input: { contentLanguage: languages.content },
      data: [{ ...draft, description: shorten(draft.description, 3000) }],
      answerLanguage: languages.answer,
    },
    options,
  )
  return {
    good: cleanList(answer.good, 4),
    consider: answer.consider
      .map(({ part, advice }) => ({ part, advice: removeClaims(advice) }))
      .filter(({ advice }) => advice)
      .slice(0, 6),
  }
}

export async function summarizeTranscript(
  transcript: string,
  provider: string,
  answerLanguage: string,
  options?: TaskOptions,
) {
  const chunks = (transcript.match(/[\s\S]{1,800}(?:\s|$)/g) ?? [transcript]).map((c) => c.trim())
  const used = fit(chunks, dataBudget(provider), (chunk) => ({ text: chunk }))
  const { answer } = await runTask(
    {
      name: 'transcript_summary',
      prompt: transcriptSummaryPrompt,
      answer: z.object({ summary: text, hook: z.string(), structure: list }),
      input: {},
      data: used.map((chunk) => ({ text: chunk })),
      answerLanguage,
    },
    options,
  )
  const coverage: Coverage = { used: used.length, total: chunks.length }
  return { ...answer, structure: uniqueList(answer.structure, 8), coverage }
}

// ---------------------------------------------------------------- channels

export async function summarizeChannel(
  videos: readonly AiVideo[],
  provider: string,
  answerLanguage: string,
  options?: TaskOptions,
) {
  const { refs, data, coverage } = videoData(videos, provider)
  const { answer } = await runTask(
    {
      name: 'channel_summary',
      prompt: channelSummaryPrompt,
      answer: z.object({
        summary: text,
        themes: z.array(z.object({ name: text, evidence: list })),
        formats: list,
      }),
      input: {},
      data,
      answerLanguage,
    },
    options,
  )
  return {
    summary: removeClaims(answer.summary),
    themes: answer.themes
      .map(({ name, evidence }) => ({
        name,
        evidence: resolveRefs(evidence, refs).map((video) => video.id),
      }))
      .filter(({ evidence }) => evidence.length > 0)
      .slice(0, 6),
    formats: cleanList(answer.formats, 6),
    coverage,
  }
}
