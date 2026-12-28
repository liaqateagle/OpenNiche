import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { useFormat, useJob } from '../../app/hooks'
import { useKept } from '../../app/memory'
import { useAction, useQuota, useSettings } from '../../app/queries'
import { JobStatus } from '../../components/JobStatus'
import { EmptyState, ErrorText, SuccessText } from '../../components/states'
import { Button, Checkbox, Info, Select, TextField } from '../../components/ui'
import { VideoTable } from '../../components/VideoTable'
import {
  backend,
  type Search,
  type SearchFilters,
  type SearchResult,
  type Settings,
} from '../../core/backend'
import { applyFilters, noFilters, toRows, type LocalFilters } from '../../core/filters'
import { records } from '../../core/records'
import { toList } from '../../core/text'
import { ThumbnailBoard } from './ThumbnailBoard'
import { useOutliers } from './useOutliers'
import { VideoActions } from './VideoActions'

export interface SearchForm {
  query: string
  /** Days, empty for any time, or `custom`. */
  period: string
  after: string
  before: string
  order: NonNullable<SearchFilters['order']>
  length: NonNullable<SearchFilters['length']>
  region: string
  language: string
  pages: number
}

export const startForm = (settings: Settings): SearchForm => ({
  query: '',
  period: settings.search_days === '0' ? '' : settings.search_days,
  after: '',
  before: '',
  order: 'relevance',
  length: settings.search_length,
  region: settings.region,
  language: settings.content_language,
  pages: Number(settings.search_pages),
})

export const toFilters = (form: Omit<SearchForm, 'query'>): SearchFilters => ({
  order: form.order,
  length: form.length,
  pages: form.pages,
  ...(form.period === 'custom'
    ? { ...(form.after && { after: form.after }), ...(form.before && { before: form.before }) }
    : form.period && { withinDays: Number(form.period) }),
  ...(form.region && { region: form.region.trim().toUpperCase() }),
  ...(form.language && { language: form.language.trim() }),
})

export function SearchTab() {
  const settings = useSettings().data
  const location = useLocation()
  // A saved search opens this screen with its own values.
  const given = (location.state as { search?: Partial<SearchForm> } | null)?.search
  if (!settings) return null
  return (
    <SearchScreen key={location.key} start={{ ...startForm(settings), ...given }} given={!!given} />
  )
}

function SearchScreen({ start, given }: { start: SearchForm; given: boolean }) {
  const { t } = useTranslation()
  const format = useFormat()
  const [keptForm, setForm] = useKept('search-form', start)
  const [useGiven, setUseGiven] = useState(given)
  const form = useGiven ? start : keptForm
  const change = (part: Partial<SearchForm>) => {
    setUseGiven(false)
    setForm({ ...form, ...part })
  }
  const [result, setResult] = useKept<SearchResult | null>('search-result', null)
  const [local, setLocal] = useKept<LocalFilters>('search-filters', noFilters)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [board, setBoard] = useState(false)

  const query = form.query.trim()
  const search: Search = { query, filters: toFilters(form), refresh: false }
  const run = useJob(async (wanted: Search, options) => {
    const found = await backend.search(wanted, options)
    setSelected(new Set())
    setResult(found)
  })
  const keep = useAction((id: number) => records.save('searches', [{ id, fields: { saved: 1 } }]))

  const all = result ? toRows(result.videos, result.channels) : []
  const { rows, steps } = applyFilters(all, local)
  const outliers = useOutliers(rows, selected)

  if (board) {
    return (
      <ThumbnailBoard
        rows={all.filter(({ video }) => selected.has(video.id))}
        onClose={() => setBoard(false)}
      />
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <form
        className="border-line bg-surface flex flex-col gap-4 rounded-lg border p-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (query) run.mutate(search)
        }}
      >
        <TextField
          label={t('library.query')}
          value={form.query}
          maxLength={200}
          onChange={(event) => change({ query: event.target.value })}
        />
        <SearchOptions form={form} onChange={change} />
        <Cost search={search} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!query || run.isPending}>
            {t('library.run')}
          </Button>
          {result && !run.isPending && (
            <Button
              look="secondary"
              disabled={!query}
              onClick={() => run.mutate({ ...search, refresh: true })}
            >
              {t('library.refresh')}
            </Button>
          )}
        </div>
        <JobStatus job={run} />
      </form>

      {result && (
        <>
          <ResultFilters filters={local} onChange={setLocal} />
          <div aria-live="polite" className="flex flex-col gap-2">
            <p>
              {[
                t('library.found', { count: all.length }),
                ...steps.map(({ step, left }) => t(`library.steps.${step}`, { left })),
              ].join(' → ')}
            </p>
            {result.reused && (
              <p className="text-muted text-sm">
                {t('library.reused', { date: format.date(result.searchedAt) })}
              </p>
            )}
            {result.incomplete && (
              <div>
                <p className="font-medium">{t('library.incomplete')}</p>
                <ErrorText error={{ code: result.incomplete, message: '', retryable: false }} />
              </div>
            )}
          </div>
          {rows.length === 0 ? (
            all.length === 0 ? (
              <EmptyState title={t('library.noneTitle')} text={t('library.noneText')} />
            ) : (
              <EmptyState title={t('library.filteredTitle')} text={t('library.filteredText')} />
            )
          ) : (
            <>
              <VideoActions rows={rows} selected={selected} onBoard={() => setBoard(true)} />
              <div className="flex items-center gap-3">
                <Button
                  look="secondary"
                  disabled={keep.isPending}
                  onClick={() => keep.mutate(result.searchId)}
                >
                  {t('library.saveSearch')}
                </Button>
                {keep.isSuccess && <SuccessText>{t('library.savedDone')}</SuccessText>}
                {keep.isError && <ErrorText error={keep.error} />}
              </div>
              {outliers.panel}
              <VideoTable
                rows={rows}
                selected={selected}
                onSelect={setSelected}
                extra={outliers.columns}
              />
              <Info label={t('library.infoLabel')}>{t('library.infoText')}</Info>
            </>
          )}
        </>
      )}
    </div>
  )
}

export function SearchOptions({
  form,
  onChange,
}: {
  form: SearchForm
  onChange: (part: Partial<SearchForm>) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4">
      <Select
        label={t('library.published')}
        value={form.period}
        onChange={(event) => onChange({ period: event.target.value })}
        options={[
          ['', t('library.anyTime')],
          ...(['1', '7', '30', '90', '365'] as const).map(
            (days) => [days, t(`library.days.${days}`)] as const,
          ),
          ['custom', t('library.custom')],
        ]}
      />
      {form.period === 'custom' && (
        <>
          <TextField
            type="date"
            label={t('library.after')}
            value={form.after}
            onChange={(event) => onChange({ after: event.target.value })}
          />
          <TextField
            type="date"
            label={t('library.before')}
            value={form.before}
            onChange={(event) => onChange({ before: event.target.value })}
          />
        </>
      )}
      <Select
        label={t('library.order')}
        value={form.order}
        onChange={(event) => onChange({ order: event.target.value as SearchForm['order'] })}
        options={[
          ['relevance', t('library.relevance')],
          ['date', t('library.date')],
          ['views', t('library.viewsOrder')],
        ]}
      />
      <Select
        label={t('library.length')}
        value={form.length}
        onChange={(event) => onChange({ length: event.target.value as SearchForm['length'] })}
        options={(['any', 'short', 'medium', 'long'] as const).map((name) => [
          name,
          t(`library.${name}`),
        ])}
      />
      <TextField
        label={t('library.region')}
        value={form.region}
        maxLength={2}
        onChange={(event) => onChange({ region: event.target.value })}
      />
      <TextField
        label={t('library.language')}
        value={form.language}
        maxLength={10}
        onChange={(event) => onChange({ language: event.target.value })}
      />
      <Select
        label={t('library.pages')}
        value={form.pages}
        onChange={(event) => onChange({ pages: Number(event.target.value) })}
        options={[1, 2, 3, 4, 5].map((pages) => [pages, String(pages)])}
      />
    </div>
  )
}

/** What the search will use, before it runs. */
function Cost({ search }: { search: Search }) {
  const { t } = useTranslation()
  const quota = useQuota().data
  const estimate = useQuery({
    queryKey: ['estimate', search],
    queryFn: () => backend.estimateSearch(search),
    enabled: search.query !== '',
  })
  if (!quota) return null
  // Before anything is typed, the number of pages is the cost.
  const { searches, units } = estimate.data ?? {
    searches: search.filters.pages,
    units: search.filters.pages * 2,
  }
  return (
    <p className="text-muted text-sm">
      {searches === 0
        ? t('library.costFree')
        : t('library.cost', {
            searches,
            units,
            left: Math.max(0, quota.searchLimit - quota.searches),
          })}{' '}
      {t('library.pagesHint')}
    </p>
  )
}

function ResultFilters({
  filters,
  onChange,
}: {
  filters: LocalFilters
  onChange: (filters: LocalFilters) => void
}) {
  const { t } = useTranslation()
  const number = (name: 'minViews' | 'maxViews' | 'minSubscribers' | 'maxSubscribers') => (
    <TextField
      type="number"
      min={0}
      label={t(`library.${name}`)}
      value={filters[name] ?? ''}
      onChange={(event) =>
        onChange({ ...filters, [name]: event.target.value ? Number(event.target.value) : null })
      }
    />
  )
  return (
    <details className="border-line bg-surface rounded-lg border p-5">
      <summary className="cursor-pointer font-semibold">{t('library.filters')}</summary>
      <div className="mt-4 flex flex-col gap-4">
        <p className="text-muted text-sm">{t('library.filtersNote')}</p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4">
          {number('minViews')}
          {number('maxViews')}
          {number('minSubscribers')}
          {number('maxSubscribers')}
          <TextField
            type="date"
            label={t('library.channelAfter')}
            value={filters.channelAfter}
            onChange={(event) => onChange({ ...filters, channelAfter: event.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <TextField
            label={t('library.words')}
            hint={t('library.commas')}
            defaultValue={filters.words.join(', ')}
            onChange={(event) => onChange({ ...filters, words: toList(event.target.value) })}
          />
          <TextField
            label={t('library.channels')}
            hint={t('library.commas')}
            defaultValue={filters.channels.join(', ')}
            onChange={(event) => onChange({ ...filters, channels: toList(event.target.value) })}
          />
        </div>
        <Checkbox
          label={t('library.hidden')}
          checked={filters.hiddenSubscribers}
          onChange={(event) => onChange({ ...filters, hiddenSubscribers: event.target.checked })}
        />
        <Checkbox
          label={t('library.noLive')}
          checked={filters.noLive}
          onChange={(event) => onChange({ ...filters, noLive: event.target.checked })}
        />
      </div>
    </details>
  )
}
