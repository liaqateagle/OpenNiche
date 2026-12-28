import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useAnalyticsOn, useKnownRows, useRecord, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { ConfirmButton } from '../../components/ConfirmButton'
import { SaveFile } from '../../components/SaveFile'
import { ErrorState, ErrorText, Loading, SuccessText } from '../../components/states'
import {
  Button,
  Card,
  Checkbox,
  List,
  PageTitle,
  Tag,
  TextArea,
  TextField,
} from '../../components/ui'
import { Evidence, Reload, VideoTable } from '../../components/VideoTable'
import { nicheToMarkdown } from '../../core/export'
import { asJson, checks, records, type Niche, type Project } from '../../core/records'
import { AiLabel } from '../ai/AiGate'
import { MoneyEstimate } from './Estimates'

export function NichePage() {
  const id = Number(useParams().id)
  const { item: niche, missing, ...niches } = useRecord('niches', id)
  const projects = useRecords('projects')
  if (niches.isError) {
    return <ErrorState error={niches.error} onRetry={() => void niches.refetch()} />
  }
  if (missing) return <Navigate to="/niches" replace />
  if (!niche || projects.isPending) return <Loading />
  const project = projects.data?.find((p) => p.id === niche.project_id)
  return <NicheView key={id} niche={niche} project={project} />
}

function NicheView({ niche, project }: { niche: Niche; project?: Project }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const analytics = useAnalyticsOn()
  const topics = (useRecords('topics').data ?? []).filter((topic) => topic.niche_id === niche.id)
  const { rows } = useKnownRows(niche.evidence)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [newName, setNewName] = useState('')
  const { details } = niche

  const saveChecks = useAction((done: Niche['details']['checks']) =>
    records.save('niches', [
      { id: niche.id, fields: { details: asJson({ ...details, checks: done }) } },
    ]),
  )
  const split = useAction(async () => {
    const [id] = await records.save('niches', [
      { fields: { project_id: niche.project_id, name: newName.trim() }, evidence: [...selected] },
      { id: niche.id, evidence: niche.evidence.filter((video) => !selected.has(video)) },
    ])
    await navigate(`/niches/${id}`)
  })
  const deeper = useAction(async () => {
    const [id] = await records.save('projects', [
      {
        fields: {
          name: niche.name,
          goal: niche.description ? `${niche.name}: ${niche.description}` : niche.name,
          language: project?.language ?? 'en',
          region: project?.region ?? null,
          details: asJson({
            ...project?.details,
            audience: niche.audience || project?.details.audience,
            searches: details.searches.map((text) => ({ text, reason: '' })),
            runs: [],
          }),
        },
      },
    ])
    await navigate(`/niches/research/${id}`)
  })
  const remove = useAction(async () => {
    await records.remove('niches', [niche.id])
    await navigate(`/niches/research/${niche.project_id}`)
  })

  const channels = [...new Map(rows.map((r) => [r.video.channelId, r.channel?.title ?? '?']))]
  const missing = niche.evidence.filter((id) => !rows.some((row) => row.video.id === id))

  return (
    <div className="flex flex-col gap-6">
      <div>
        {project && (
          <Link to={`/niches/research/${project.id}`} className="text-muted hover:underline">
            {project.name}
          </Link>
        )}
        <PageTitle>{niche.name}</PageTitle>
        <p className="-mt-3 flex gap-2">
          <Tag>{t(`niches.status.${niche.status}`)}</Tag>
          {niche.source === 'ai' && <Tag>{t('niches.ai')}</Tag>}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => void navigate('/topics/find', { state: { niche: niche.id } })}>
          {t('niches.findTopics')}
        </Button>
        <Button
          look="secondary"
          title={t('niches.deeperText')}
          disabled={deeper.isPending}
          onClick={() => deeper.mutate()}
        >
          {t('niches.deeper')}
        </Button>
        <SaveFile
          name={niche.name}
          kind="md"
          content={() => nicheToMarkdown(niche, topics, new Date())}
        >
          {t('common.exportMd')}
        </SaveFile>
        <ConfirmButton
          danger
          label={t('common.delete')}
          question={t('niches.deleteAsk')}
          onConfirm={() => remove.mutate()}
        />
      </div>
      {[deeper, remove, split, saveChecks].map(
        (action, index) => action.isError && <ErrorText key={index} error={action.error} />,
      )}

      <EditNiche key={`${niche.name}|${niche.notes}`} niche={niche} />

      <div className="grid grid-cols-2 gap-5">
        <Card title={t('niches.formats')}>
          <List items={details.formats} />
        </Card>
        <Card title={t('niches.risks')}>
          <List items={details.risks} />
        </Card>
        <Card title={t('niches.searches')}>
          <List items={details.searches} />
        </Card>
        <Card title={t('niches.checks.title')}>
          <div className="flex flex-col gap-2">
            {checks.map((name) => (
              <Checkbox
                key={name}
                label={t(`niches.checks.${name}`)}
                checked={details.checks.includes(name)}
                onChange={(event) =>
                  saveChecks.mutate(
                    event.target.checked
                      ? [...details.checks, name]
                      : details.checks.filter((check) => check !== name),
                  )
                }
              />
            ))}
          </div>
        </Card>
      </div>
      {details.unsure && (
        <p>
          <span className="font-medium">{t('niches.unsure')}:</span> {details.unsure}
        </p>
      )}
      {niche.source === 'ai' && <AiLabel />}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{t('common.evidence')}</h2>
        {rows.length > 0 ? (
          <VideoTable rows={rows} selected={selected} onSelect={setSelected} />
        ) : (
          niche.evidence.length === 0 && <Evidence ids={[]} rows={[]} />
        )}
        {missing.length > 0 && <Reload ids={missing} />}
        {selected.size > 0 && selected.size < niche.evidence.length && (
          <form
            className="flex max-w-xl items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              split.mutate()
            }}
          >
            <TextField
              className="flex-1"
              required
              label={t('niches.splitName')}
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
            />
            <Button type="submit" look="secondary" disabled={!newName.trim() || split.isPending}>
              {t('niches.split')}
            </Button>
          </form>
        )}
      </section>

      <Card title={t('niches.channels')}>
        {channels.length === 0 ? (
          <p className="text-muted">{t('niches.channelsNone')}</p>
        ) : (
          <List
            items={channels.map(([id, name]) => (
              <Link key={id} to={`/channels/${id}`} className="hover:underline">
                {name}
              </Link>
            ))}
          />
        )}
      </Card>

      <Card title={t('niches.topics')}>
        {topics.length === 0 ? (
          <p className="text-muted">{t('topics.emptyTitle')}</p>
        ) : (
          <List
            items={topics.map((topic) => (
              <Link key={topic.id} to={`/topics/topic/${topic.id}`} className="hover:underline">
                {topic.title}
              </Link>
            ))}
          />
        )}
      </Card>
      {analytics && <MoneyEstimate />}
    </div>
  )
}

function EditNiche({ niche }: { niche: Niche }) {
  const { t } = useTranslation()
  const [form, setForm] = useState({
    name: niche.name,
    description: niche.description,
    audience: niche.audience,
    reason: niche.reason,
    notes: niche.notes,
  })
  const save = useAction(() => records.save('niches', [{ id: niche.id, fields: form }]))
  const change = (part: Partial<typeof form>) => {
    save.reset()
    setForm({ ...form, ...part })
  }
  const area = (name: 'description' | 'audience' | 'reason' | 'notes', label: string) => (
    <TextArea
      rows={2}
      label={label}
      value={form[name]}
      onChange={(event) => change({ [name]: event.target.value })}
    />
  )
  return (
    <form
      className="border-line bg-surface flex flex-col gap-4 rounded-lg border p-5"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <TextField
        required
        maxLength={200}
        label={t('niches.name')}
        value={form.name}
        onChange={(event) => change({ name: event.target.value })}
      />
      {area('description', t('niches.description'))}
      {area('audience', t('niches.audience'))}
      {area('reason', t('niches.fit'))}
      {area('notes', t('common.notes'))}
      {save.isError && <ErrorText error={save.error} />}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={save.isPending}>
          {t('common.save')}
        </Button>
        {save.isSuccess && <SuccessText>{t('common.saved')}</SuccessText>}
      </div>
    </form>
  )
}
