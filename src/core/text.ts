/** The words of a title, without punctuation and short filler. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((word) => word.length > 2)
}

/** From 0 (nothing in common) to 1 (the same words). */
export function similarity(a: string, b: string) {
  const first = new Set(words(a))
  const second = new Set(words(b))
  if (first.size === 0 || second.size === 0) return 0
  const shared = [...first].filter((word) => second.has(word)).length
  return shared / (first.size + second.size - shared)
}

/** Titles from this value on are shown as "almost the same". */
export const NEARLY_SAME = 0.6

export const nearlySame = (title: string, others: readonly string[]) =>
  others.filter((other) => similarity(title, other) >= NEARLY_SAME)

/** Text fields with one item per line. */
export const toLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

/** Turns "a, b" or lines into a list without repeats. */
export const toList = (text: string) => [
  ...new Set(
    text
      .split(/[,\n،]/)
      .map((item) => item.trim())
      .filter(Boolean),
  ),
]

/** Finds the 11 letters of a video in a link, or takes them directly. */
export function videoId(input: string) {
  const text = input.trim()
  if (/^[\w-]{11}$/.test(text)) return text
  return /(?:[?&]v=|youtu\.be\/|\/(?:shorts|embed|live)\/)([\w-]{11})(?![\w-])/.exec(text)?.[1]
}
