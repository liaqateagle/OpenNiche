import { Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useKnown, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ConfirmButton } from '../../components/ConfirmButton'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Card, Checkbox, Select, Tag, TextField } from '../../components/ui'
import { VideoList } from '../../components/VideoList'
import { Reload } from '../../components/VideoTable'
import { toRows } from '../../core/filters'
import { records, type SavedItem } from '../../core/records'
import { toList } from '../../core/text'
import { SelectionBar } from './SelectionBar'
import { ThumbnailBoard } from './ThumbnailBoard'
import { useOutliers } from './useOutliers'

export function SavedTab() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const items = useRecords('saved_items')
  const [text, setText] = useState('')
  const [folder, setFolder] = useState('*')
  const [label, setLabel] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [board, setBoard] = useState(false)

  const saved = items.data ?? []
  const idsOf = (kind: SavedItem['kind']) =>
    saved.filter((item) => item.kind === kind).map((item) => item.youtube_id)
  const known = useKnown(idsOf('video'), idsOf('channel'))
  const details = known.data
  const byId = new Map(saved.map((item) => [item.youtube_id, item]))

  const matches = (id: string, ...texts: (string | null | undefined)[]) => {
    const item = byId.get(id)
    if (!item || (folder !== '*' && item.folder !== folder)) return false
    if (label && !item.labels.includes(label)) return false
    const wanted = text.trim().toLowerCase()
    return [...texts, item.note, ...item.labels].some((part) =>
      part?.toLowerCase().includes(wanted),
    )
  }
  const rows = toRows(details?.videos ?? [], details?.channels ?? []).filter(({ video, channel }) =>
    matches(video.id, video.title, channel?.title),
  )
  const channels = (details?.channels ?? []).filter((c) => matches(c.id, c.title, c.handle))
  const loaded = new Set([
    ...(details?.videos.map((v) => v.id) ?? []),
    ...(details?.channels.map((c) => c.id) ?? []),
  ])
  const gone = idsOf('video').filter((id) => !loaded.has(id))
  const outliers = useOutliers(rows, selected)

  if (items.isPending || known.isPending) return <Loading />
  if (items.isError) return <ErrorState error={items.error} onRetry={() => void items.refetch()} />
  if (known.isError) return <ErrorState error={known.error} onRetry={() => void known.refetch()} />
  if (saved.length === 0) {
    return (
      <EmptyState section="saved" title={t('library.emptyTitle')} text={t('library.emptyText')}>
        <Button icon={Search} onClick={() => void navigate('/library/search')}>
          {t('nav.search')}
        </Button>
      </EmptyState>
    )
  }
  if (board) {
    return (
      <ThumbnailBoard
        rows={rows.filter(({ video }) => selected.has(video.id))}
        onClose={() => setBoard(false)}
      />
    )
  }
  const folders = [...new Set(saved.map((item) => item.folder))].filter(Boolean).sort()
  const labels = [...new Set(saved.flatMap((item) => item.labels))].sort()
  const chosen = saved.filter((item) => selected.has(item.youtube_id))

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-3 gap-4">
        <TextField
          type="search"
          label={t('library.filter')}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <Select
          label={t('library.folder')}
          value={folder}
          onChange={(event) => setFolder(event.target.value)}
          options={[
            ['*', t('library.allFolders')],
            ['', t('library.noFolder')],
            ...folders.map((name) => [name, name] as const),
          ]}
        />
        <Select
          label={t('library.label')}
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          options={[['', t('library.allLabels')], ...labels.map((name) => [name, name] as const)]}
        />
      </div>

      {chosen.length > 0 && (
        <EditSelected
          key={[...selected].join()}
          items={chosen}
          onDone={() => setSelected(new Set())}
        />
      )}

      {rows.length + channels.length === 0 && <p>{t('library.nothingMatches')}</p>}
      {rows.length > 0 && (
        <section className="flex flex-col gap-4">
          {outliers.panel}
          <VideoList
            rows={rows}
            selected={selected}
            onSelect={setSelected}
            extra={[
              ...outliers.columns,
              {
                name: 'note',
                text: t('library.note'),
                sortable: false,
                value: () => null,
                show: ({ video }) => <Notes item={byId.get(video.id)} />,
                card: ({ video }) => <Notes item={byId.get(video.id)} />,
              },
            ]}
          />
          <SelectionBar
            alreadySaved
            rows={rows}
            selected={selected}
            onClear={() => setSelected(new Set())}
            onBoard={() => setBoard(true)}
          />
        </section>
      )}
      {gone.length > 0 && <Reload ids={gone} />}
      {channels.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">{t('library.channelsTitle')}</h2>
          <ul className="flex flex-col gap-3">
            {channels.map((channel) => (
              <li key={channel.id} className="flex items-start gap-3">
                <Checkbox
                  label=""
                  aria-label={t('video.select', { title: channel.title })}
                  checked={selected.has(channel.id)}
                  onChange={(event) => {
                    const next = new Set(selected)
                    if (event.target.checked) next.add(channel.id)
                    else next.delete(channel.id)
                    setSelected(next)
                  }}
                />
                <Link to={`/channels/${channel.id}`} className="font-medium hover:underline">
                  {channel.title}
                </Link>
                <Notes item={byId.get(channel.id)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function Notes({ item }: { item?: SavedItem }) {
  if (!item || !(item.note || item.folder || item.labels.length)) return null
  return (
    <div className="flex max-w-56 flex-col gap-1 text-sm whitespace-normal">
      {item.note}
      <span className="flex flex-wrap gap-1">
        {[item.folder, ...item.labels].filter(Boolean).map((name, index) => (
          <Tag key={index}>{name}</Tag>
        ))}
      </span>
    </div>
  )
}

function EditSelected({ items, onDone }: { items: SavedItem[]; onDone: () => void }) {
  const { t } = useTranslation()
  const only = items.length === 1 ? items[0] : undefined
  const [folder, setFolder] = useState(only?.folder ?? '')
  const [note, setNote] = useState(only?.note ?? '')
  const [labels, setLabels] = useState(only?.labels.join(', ') ?? '')
  const save = useAction(() =>
    records.save(
      'saved_items',
      items.map((item) => ({
        id: item.id,
        fields: {
          // One item is edited completely. Several items only get what is filled in.
          ...((only || folder) && { folder: folder.trim() }),
          ...((only || note) && { note: note.trim() }),
        },
        ...((only || labels) && {
          tags: only ? toList(labels) : [...new Set([...item.labels, ...toList(labels)])],
        }),
      })),
    ),
  )
  const remove = useAction(() =>
    records.remove(
      'saved_items',
      items.map((item) => item.id),
    ),
  )
  return (
    <Card title={t('library.editTitle')} intro={t('library.editIntro')}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate(undefined, { onSuccess: onDone })
        }}
      >
        {!only && <p className="text-muted">{t('library.editNote')}</p>}
        <div className="grid grid-cols-3 gap-4">
          <TextField
            label={t('library.folder')}
            value={folder}
            onChange={(event) => setFolder(event.target.value)}
          />
          <TextField
            label={t('library.labels')}
            hint={t('library.commas')}
            value={labels}
            onChange={(event) => setLabels(event.target.value)}
          />
          <TextField
            label={t('library.note')}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        {save.isError && <ErrorText error={save.error} />}
        {remove.isError && <ErrorText error={remove.error} />}
        <div className="flex gap-3">
          <Button type="submit" disabled={save.isPending}>
            {t('library.apply')}
          </Button>
          <ConfirmButton
            danger
            label={t('library.remove')}
            question={t('library.removeAsk')}
            onConfirm={() => remove.mutate(undefined, { onSuccess: onDone })}
          />
        </div>
      </form>
    </Card>
  )
}
