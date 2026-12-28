import { useQuery } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Languages } from '../core/ai/tasks'
import { backend, modelOf, type JobOptions, type Progress } from '../core/backend'
import { toRows } from '../core/filters'
import { records, type TableName } from '../core/records'
import { useAction, useSettings } from './queries'

export const useRecords = <T extends TableName>(
  table: T,
  filter?: { column: string; value: string | number },
) => useQuery({ queryKey: ['records', table, filter], queryFn: () => records.list(table, filter) })

/**
 * One item by its number. `missing` is true only after a fresh look: right after
 * an item is created, the list in memory does not have it yet.
 */
export function useRecord<T extends TableName>(table: T, id: number) {
  const query = useRecords(table)
  const item = query.data?.find((row) => row.id === id)
  return { ...query, item, missing: !item && query.isSuccess && !query.isFetching }
}

/** Details that are already loaded. IDs without details are missing from the result. */
export function useKnown(videos: string[], channels: string[] = []) {
  return useQuery({
    queryKey: ['known', videos, channels],
    queryFn: () => backend.knownDetails(videos, channels),
    placeholderData: (previous) => previous,
  })
}

export function useKnownRows(ids: string[]) {
  const known = useKnown(ids)
  const rows = useMemo(
    () => (known.data ? toRows(known.data.videos, known.data.channels) : []),
    [known.data],
  )
  return { ...known, rows }
}

/** A long action with progress and a stop button. */
export function useJob<Input = void, Output = unknown>(
  work: (input: Input, options: Required<JobOptions>) => Promise<Output>,
) {
  const controller = useRef<AbortController>(null)
  const [progress, setProgress] = useState<Progress | null>(null)
  const action = useAction((input: Input) => {
    controller.current = new AbortController()
    setProgress(null)
    return work(input, { signal: controller.current.signal, onProgress: setProgress })
  })
  return { ...action, progress, stop: () => controller.current?.abort() }
}
export type Job = Pick<
  ReturnType<typeof useJob<never>>,
  'isPending' | 'isError' | 'error' | 'progress' | 'stop'
>

export function useFormat() {
  const { t, i18n } = useTranslation()
  return useMemo(() => {
    const { language } = i18n
    const whole = new Intl.NumberFormat(language)
    const short = new Intl.NumberFormat(language, {
      notation: 'compact',
      maximumFractionDigits: 1,
    })
    const one = new Intl.NumberFormat(language, { maximumFractionDigits: 1 })
    const day = new Intl.DateTimeFormat(language, { dateStyle: 'medium' })
    const unknown = t('state.unknown')
    return {
      number: (value: number | null | undefined) => (value == null ? unknown : whole.format(value)),
      compact: (value: number | null | undefined) =>
        value == null ? unknown : short.format(value),
      decimal: (value: number | null | undefined) => (value == null ? unknown : one.format(value)),
      date: (value: string | null | undefined) =>
        value ? day.format(new Date(value.length === 10 ? `${value}T00:00:00` : value)) : unknown,
      duration: (seconds: number | null) => {
        if (seconds === null) return unknown
        const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        const shown = parts[0] ? parts : parts.slice(1)
        return shown
          .map((part, index) => (index ? String(part).padStart(2, '0') : String(part)))
          .join(':')
      },
    }
  }, [t, i18n])
}

/** The chosen AI. `ready` is false until a provider and a model are set. */
export function useAi(contentLanguage?: string | null) {
  const { i18n } = useTranslation()
  const settings = useSettings().data
  const provider = settings?.ai_provider ?? 'none'
  const languages: Languages = {
    content: contentLanguage || settings?.content_language || 'en',
    answer: i18n.language,
  }
  return {
    provider,
    languages,
    ready: !!settings && modelOf(settings, provider) !== '',
    noticeSeen: settings?.[`ai_notice.${provider}`] === 'seen',
  }
}

/** The niche that the creator chose for the channel, if it still exists. */
export function useMyNiche() {
  const settings = useSettings()
  const niches = useRecords('niches')
  const id = Number(settings.data?.my_niche ?? 0)
  return {
    niche: niches.data?.find((niche) => niche.id === id),
    isPending: settings.isPending || niches.isPending,
  }
}

export const useAnalyticsOn = () => useSettings().data?.analytics === 'on'
