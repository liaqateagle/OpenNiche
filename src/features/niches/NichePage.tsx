import { Lightbulb, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useAnalyticsOn, useKnownRows, useMyNiche, useRecord, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { PageHeader } from '../../components/PageHeader'
import { ConfirmButton } from '../../components/ConfirmButton'
import { SaveFile } from '../../components/SaveFile'
import { ErrorState, ErrorText, Loading, SuccessText } from '../../components/states'
import { Button, Card, Checkbox, List, More, TextArea, TextField } from '../../components/ui'
import { VideoList } from '../../components/VideoList'
import { Evidence, Reload } from '../../components/VideoTable'
import { nicheToMarkdown } from '../../core/export'
import { chooseNiche } from '../../core/flow'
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
  const { niche: mine } = useMyNiche()
  const choose = useAction(async () => {
    await chooseNiche(niche.id)
    await navigate('/topics/find', { state: { niche: niche.id, auto: true } })
  })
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
      <PageHeader
        section="niche"
        title={niche.name}
        intro={niche.description}
        {...(project && {
          back: { to: `/niches/research/${project.id}`, text: project.name },
        })}
      />
      <div className="bg-idea text-on-idea -mt-2 flex flex-wrap items-center gap-4 rounded-2xl p-5">
        <Lightbulb aria-hidden className="size-8 shrink-0" />
        <p className="min-w-60 flex-1 font-medium">
          {t(mine?.id === niche.id ? 'niches.mineText' : 'niches.nextText')}
        </p>
        <Button disabled={choose.isPending} onClick={() => choose.mutate()}>
          {t(mine?.id === niche.id ? 'niches.findTopics' : 'niches.choose')}
        </Button>
      </div>
      {[choose, deeper, remove, split, saveChecks].map(
        (action, index) => action.isError && <ErrorText key={index} error={action.error} />,
      )}

      <Card title={t('niches.about')}>
        <div className="flex flex-col gap-5">
          <dl className="flex flex-col gap-4">
            {(
              [
                [t('niches.audience'), niche.audience],
                [t('niches.fit'), niche.reason],
                [t('niches.formats'), details.formats.join(' · ')],
                [t('niches.risks'), details.risks.join(' ')],
                [t('niches.unsure'), details.unsure],
                [t('common.notes'), niche.notes],
              ] as const
            )
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label}>
                  <dt className="font-semibold">{label}</dt>
                  <dd className="whitespace-pre-line">{value}</dd>
                </div>
              ))}
          </dl>
          {niche.source === 'ai' && <AiLabel />}
          <More label={t('niches.edit')}>
            <EditNiche key={`${niche.name}|${niche.notes}`} niche={niche} />
          </More>
        </div>
      </Card>

      <Card title={t('niches.checks.title')} intro={t('niches.checks.intro')}>
        <div className="flex flex-col gap-3">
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

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-xl font-semibold">{t('common.evidence')}</h2>
          <p className="text-muted">{t('niches.evidenceText')}</p>
        </div>
        {rows.length > 0 ? (
          <VideoList rows={rows} selected={selected} onSelect={setSelected} />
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

      {topics.length > 0 && (
        <Card title={t('niches.topics')}>
          <List
            items={topics.map((topic) => (
              <Link key={topic.id} to={`/topics/topic/${topic.id}`} className="hover:underline">
                {topic.title}
              </Link>
            ))}
          />
        </Card>
      )}
      {channels.length > 0 && (
        <Card title={t('niches.channels')} intro={t('niches.channelsText')}>
          <div className="flex flex-wrap gap-2">
            {channels.map(([id, name]) => (
              <Link
                key={id}
                to={`/channels/${id}`}
                className="border-line hover:border-accent rounded-full border px-4 py-1.5 font-medium"
              >
                {name}
              </Link>
            ))}
          </div>
        </Card>
      )}
      {analytics && <MoneyEstimate />}
      <footer className="border-line border-t pt-4">
        <More label={t('niches.moreOptions')}>
          <div className="flex flex-col items-start gap-2">
            {details.searches.length > 0 && (
              <>
                <Button
                  look="quiet"
                  size="small"
                  icon={Search}
                  disabled={deeper.isPending}
                  onClick={() => deeper.mutate()}
                >
                  {t('niches.deeper')}
                </Button>
                <p className="text-muted text-sm">
                  {t('niches.deeperText')} {details.searches.join(', ')}
                </p>
              </>
            )}
            <SaveFile
              name={niche.name}
              kind="md"
              content={() => nicheToMarkdown(niche, topics, new Date())}
            >
              {t('common.exportMd')}
            </SaveFile>
            <ConfirmButton
              danger
              size="small"
              label={t('niches.delete')}
              question={t('niches.deleteAsk')}
              onConfirm={() => remove.mutate()}
            />
          </div>
        </More>
      </footer>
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
      className="flex flex-col gap-4"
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
