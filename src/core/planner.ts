import { toLines, words } from './text'

// ------------------------------------------------------------------- dates

const pad = (value: number) => String(value).padStart(2, '0')

/** The local day, such as 2026-01-31. Never use `toISOString` for this. */
export const dayOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export function addDays(day: string, amount: number) {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return dayOf(new Date(year, month - 1, date + amount))
}

const toDate = (day: string) => {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  return new Date(year, month - 1, date)
}

/** The days of the week around `day`. `firstDay` is 0 for Sunday, 1 for Monday. */
export function weekDays(day: string, firstDay = 1) {
  const back = (toDate(day).getDay() - firstDay + 7) % 7
  return Array.from({ length: 7 }, (_, index) => addDays(day, index - back))
}

/** Full weeks that cover the month of `day`. */
export function monthDays(day: string, firstDay = 1) {
  const start = weekDays(`${day.slice(0, 7)}-01`, firstDay)
  const days = [...start]
  while (addDays(days.at(-1) ?? day, 1).slice(0, 7) === day.slice(0, 7)) {
    days.push(...weekDays(addDays(days.at(-1) ?? day, 1), firstDay))
  }
  return days
}

export function addMonths(day: string, amount: number) {
  const date = toDate(day)
  return dayOf(new Date(date.getFullYear(), date.getMonth() + amount, 1))
}

// --------------------------------------------------------- draft checklist

export type CheckName =
  | 'titleSet'
  | 'titleLength'
  | 'titleCaps'
  | 'descriptionSet'
  | 'descriptionStart'
  | 'tagsLength'
  | 'openingSet'
  | 'openingGreeting'
  | 'openingTopic'

export interface Check {
  name: CheckName
  good: boolean
}

/** The part of a script that is spoken in about 30 seconds. */
export const opening = (script: string) =>
  script.replace(/\s+/g, ' ').trim().split(' ').slice(0, 75).join(' ')

/** Simple rules. The result is "good" or "consider", never a score. */
export function checkDraft(draft: {
  title: string
  description: string
  tags: readonly string[]
  script: string
}): Check[] {
  const title = draft.title.trim()
  const start = opening(draft.script)
  const titleWords = words(title)
  const mentions = (text: string) => {
    const found = new Set(words(text))
    return titleWords.some((word) => found.has(word))
  }
  const letters = title.replace(/[^\p{Lu}\p{Ll}]/gu, '')
  const capitals = letters.replace(/[^\p{Lu}]/gu, '')

  const checks: [CheckName, boolean, boolean][] = [
    // name, does it apply, is it good
    ['titleSet', true, title !== ''],
    // Phones cut off longer titles. YouTube allows 100.
    ['titleLength', title !== '', [...title].length <= 60],
    ['titleCaps', letters.length > 10, capitals.length / letters.length < 0.6],
    ['descriptionSet', true, draft.description.trim() !== ''],
    // Only the first lines are visible before "more".
    [
      'descriptionStart',
      title !== '' && draft.description.trim() !== '',
      mentions(draft.description.slice(0, 150)),
    ],
    ['tagsLength', draft.tags.length > 0, draft.tags.join(',').length <= 500],
    ['openingSet', true, start !== ''],
    [
      'openingGreeting',
      start !== '',
      !/^(?:hi|hey|hello|welcome|what'?s up|assalam|salam|السلام)/i.test(start),
    ],
    ['openingTopic', title !== '' && start !== '', mentions(start)],
  ]
  return checks.filter(([, applies]) => applies).map(([name, , good]) => ({ name, good }))
}

// ------------------------------------------------------------- transcripts

const time = String.raw`(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?`

/** Removes times, numbers and repeated lines from pasted transcripts and subtitles. */
export function cleanTranscript(text: string) {
  const lines = toLines(text.replace(/\r/g, ''))
    .filter((line) => line !== 'WEBVTT' && !/^\d+$/.test(line))
    .filter((line) => !new RegExp(`^${time}\\s*-->`).test(line))
    .map((line) =>
      line
        .replace(new RegExp(`^[[(]?${time}[\\])]?\\s*[-–]?\\s*`), '')
        .replace(/<[^>]+>/g, '')
        .replace(/\[(?:music|applause|laughter)\]/gi, '')
        .trim(),
    )
    .filter(Boolean)
  // Automatic subtitles repeat lines while they scroll.
  return lines.filter((line, index) => line !== lines[index - 1]).join('\n')
}

// ---------------------------------------------------------------- sponsors

/** Sentences that sound like advertising. A hint, not proof. */
export function sponsorMentions(description: string) {
  const signs =
    /\b(?:sponsor(?:ed|s|ing)?|paid (?:promotion|partnership)|partnered with|promo code|discount code|coupon|use code|use my (?:link|code)|\d+% off|affiliate)\b/i
  return toLines(description)
    .filter((line) => signs.test(line))
    .map((line) => (line.length > 200 ? `${line.slice(0, 200)}…` : line))
}
