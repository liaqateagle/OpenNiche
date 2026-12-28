const digit = '[\\d٠-٩۰-۹]'
const measured =
  'views?|subscribers?|subs|likes|watch hours|rpm|cpm|usd|dollars?|euros?|rupees?|searches|percent'
const claims = new RegExp(
  [
    `[$€£₹]\\s?${digit}`,
    `${digit}\\s?[%٪]`,
    `${digit}\\s?(?:/|out of)\\s?10\\b`,
    // "about 2.5 million monthly views"
    `${digit}[\\d.,]*\\s?(?:k|m|b|thousand|million|billion|lakh|crore)?\\+?\\s(?:\\w+\\s)?(?:${measured})\\b`,
    // "an RPM of around 8", "score: 7"
    `\\b(?:rpm|cpm|score|rating|revenue|earns?|earnings|income)\\b\\D{0,20}${digit}`,
  ].join('|'),
  'i',
)

/**
 * Removes sentences with numbers that the AI cannot know, such as views,
 * income and scores. It never gets these numbers, so they are invented.
 */
export function removeClaims(text: string) {
  return text
    .split(/(?<=[.!?؟۔])\s+/)
    .filter((sentence) => !claims.test(sentence))
    .join(' ')
    .trim()
}

/** Cleans a list and removes what became empty or appears twice. */
export function cleanList(items: readonly string[], max: number) {
  return uniqueList(
    items.map((item) => removeClaims(item)),
    max,
  )
}

/** For searches, where "how to earn $100" is a fair text and not a claim. */
export function uniqueList(items: readonly string[], max: number) {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))].slice(0, max)
}

/** Turns refs such as `v3` back into the items. Unknown refs are dropped. */
export function resolveRefs<T>(refs: readonly string[], items: ReadonlyMap<string, T>) {
  const found = refs.map((ref) => items.get(ref.trim())).filter((item) => item !== undefined)
  return [...new Set(found)]
}
