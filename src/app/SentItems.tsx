import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorText } from '../components/states'
import { Button } from '../components/ui'
import { backend, type Sent } from '../core/backend'
import { records } from '../core/records'
import { useAction } from './queries'

/**
 * Items sent by the browser extension. Any website can open such a link, so
 * nothing is saved before the user agrees.
 */
export function SentItems() {
  const { t } = useTranslation()
  const [waiting, setWaiting] = useState<Sent[]>([])
  useQuery({
    queryKey: ['sent'],
    refetchInterval: 2000,
    queryFn: async () => {
      const sent = await backend.takeSent()
      if (sent.length > 0) setWaiting((old) => [...old, ...sent].slice(-20))
      return sent.length
    },
  })
  const save = useAction(async ({ kind, id }: Sent) => {
    if (kind === 'handle') {
      // A handle can change, so the channel ID is saved.
      const { channel } = await backend.channelUploads(id, 50)
      await records.save('saved_items', [{ fields: { kind: 'channel', youtube_id: channel.id } }])
      setWaiting((old) => old.slice(1))
      return
    }
    await records.save('saved_items', [{ fields: { kind, youtube_id: id } }])
    setWaiting((old) => old.slice(1))
    // The item is saved in any case. Details can be loaded again later.
    if (kind === 'video') await backend.loadVideos([id]).catch(() => undefined)
    else await backend.channelUploads(id, 50).catch(() => undefined)
  })
  const item = waiting[0]
  if (!item) return null
  return (
    <section
      role="alertdialog"
      aria-label={t('sent.title')}
      className="border-accent bg-surface fixed end-6 bottom-6 z-20 flex max-w-sm flex-col gap-3 shadow-lift rounded-2xl border p-6"
    >
      <h2 className="font-semibold">{t('sent.title')}</h2>
      <p>{t(`sent.${item.kind}`)}</p>
      <p className="text-muted text-sm break-all">{t('sent.id', { id: item.id })}</p>
      {save.isError && <ErrorText error={save.error} />}
      <div className="flex gap-3">
        <Button disabled={save.isPending} onClick={() => save.mutate(item)}>
          {t('sent.save')}
        </Button>
        <Button look="secondary" onClick={() => setWaiting(waiting.slice(1))}>
          {t('sent.ignore')}
        </Button>
      </div>
    </section>
  )
}
