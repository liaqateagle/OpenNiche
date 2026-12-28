import { z } from 'zod'
import type { VideoRow } from './filters'
import {
  nicheDetailsSchema,
  projectDetailsSchema,
  topicDetailsSchema,
  topicStatuses,
  type Draft,
  type Niche,
  type Project,
  type Topic,
} from './records'
import { toLines } from './text'

/**
 * Makes a cell safe for spreadsheets. Text from YouTube that starts with `=`,
 * `+`, `-` or `@` would otherwise run as a formula.
 */
function cell(value: string | number | null | undefined) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return String(value)
  const safe = /^[\s]*[=+\-@]/.test(value) || /^[\t\r]/.test(value) ? `'${value}` : value
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function toCsv(rows: readonly (readonly (string | number | null | undefined)[])[]) {
  // The mark at the start tells Excel that the file is UTF-8.
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

export const videoLink = (id: string) => `https://www.youtube.com/watch?v=${id}`

/** Numbers that YouTube does not show stay empty. */
export function videosToCsv(rows: readonly VideoRow[]) {
  return toCsv([
    [
      'Title',
      'Channel',
      'Published',
      'Seconds',
      'Views',
      'Likes',
      'Comments',
      'Subscribers',
      'Link',
      'Loaded',
      'Source',
    ],
    ...rows.map(({ video, channel }) => [
      video.title,
      channel?.title,
      video.publishedAt?.slice(0, 10),
      video.durationSeconds,
      video.views,
      video.likes,
      video.comments,
      channel?.subscribers,
      videoLink(video.id),
      video.fetchedAt.slice(0, 10),
      'YouTube',
    ]),
  ])
}

export function topicsToCsv(topics: readonly Topic[], niches: readonly Niche[]) {
  const names = new Map(niches.map((niche) => [niche.id, niche.name]))
  return toCsv([
    ['Title', 'Status', 'Niche', 'Angle', 'Question', 'Hook', 'Outline', 'Effort', 'Notes'],
    ...topics.map((topic) => [
      topic.title,
      topic.status,
      topic.niche_id === null ? '' : names.get(topic.niche_id),
      topic.angle,
      topic.details.question,
      topic.hook,
      topic.outline,
      topic.details.effort,
      topic.notes,
    ]),
  ])
}

/** One line of Markdown, so that text from others cannot add headings or links. */
const inline = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*_[\]<>#|]/g, '\\$&')

const list = (items: readonly string[]) => items.map((item) => `- ${inline(item)}`).join('\n')

function sections(parts: readonly (readonly [string, string])[]) {
  return (
    parts
      // A single space keeps a heading that has no text of its own.
      .filter(([, content]) => content !== '' && content !== '\n')
      .map(([title, content]) => `${title}\n\n${content.trim()}`.trim())
      .join('\n\n')
  )
}

const evidence = (ids: readonly string[]) => ids.map((id) => `- ${videoLink(id)}`).join('\n')

const footer = (now: Date) =>
  `\n\n---\n\nMade with OpenNiche on ${now.toISOString().slice(0, 10)}. Videos: YouTube. Texts marked "AI" were written by an AI and can be wrong.\n`

export function topicToMarkdown(topic: Topic, level = '##') {
  return sections([
    [
      `${level} ${inline(topic.title)}${topic.source === 'ai' ? ' (AI)' : ''}`,
      inline(topic.angle) || ' ',
    ],
    ['**Question**', inline(topic.details.question)],
    ['**Hook**', inline(topic.hook)],
    ['**Outline**', list(toLines(topic.outline))],
    ['**Keywords**', inline(topic.details.keywords.join(', '))],
    ['**Different because**', inline(topic.details.difference)],
    ['**Notes**', topic.notes],
    ['**Evidence**', evidence(topic.evidence)],
  ])
}

export const topicsToMarkdown = (topics: readonly Topic[], now: Date) =>
  `# Video topics\n\n${topics.map((topic) => topicToMarkdown(topic)).join('\n\n')}${footer(now)}`

export function nicheToMarkdown(niche: Niche, topics: readonly Topic[], now: Date) {
  const body = sections([
    [
      `# ${inline(niche.name)}${niche.source === 'ai' ? ' (AI)' : ''}`,
      inline(niche.description) || ' ',
    ],
    ['## Audience', inline(niche.audience)],
    ['## Why it may fit', inline(niche.reason)],
    ['## Formats', list(niche.details.formats)],
    ['## Risks', list(niche.details.risks)],
    ['## Unsure', inline(niche.details.unsure)],
    ['## Next searches', list(niche.details.searches)],
    ['## Notes', niche.notes],
    ['## Evidence', evidence(niche.evidence)],
    ['## Topics', topics.map((topic) => topicToMarkdown(topic, '###')).join('\n\n')],
  ])
  return body + footer(now)
}

export function draftToMarkdown(draft: Draft, now: Date) {
  const { brief } = draft.details
  const body = sections([
    [
      `# ${inline(draft.title) || 'Video'}`,
      draft.planned_at ? `Planned: ${draft.planned_at}` : ' ',
    ],
    ['## Goal', inline(brief.goal)],
    ['## Viewer', inline(brief.viewer)],
    ['## Promise', inline(brief.promise)],
    ['## Hook', inline(brief.hook)],
    ['## Outline', list(toLines(brief.outline))],
    ['## Visuals', list(toLines(brief.visuals))],
    ['## Facts to check', list(toLines(brief.facts))],
    ['## Script', draft.script],
    ['## Description', draft.description],
    ['## Tags', inline(draft.tags.join(', '))],
    ['## Notes', draft.notes],
    ['## References', evidence(draft.details.references)],
  ])
  return body + footer(now)
}

/** All-day events, which stay on the same day in every time zone. */
export function draftsToCalendar(drafts: readonly Draft[], now: Date) {
  const escape = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')
  // Lines may have at most 75 bytes; longer ones continue after a space.
  const fold = (line: string) => {
    const parts: string[] = []
    let part = ''
    for (const letter of line) {
      if (new TextEncoder().encode(part + letter).length > 73) {
        parts.push(part)
        part = ''
      }
      part += letter
    }
    return [...parts, part].join('\r\n ')
  }
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, '')
  const events = drafts.flatMap((draft) =>
    draft.planned_at
      ? [
          'BEGIN:VEVENT',
          `UID:draft-${draft.id}@openniche`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${draft.planned_at.slice(0, 10).replaceAll('-', '')}`,
          `SUMMARY:${escape(draft.title || 'Video')}`,
          'END:VEVENT',
        ]
      : [],
  )
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OpenNiche//EN',
    ...events,
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

// ---------------------------------------------------------- shared projects

const short = z.string().max(500)
const long = z.string().max(50_000)
const ids = z.array(z.string().regex(/^[\w-]{1,64}$/)).max(200)

const fileSchema = z.strictObject({
  app: z.literal('OpenNiche'),
  version: z.literal(1),
  project: z.strictObject({
    name: short.min(1),
    goal: long,
    language: short.nullable(),
    region: short.nullable(),
    details: projectDetailsSchema,
  }),
  niches: z
    .array(
      z.strictObject({
        name: short.min(1),
        description: long,
        audience: long,
        reason: long,
        details: nicheDetailsSchema,
        source: z.enum(['user', 'ai']),
        status: z.enum(['new', 'shortlisted', 'rejected']),
        notes: long,
        evidence: ids,
        topics: z
          .array(
            z.strictObject({
              title: short.min(1),
              angle: long,
              hook: long,
              outline: long,
              details: topicDetailsSchema,
              source: z.enum(['user', 'ai']),
              status: z.enum(topicStatuses),
              notes: long,
              evidence: ids,
            }),
          )
          .max(500),
      }),
    )
    .max(200),
})

/** IDs, notes and ideas, but no YouTube data: the receiver loads that with their own key. */
export function projectToFile(
  project: Project,
  niches: readonly Niche[],
  topics: readonly Topic[],
) {
  const file: z.input<typeof fileSchema> = {
    app: 'OpenNiche',
    version: 1,
    project: {
      name: project.name,
      goal: project.goal,
      language: project.language,
      region: project.region,
      details: project.details,
    },
    niches: niches.map((niche) => ({
      name: niche.name,
      description: niche.description,
      audience: niche.audience,
      reason: niche.reason,
      details: niche.details,
      source: niche.source,
      status: niche.status,
      notes: niche.notes,
      evidence: niche.evidence,
      topics: topics
        .filter((topic) => topic.niche_id === niche.id)
        .map((topic) => ({
          title: topic.title,
          angle: topic.angle,
          hook: topic.hook,
          outline: topic.outline,
          details: topic.details,
          source: topic.source,
          status: topic.status,
          notes: topic.notes,
          evidence: topic.evidence,
        })),
    })),
  }
  return JSON.stringify(file, null, 2)
}

/** Checks a file from someone else and prepares it for saving. `null` when it is not ours. */
export function readProjectFile(content: string) {
  let value: unknown
  try {
    value = JSON.parse(content)
  } catch {
    return null
  }
  const parsed = fileSchema.safeParse(value)
  if (!parsed.success) return null
  const row = ({ evidence, details, ...fields }: { evidence?: string[]; details: unknown }) => ({
    fields: { ...fields, details: JSON.stringify(details) },
    ...(evidence && { evidence }),
  })
  return {
    project: row(parsed.data.project),
    niches: parsed.data.niches.map(({ topics, ...niche }) => ({
      niche: row(niche),
      topics: topics.map(row),
    })),
  }
}
