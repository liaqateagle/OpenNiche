/** Reads a prompt file: a version at the top, then the text. */
export function readPrompt(file: string) {
  const match = /^---\s*\nversion:\s*(\d+)\s*\n---\s*\n([\s\S]+)$/.exec(file.replace(/\r\n/g, '\n'))
  if (!match?.[1] || !match[2]) throw new Error('A prompt file needs a version and a text')
  return { version: match[1], text: match[2].trim() }
}

/**
 * Puts text from YouTube in a marked block, one item per line. `<` is written
 * as an escape, so that a title cannot close the block and pose as a prompt.
 */
export function dataBlock(items: readonly unknown[]) {
  const lines = items.map((item) => JSON.stringify(item).replaceAll('<', '\\u003c'))
  return `<youtube_data>\n${lines.join('\n')}\n</youtube_data>`
}

/** How many characters of data to send, so that small models can still read it. */
export function dataBudget(provider: string) {
  switch (provider) {
    // The free plan allows only a few thousand tokens a minute.
    case 'groq':
      return 12_000
    // Many local setups read about 4,000 tokens and silently skip the rest.
    case 'ollama':
      return 8_000
    case 'custom':
      return 20_000
    default:
      return 100_000
  }
}

/** The first items that fit. The caller tells the user when some were left out. */
export function fit<T>(items: readonly T[], budget: number, toSend: (item: T) => unknown): T[] {
  let size = 0
  const end = items.findIndex((item) => {
    size += JSON.stringify(toSend(item)).length + 1
    return size > budget
  })
  return end === -1 ? [...items] : items.slice(0, end)
}

export const shorten = (text: string, length: number) => {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > length ? `${clean.slice(0, length).trimEnd()}…` : clean
}

/** Such as "Urdu" for `ur`. */
export const languageName = (code: string) =>
  new Intl.DisplayNames(['en'], { type: 'language' }).of(code) ?? code
