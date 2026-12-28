import { describe, expect, it } from 'vitest'
import { channels, videos } from '../../tests/sampleData'
import {
  channelReport,
  equalWeights,
  expectedShare,
  median,
  money,
  nicheReport,
  nicheScore,
  outlier,
  risingPhrases,
  viewsPerDay,
  warnings,
} from './analytics'
import type { Video } from './backend'
import {
  draftsToCalendar,
  nicheToMarkdown,
  projectToFile,
  readProjectFile,
  toCsv,
  videosToCsv,
} from './export'
import { applyFilters, noFilters, toRows } from './filters'
import {
  addMonths,
  checkDraft,
  cleanTranscript,
  monthDays,
  sponsorMentions,
  weekDays,
} from './planner'
import { records, type Draft, type Niche, type Project } from './records'
import { similarity, videoId } from './text'

const now = new Date('2026-12-28T12:00:00Z')
const base = videos[1] as Video
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
const make = (
  id: string,
  views: number | null,
  age: number,
  seconds: number | null = 600,
): Video => ({
  ...base,
  id,
  views,
  publishedAt: daysAgo(age),
  durationSeconds: seconds,
})

describe('filters', () => {
  const rows = toRows(videos, channels)

  it('show which filter removed how many', () => {
    const { rows: left, steps } = applyFilters(rows, {
      ...noFilters,
      minViews: 5_000,
      maxSubscribers: 100_000,
      words: ['ROMAN'],
      noLive: true,
    })
    expect(steps.map((step) => step.step)).toEqual(['views', 'subscribers', 'words', 'live'])
    expect(steps.at(-1)?.left).toBe(left.length)
    expect(left.every(({ video }) => !/roman/i.test(video.title))).toBe(true)
  })

  it('treat unknown numbers honestly', () => {
    const unknown = videos[4]?.id
    const has = (part: Partial<typeof noFilters>) =>
      applyFilters(rows, { ...noFilters, ...part }).rows.some(({ video }) => video.id === unknown)
    expect(has({})).toBe(true)
    expect(has({ minViews: 0 })).toBe(false)

    const hidden = channels[3]?.id
    const keeps = (hiddenSubscribers: boolean) =>
      applyFilters(rows, { ...noFilters, minSubscribers: 1, hiddenSubscribers }).rows.some(
        ({ video }) => video.channelId === hidden,
      )
    expect([keeps(true), keeps(false)]).toEqual([true, false])
  })
})

describe('outliers', () => {
  const uploads = [
    make('a', 100, 40),
    make('b', 200, 50),
    make('c', 300, 60),
    make('d', 400, 70),
    make('viral', 1_000_000, 80),
    make('fresh', 5, 1),
    make('short', 9_999, 40, 30),
    make('hidden', null, 40),
  ]

  it('compare with the median of similar uploads', () => {
    const result = outlier(make('x', 900, 35), uploads, now)
    // 100, 200, 300, 400 and 1,000,000: one viral video does not move the median.
    expect(result).toEqual({ multiplier: 3, usualViews: 300, sample: 5 })
  })

  it('leave the video itself out and need five others', () => {
    expect(outlier(uploads[0] as Video, uploads, now)).toBeNull()
    expect(outlier(make('x', 900, 35, 30), uploads, now)).toBeNull()
    expect(outlier(make('x', null, 35), uploads, now)).toBeNull()
    expect(outlier(make('x', 900, 35, null), uploads, now)).toBeNull()
  })

  it('are fair to young videos', () => {
    expect(outlier(make('x', 156, 3), uploads, now)?.multiplier).toBeCloseTo(1)
    expect([expectedShare(0), expectedShare(4), expectedShare(90)]).toEqual([0.2, 0.565, 1])
  })

  it('count views per day from the first day', () => {
    expect(viewsPerDay(make('x', 100, 10), now)).toBeCloseTo(10)
    expect(viewsPerDay(make('x', 100, 0.1), now)).toBe(100)
    expect(viewsPerDay(make('x', null, 10), now)).toBeNull()
    expect([median([]), median([3, 1, 2]), median([1, 2, 3, 4])]).toEqual([null, 2, 2.5])
  })
})

describe('reports', () => {
  it('describe a channel only with enough data', () => {
    expect(channelReport([make('a', 1, 10)], now)).toMatchObject({
      usualViews: null,
      uploadsPerWeek: null,
      trend: null,
      bestDays: [],
      breakouts: [],
    })
    const weekly = Array.from({ length: 28 }, (_, i) =>
      make(`v${i}`, i === 3 ? 90_000 : 1_000, 5 + i * 3.5),
    )
    const report = channelReport(weekly, now)
    expect(report.usualViews).toBe(1_000)
    expect(report.uploadsPerWeek).toBeCloseTo(2)
    expect(report.breakouts.map(({ video }) => video.id)).toEqual(['v3'])
  })

  it('compare niches with weights, and say when data is missing', () => {
    const rows = toRows(videos, channels)
    expect(nicheReport(rows.slice(0, 10), now).points.demand).toBeNull()
    const report = nicheReport(rows, now)
    const score = nicheScore(report, equalWeights)
    expect(score).toBeGreaterThanOrEqual(0)
    expect(score).toBeLessThanOrEqual(100)
    const onlyDemand = { demand: 50, space: 0, newcomers: 0, small: 0 }
    expect(nicheScore(report, onlyDemand)).toBe(report.points.demand)
    const partial = { ...report, points: { ...report.points, small: null } }
    expect(nicheScore(partial, equalWeights)).toBeNull()
    expect(nicheScore(partial, onlyDemand)).toBe(report.points.demand)
    expect(nicheScore(report, { demand: 0, space: 0, newcomers: 0, small: 0 })).toBeNull()
  })

  it('find phrases that several channels share', () => {
    const rows = ['a', 'b', 'c'].map((id) => ({
      video: { ...make(id, 1_000, 10), channelId: id, title: `Roman Bread ${id}` },
    }))
    expect(risingPhrases(rows, now)[0]).toMatchObject({ phrase: 'roman bread', channels: 3 })
    expect(risingPhrases(rows.slice(0, 2), now)).toEqual([])
  })

  it('calculate money and break-even', () => {
    const [careful, , hopeful] = money({
      viewsPerVideo: 10_000,
      videosPerMonth: 4,
      rpm: [0, 2, 5],
      costPerVideo: 20,
      costPerMonth: 20,
    })
    expect(careful).toEqual({ income: 0, profit: -100, breakEven: null })
    expect(hopeful).toEqual({ income: 200, profit: 100, breakEven: 5_000 })
  })

  it('warn about patterns without accusing small samples', () => {
    const same = Array.from({ length: 12 }, (_, i) => ({
      ...make(`v${i}`, 1, i * 0.1),
      title: `Top facts about animals ${i}`,
    }))
    expect(warnings(same)).toEqual(['sameTitles', 'sameLength', 'manyUploads'])
    expect(warnings(same.slice(0, 5))).toEqual([])
    expect(warnings(videos.map((v, i) => ({ ...v, title: `${i} ${v.title}` })))).toEqual([])
  })
})

describe('exports', () => {
  it('are safe for spreadsheets', () => {
    const csv = toCsv([['=HYPERLINK("x")', '+1', '-2', '@a', 'plain, "quoted"', -5, null, '\tx']])
    expect(csv).toBe(`\uFEFF"'=HYPERLINK(""x"")",'+1,'-2,'@a,"plain, ""quoted""",-5,,'\tx\r\n`)
    const file = videosToCsv(toRows(videos, channels))
    expect(file.split('\r\n')).toHaveLength(videos.length + 2)
    expect(file).toContain('YouTube')
  })

  const niche = {
    id: 1,
    project_id: 1,
    name: 'Food\n# Injected',
    description: '[link](javascript:x)',
    audience: '',
    reason: '',
    details: { formats: [], risks: [], searches: [], unsure: '', checks: [] },
    source: 'ai',
    status: 'new',
    notes: 'mine',
    evidence: ['abcdefghijk'],
    labels: [],
    created_at: '',
  } satisfies Niche
  const project = {
    id: 1,
    name: 'P',
    goal: 'g',
    language: 'en',
    region: null,
    created_at: '',
    details: {
      audience: '',
      style: 'either',
      budget: '',
      skills: '',
      timePerWeek: '',
      avoid: '',
      depth: 'quick',
      searches: [],
      runs: [],
    },
  } satisfies Project

  it('keep foreign text on its line in Markdown', () => {
    const text = nicheToMarkdown(niche, [], now)
    expect(text).toMatch(/^# Food \\# Injected \(AI\)\n/)
    expect(text).toContain('\\[link\\]')
    expect(text).toContain('watch?v=abcdefghijk')
  })

  it('share a project without IDs from this computer, and check what comes in', () => {
    const file = projectToFile(project, [niche], [])
    const read = readProjectFile(file)
    expect(read?.project.fields).toMatchObject({ name: 'P' })
    expect(read?.niches[0]?.niche).toMatchObject({ evidence: ['abcdefghijk'] })
    expect(JSON.stringify(read)).not.toContain('project_id')

    const changed = JSON.parse(file) as Record<string, unknown>
    for (const bad of [
      'not json',
      '{}',
      JSON.stringify({ ...changed, version: 2 }),
      JSON.stringify({ ...changed, extra: 1 }),
      file.replace('abcdefghijk', '../../etc'),
    ]) {
      expect(readProjectFile(bad)).toBeNull()
    }
  })

  it('write calendar days that no time zone can move', () => {
    const draft = { id: 3, title: 'Bread; oven, and\nmore'.repeat(5), planned_at: '2026-03-01' }
    const calendar = draftsToCalendar(
      [draft as Draft, { ...draft, planned_at: null } as Draft],
      now,
    )
    expect(calendar).toContain('DTSTART;VALUE=DATE:20260301')
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(calendar).toContain('Bread\\; oven\\, and\\nmore')
    for (const line of calendar.split('\r\n')) expect(line.length).toBeLessThanOrEqual(75)
  })
})

describe('planner', () => {
  it('builds weeks and months', () => {
    expect(weekDays('2026-12-28')).toHaveLength(7)
    expect(weekDays('2026-12-30')[0]).toBe('2026-12-28')
    const february = monthDays('2027-02-10')
    expect([february[0], february.length, february.at(-1)]).toEqual([
      '2027-02-01',
      28,
      '2027-02-28',
    ])
    expect(monthDays('2026-08-15')).toHaveLength(42)
    expect(addMonths('2026-12-31', 2)).toBe('2027-02-01')
  })

  it('checks a draft with simple rules', () => {
    const result = (draft: Partial<Parameters<typeof checkDraft>[0]>) =>
      checkDraft({ title: '', description: '', tags: [], script: '', ...draft })
        .filter((check) => !check.good)
        .map((check) => check.name)
    expect(result({})).toEqual(['titleSet', 'descriptionSet', 'openingSet'])
    expect(
      result({
        title: 'Why Castle Stairs Turn Right',
        description: 'Castle stairs explained.',
        script: 'These castle stairs saved lives.',
      }),
    ).toEqual([])
    expect(
      result({
        title: 'WHY CASTLE STAIRS TURN',
        description: 'Welcome to my channel',
        script: 'Hey guys, welcome',
      }),
    ).toEqual(['titleCaps', 'descriptionStart', 'openingGreeting', 'openingTopic'])
  })

  it('cleans pasted subtitles', () => {
    const subtitles =
      'WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\n<c>Hello there</c>\n\n2\n00:00:03,000 --> 00:00:05,000\nHello there\nIn 1200 people [Music]'
    expect(cleanTranscript(subtitles)).toBe('Hello there\nIn 1200 people')
    expect(cleanTranscript('0:05 First\n[1:02:03] Second')).toBe('First\nSecond')
  })

  it('finds advertising lines', () => {
    expect(sponsorMentions('About bread.\nUse code BREAD for 10% off\nMy codebase')).toEqual([
      'Use code BREAD for 10% off',
    ])
  })
})

describe('text', () => {
  it('compares titles in any language', () => {
    expect(similarity('How Roman Roads Were Built', 'How were roman roads built?')).toBe(1)
    expect(similarity('روٹی کیسے بنتی ہے', 'روٹی کیسے بنتی ہے؟')).toBe(1)
    expect(similarity('Cats', 'Dogs')).toBe(0)
  })

  it('finds video IDs in links', () => {
    for (const text of [
      'dQw4w9WgXcQ',
      'https://www.youtube.com/watch?list=x&v=dQw4w9WgXcQ&t=1',
      'https://youtu.be/dQw4w9WgXcQ?si=a',
      'https://youtube.com/shorts/dQw4w9WgXcQ',
    ]) {
      expect(videoId(text)).toBe('dQw4w9WgXcQ')
    }
    expect(videoId('https://example.com/')).toBeUndefined()
  })
})

it('records survive broken JSON from an old version', async () => {
  const { startFakeBackend, stopFakeBackend } = await import('../../tests/fakeBackend')
  const fake = startFakeBackend()
  fake.tables.projects = [
    { id: 1, name: 'A', goal: '', language: null, region: null, details: '{bad', created_at: '' },
  ]
  expect((await records.list('projects'))[0]?.details.depth).toBe('normal')
  stopFakeBackend()
})
