import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFormat } from '../../app/hooks'
import { EmptyState } from '../../components/states'
import { Checkbox } from '../../components/ui'
import { Source } from '../../components/VideoTable'
import { useFollowing } from './useFollowing'

/** Raw public numbers side by side. */
export function ComparePanel() {
  const { t } = useTranslation()
  const format = useFormat()
  const { channels } = useFollowing()
  const [selected, setSelected] = useState<string[]>([])
  const known = channels.flatMap(({ channel }) => channel ?? [])
  const chosen = known.filter((channel) => selected.includes(channel.id))
  if (known.length < 2) {
    return (
      <EmptyState
        section="channel"
        title={t('channels.compareTitle')}
        text={t('channels.compareEmpty')}
      />
    )
  }
  return (
    <div className="flex flex-col gap-5">
      <p>{t('channels.compareText')}</p>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {known.map((channel) => (
          <Checkbox
            key={channel.id}
            label={channel.title}
            checked={selected.includes(channel.id)}
            disabled={!selected.includes(channel.id) && selected.length >= 5}
            onChange={(event) =>
              setSelected(
                event.target.checked
                  ? [...selected, channel.id]
                  : selected.filter((id) => id !== channel.id),
              )
            }
          />
        ))}
      </div>
      {chosen.length >= 2 && (
        <div className="border-line bg-surface shadow-lift overflow-x-auto rounded-2xl border p-5">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-line border-b">
                <td />
                {chosen.map((channel) => (
                  <th key={channel.id} scope="col" className="px-3 py-2 text-start font-semibold">
                    {channel.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [t('channels.subscribers'), (c) => format.number(c.subscribers)],
                  [t('channels.views'), (c) => format.number(c.views)],
                  [t('channels.videos'), (c) => format.number(c.videoCount)],
                  [t('channels.created'), (c) => format.date(c.createdAt)],
                  [t('channels.country'), (c) => c.country ?? t('state.unknown')],
                ] as [string, (channel: (typeof chosen)[number]) => string][]
              ).map(([label, show]) => (
                <tr key={label} className="border-line border-b">
                  <th scope="row" className="text-muted py-2 pe-3 text-start font-normal">
                    {label}
                  </th>
                  {chosen.map((channel) => (
                    <td key={channel.id} className="px-3 py-2 tabular-nums">
                      {show(channel)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <Source videos={chosen} />
        </div>
      )}
    </div>
  )
}
