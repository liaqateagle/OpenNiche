/** Made-up answers of an AI, by task. Good enough to click through the whole app. */
const idea = (title: string, angle: string, evidence: string[]) => ({
  title,
  angle,
  question: 'What was it really like?',
  hook: 'You wake up at three, and the oven is already hot.',
  outline: ['Night work', 'The oven', 'Selling the bread'],
  keywords: ['roman bread', 'ancient jobs'],
  evidence,
  difference: 'It follows one person through one night.',
  effort: 'medium',
})
const niche = (name: string, description: string, evidence: string[]) => ({
  name,
  description,
  audience: 'Curious beginners who like short stories.',
  fit: 'Works without showing your face, with simple editing.',
  formats: ['Step by step', 'Story'],
  evidence,
  risks: ['Good sources take time to find.'],
  searches: ['roman food', 'medieval kitchen'],
  unsure: 'We saw few videos from new channels.',
})

export const aiAnswers: Record<string, unknown> = {
  channel_summary: {
    summary: 'Short films about daily life in the past.',
    themes: [{ name: 'Old food', evidence: ['v1', 'v2'] }],
    formats: ['Story'],
  },
  expand_searches: {
    searches: [
      { text: 'daily life in ancient rome', reason: 'Shows everyday subjects.' },
      { text: 'medieval cooking', reason: 'Shows food as a way into history.' },
      { text: 'how old buildings were made', reason: 'Shows people who like to know how.' },
    ],
  },
  find_niches: {
    niches: [
      niche('Old kitchens', 'Food of the past, cooked and explained.', ['v1', 'v2', 'v3', 'v99']),
      niche('How it was built', 'Old buildings and machines, step by step.', ['v6', 'v7', 'v8']),
      niche('Small mysteries', 'Short unsolved stories from archives.', ['v11', 'v12', 'v13']),
    ],
  },
  find_topics: {
    topics: [
      idea('One night with a Roman baker', 'Through one ordinary night of work.', ['v1', 'v2']),
      idea('What a castle cook did all day', 'The person behind the feast.', ['v3']),
      idea('Bread before ovens', 'Three ways that still work today.', ['v2']),
    ],
  },
  titles: {
    titles: [
      { text: 'One Night With a Roman Baker', style: 'story' },
      { text: 'Why Roman Bakers Worked at Night', style: 'question' },
    ],
  },
  brief: {
    goal: 'Show how bread was made in Rome.',
    viewer: 'Beginners who like stories.',
    promise: 'You will see an ordinary job in a new way.',
    hook: 'You wake up at three, and the oven is already hot.',
    outline: ['Waking up', 'The oven', 'Selling the bread'],
    visuals: ['A drawing of the bakery', 'Hands with dough'],
    facts: ['When bakers started work'],
  },
  script: {
    script: `You wake up at three, and the oven is already hot. ${'Then the work goes on, step by step. '.repeat(12)}Would you have done this job?`,
    description: 'A night in a Roman bakery, from the first fire to the first customer.',
    tags: ['roman bread', 'history'],
  },
  draft_review: {
    good: ['The title is clear.'],
    consider: [{ part: 'opening', advice: 'Start with the hot oven, not with a date.' }],
  },
  viewer_questions: { questions: [{ question: 'How long did it take?', evidence: ['c1'] }] },
  translate_search: { text: 'روم کی روٹی', note: 'Short, as people type it.' },
  transcript_summary: {
    summary: 'The video follows a baker.',
    hook: 'It starts in the dark.',
    structure: ['Night', 'Morning'],
  },
}
