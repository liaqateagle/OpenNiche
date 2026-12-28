import { z } from 'zod'
import rulesFile from '../../../prompts/rules.md?raw'
import { backend, BackendError, type AiMessage, type JobOptions } from '../backend'
import { dataBlock, languageName, readPrompt } from './prompt'

const rules = readPrompt(rulesFile)

export interface Task<T> {
  name: string
  /** The contents of a file in `prompts/`. */
  prompt: string
  answer: z.ZodType<T>
  /** What the user chose. */
  input: Record<string, unknown>
  /** Text from YouTube, already with refs. */
  data?: readonly unknown[]
  /** A code such as `en`. */
  answerLanguage: string
}

export interface TaskResult<T> {
  answer: T
  provider: string
  model: string
  promptVersion: string
  /** Both attempts together. `null` when the provider does not say. */
  tokens: number | null
  seconds: number
}

export type TaskOptions = Pick<JobOptions, 'signal'>

/** Asks the AI, checks the answer, and lets it repair a wrong answer once. */
export async function runTask<T>(task: Task<T>, options?: TaskOptions): Promise<TaskResult<T>> {
  const prompt = readPrompt(task.prompt)
  const promptVersion = `${prompt.version}.${rules.version}`
  const schema = answerSchema(task.answer)
  const messages: AiMessage[] = [
    {
      role: 'user',
      content: [
        `The creator's choices:\n${JSON.stringify(task.input)}`,
        task.data && dataBlock(task.data),
        `Write in ${languageName(task.answerLanguage)}, except where the task asks for the content language.`,
        `Answer with JSON that matches this schema:\n${JSON.stringify(schema)}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    },
  ]

  const started = performance.now()
  let tokens: number | null = 0
  for (let attempt = 1; ; attempt++) {
    const reply = await backend.askAi(
      {
        name: task.name,
        promptVersion,
        system: `${rules.text}\n\n# Task\n\n${prompt.text}`,
        messages,
        schema,
      },
      options,
    )
    if (reply.inputTokens === null || reply.outputTokens === null) tokens = null
    else if (tokens !== null) tokens += reply.inputTokens + reply.outputTokens

    const checked = task.answer.safeParse(extractJson(reply.text))
    if (checked.success) {
      return {
        answer: checked.data,
        provider: reply.provider,
        model: reply.model,
        promptVersion,
        tokens,
        seconds: (performance.now() - started) / 1000,
      }
    }
    if (attempt === 2) {
      throw new BackendError('ai_bad_answer', 'The answer did not match the schema twice', true)
    }
    messages.push(
      { role: 'assistant', content: reply.text.slice(0, 20_000) },
      {
        role: 'user',
        content: `This answer does not match the schema:\n${z.prettifyError(checked.error).slice(0, 2_000)}\n\nSend the whole corrected JSON object and nothing else.`,
      },
    )
  }
}

/** Finds the JSON object, also after thinking aloud or inside a code block. */
export function extractJson(text: string): unknown {
  const answer = text.replace(/<think>[\s\S]*?<\/think>/g, '')
  const candidates = [answer, answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)]
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate)
    } catch {
      // Try the next one.
    }
  }
  return undefined
}

/** The schema with only the keywords that all providers accept. */
export function answerSchema(answer: z.ZodType) {
  return simplify(z.toJSONSchema(answer, { io: 'input' })) as Record<string, unknown>
}

function simplify(node: unknown): unknown {
  if (typeof node !== 'object' || node === null) return node
  const { type, properties, items, enum: values } = node as Record<string, unknown>
  if (type === 'object') {
    const entries = Object.entries(properties as Record<string, unknown>)
    return {
      type,
      properties: Object.fromEntries(entries.map(([name, value]) => [name, simplify(value)])),
      required: entries.map(([name]) => name),
      additionalProperties: false,
    }
  }
  if (type === 'array') return { type, items: simplify(items) }
  return values ? { type, enum: values } : { type }
}
