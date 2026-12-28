import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useFormat, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Checkbox } from '../../components/ui'
import { records, type SavedSearch } from '../../core/records'
import type { SearchForm } from './SearchTab'

const toForm = ({ query, filters }: SavedSearch): Partial<SearchForm> => ({
  query,
  period: filters.withinDays
    ? String(filters.withinDays)
    : filters.after || filters.before
      ? 'custom'
      : '',
  after: filters.after ?? '',
  before: filters.before ?? '',
  order: filters.order ?? 'relevance',
  length: filters.length ?? 'any',
  region: filters.region ?? '',
  language: filters.language ?? '',
  pages: filters.pages,
})

export function SearchesTab() {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const searches = useRecords('searches', { column: 'saved', value: 1 })
  const change = useAction((row: { id: number; fields: Record<string, number> }) =>
    records.save('searches', [row]),
  )
  if (searches.isPending) return <Loading />
  if (searches.isError) {
    return <ErrorState error={searches.error} onRetry={() => void searches.refetch()} />
  }
  if (searches.data.length === 0) {
    return (
      <EmptyState
        section="search"
        title={t('library.searchesTitle')}
        text={t('library.searchesEmpty')}
      />
    )
  }
  return (
    <ul className="flex flex-col gap-4">
      {change.isError && <ErrorText error={change.error} />}
      {searches.data.map((search) => (
        <li key={search.id} className="border-line bg-surface shadow-lift rounded-2xl border p-5">
          <p className="text-lg font-semibold">{search.query}</p>
          <p className="text-muted mb-3 text-sm">{format.date(search.created_at)}</p>
          <Checkbox
            label={t('library.watch')}
            checked={search.watch}
            onChange={(event) =>
              change.mutate({ id: search.id, fields: { watch: event.target.checked ? 1 : 0 } })
            }
          />
          <div className="mt-3 flex gap-3">
            <Button
              look="secondary"
              size="small"
              onClick={() =>
                void navigate('/library/search', { state: { search: toForm(search) } })
              }
            >
              {t('library.again')}
            </Button>
            <Button
              look="danger"
              size="small"
              onClick={() => change.mutate({ id: search.id, fields: { saved: 0, watch: 0 } })}
            >
              {t('library.delete')}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}
