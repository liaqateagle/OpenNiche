import { RefreshCw, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useFormat, useJob } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { JobStatus } from '../../components/JobStatus'
import { EmptyState, ErrorState, ErrorText, Loading, SuccessText } from '../../components/states'
import { Button, Checkbox, Select, TextField } from '../../components/ui'
import { Source } from '../../components/VideoTable'
import { backend, type SaveRow } from '../../core/backend'
import { records } from '../../core/records'
import { useFollowing } from './useFollowing'

export function FollowingTab() {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const { watchlist, channels } = useFollowing()
  const [name, setName] = useState('')
  const [group, setGroup] = useState('*')

  const open = useJob(async (_: void, options) => {
    const { channel } = await backend.channelUploads(name.trim(), 50, options)
    await navigate(`/channels/${channel.id}`)
  })
  const change = useAction((row: SaveRow) => records.save('watchlist', [row]))
  const check = useJob((ids: string[], options) => backend.checkChannels(ids, options))

  const groups = [...new Set(channels.map(({ watched }) => watched.group_name))].filter(Boolean)
  const shown = channels.filter(({ watched }) => group === '*' || watched.group_name === group)
  const ids = shown.map(({ watched }) => watched.channel_id)
  const titleOf = (id: string) =>
    channels.find(({ watched }) => watched.channel_id === id)?.channel?.title ?? id

  if (watchlist.isPending) return <Loading />
  if (watchlist.isError) {
    return <ErrorState error={watchlist.error} onRetry={() => void watchlist.refetch()} />
  }
  return (
    <div className="flex flex-col gap-6">
      <form
        className="border-line bg-surface shadow-lift flex items-end gap-3 rounded-2xl border p-6"
        onSubmit={(event) => {
          event.preventDefault()
          open.mutate()
        }}
      >
        <TextField
          className="flex-1"
          label={t('channels.open')}
          placeholder={t('channels.openHint')}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" icon={Search} disabled={!name.trim() || open.isPending}>
          {t('channels.show')}
        </Button>
      </form>
      <JobStatus job={open} />

      {channels.length === 0 ? (
        <EmptyState
          section="channel"
          title={t('channels.emptyTitle')}
          text={t('channels.emptyText')}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4">
            {groups.length > 0 && (
              <Select
                label={t('channels.group')}
                value={group}
                onChange={(event) => setGroup(event.target.value)}
                options={[
                  ['*', t('channels.groups')],
                  ...groups.map((item) => [item, item] as const),
                ]}
              />
            )}
            {!check.isPending && (
              <Button
                look="secondary"
                icon={RefreshCw}
                title={t('channels.checkCost', {
                  count: ids.length,
                  units: ids.length * 2 + Math.ceil(ids.length / 50),
                })}
                onClick={() => check.mutate(ids.slice(0, 500))}
              >
                {t('channels.check')}
              </Button>
            )}
            <p className="text-muted text-sm">{t('channels.checkText')}</p>
          </div>
          <JobStatus job={check} />
          {check.data && !check.isPending && (
            <div>
              <SuccessText>
                {t('channels.checked', { count: check.data.checked })}{' '}
                {t('channels.newAlerts', { count: check.data.alerts })}
              </SuccessText>
              {check.data.failed.map(([id, code]) => (
                <div key={id}>
                  <p>{t('channels.failed', { channel: titleOf(id) })}</p>
                  <ErrorText error={{ code, message: '', retryable: false }} />
                </div>
              ))}
            </div>
          )}
          {change.isError && <ErrorText error={change.error} />}
          <ul className="flex flex-col gap-3">
            {shown.map(({ watched, channel }) => (
              <li
                key={watched.id}
                className="border-line bg-surface shadow-lift grid grid-cols-[1fr_11rem_auto] items-center gap-5 rounded-2xl border p-5"
              >
                <div>
                  <Link
                    to={`/channels/${watched.channel_id}`}
                    className="text-lg font-semibold break-words hover:underline"
                  >
                    {channel?.title ?? watched.channel_id}
                  </Link>
                  <p className="text-muted text-sm">
                    {format.compact(channel?.subscribers)} {t('channels.subscribers').toLowerCase()}{' '}
                    ·{' '}
                    {t('channels.last', {
                      date: watched.checked_at
                        ? format.date(watched.checked_at)
                        : t('channels.never'),
                    })}
                  </p>
                </div>
                <TextField
                  hideLabel
                  className="text-sm"
                  placeholder={t('channels.groupExample')}
                  label={t('channels.group')}
                  defaultValue={watched.group_name}
                  onBlur={(event) => {
                    const value = event.target.value.trim()
                    if (value !== watched.group_name) {
                      change.mutate({ id: watched.id, fields: { group_name: value } })
                    }
                  }}
                />
                <Checkbox
                  label={t('channels.auto')}
                  checked={watched.auto_refresh}
                  onChange={(event) =>
                    change.mutate({
                      id: watched.id,
                      fields: { auto_refresh: event.target.checked ? 1 : 0 },
                    })
                  }
                />
              </li>
            ))}
          </ul>
          <Source videos={shown.flatMap(({ channel }) => channel ?? [])} />
        </>
      )}
    </div>
  )
}
