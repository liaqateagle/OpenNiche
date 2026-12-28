import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useFormat, useRecords } from '../../app/hooks'
import { useAction, useSettings } from '../../app/queries'
import { EmptyState, ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Card, PageTitle, Select, TextArea, TextField } from '../../components/ui'
import { backend, BackendError, type Settings } from '../../core/backend'
import { readProjectFile } from '../../core/export'
import { asJson, projectDetailsSchema, records, styles, type Depth } from '../../core/records'

export function NichesPage() {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const settings = useSettings().data
  const projects = useRecords('projects')
  const niches = useRecords('niches').data ?? []
  const [adding, setAdding] = useState(false)
  const open = useAction(async () => {
    const content = await backend.openFile()
    if (content === null) return
    const file = readProjectFile(content)
    if (!file) throw new BackendError('import_invalid', 'The file does not match', false)
    await navigate(`/niches/research/${await backend.importProject(file)}`)
  })
  if (projects.isPending || !settings) return <Loading />
  if (projects.isError) {
    return <ErrorState error={projects.error} onRetry={() => void projects.refetch()} />
  }
  return (
    <>
      <PageTitle>{t('nav.niches')}</PageTitle>
      {adding ? (
        <NewResearch settings={settings} />
      ) : (
        <div className="flex flex-col items-start gap-6">
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => setAdding(true)}>{t('niches.new')}</Button>
            <Button look="secondary" disabled={open.isPending} onClick={() => open.mutate()}>
              {t('niches.import')}
            </Button>
          </div>
          {open.isError && <ErrorText error={open.error} />}
          {projects.data.length === 0 ? (
            <div className="w-full">
              <EmptyState title={t('niches.emptyTitle')} text={t('niches.emptyText')} />
            </div>
          ) : (
            <section className="w-full">
              <h2 className="mb-3 font-semibold">{t('niches.projects')}</h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
                {projects.data.map((project) => (
                  <li key={project.id} className="border-line bg-surface rounded-lg border p-4">
                    <Link
                      to={`/niches/research/${project.id}`}
                      className="font-medium hover:underline"
                    >
                      {project.name}
                    </Link>
                    <p className="text-muted text-sm">
                      {t('niches.count', {
                        count: niches.filter((n) => n.project_id === project.id).length,
                      })}{' '}
                      · {format.date(project.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  )
}

function NewResearch({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    interest: '',
    audience: '',
    language: settings.content_language || 'en',
    region: settings.region,
    style: 'either' as (typeof styles)[number],
    budget: '',
    skills: '',
    timePerWeek: '',
    avoid: '',
    depth: 'normal' as Depth,
  })
  const change = (part: Partial<typeof form>) => setForm({ ...form, ...part })
  const create = useAction(async () => {
    const { interest, language, region, ...details } = form
    const [id] = await records.save('projects', [
      {
        fields: {
          name: interest.trim(),
          goal: interest.trim(),
          language: language.trim() || 'en',
          region: region.trim().toUpperCase() || null,
          details: asJson(projectDetailsSchema.parse(details)),
        },
      },
    ])
    await navigate(`/niches/research/${id}`)
  })
  const text = (name: 'audience' | 'budget' | 'skills' | 'timePerWeek', label: string) => (
    <TextField
      label={label}
      value={form[name]}
      onChange={(event) => change({ [name]: event.target.value })}
    />
  )
  return (
    <Card title={t('niches.form.title')}>
      <form
        className="flex max-w-3xl flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          create.mutate()
        }}
      >
        <TextField
          required
          autoFocus
          maxLength={200}
          label={t('niches.form.interest')}
          hint={t('niches.form.interestHint')}
          value={form.interest}
          onChange={(event) => change({ interest: event.target.value })}
        />
        {text('audience', t('niches.form.audience'))}
        <div className="grid grid-cols-2 gap-4">
          <TextField
            required
            pattern="[A-Za-z\-]{2,10}"
            label={t('niches.form.language')}
            value={form.language}
            onChange={(event) => change({ language: event.target.value })}
          />
          <TextField
            pattern="[A-Za-z]{2}"
            maxLength={2}
            label={t('niches.form.region')}
            value={form.region}
            onChange={(event) => change({ region: event.target.value })}
          />
          <Select
            label={t('niches.form.style')}
            value={form.style}
            onChange={(event) => change({ style: event.target.value as typeof form.style })}
            options={styles.map((style) => [style, t(`niches.form.styles.${style}`)])}
          />
          {text('timePerWeek', t('niches.form.time'))}
          {text('skills', t('niches.form.skills'))}
          {text('budget', t('niches.form.budget'))}
        </div>
        <TextArea
          rows={2}
          label={t('niches.form.avoid')}
          value={form.avoid}
          onChange={(event) => change({ avoid: event.target.value })}
        />
        <Select
          label={t('niches.form.depth')}
          value={form.depth}
          onChange={(event) => change({ depth: event.target.value as Depth })}
          options={(['quick', 'normal', 'deep'] as const).map((depth) => [
            depth,
            t(`niches.form.depths.${depth}`),
          ])}
        />
        {create.isError && <ErrorText error={create.error} />}
        <Button type="submit" className="self-start" disabled={create.isPending}>
          {t('niches.form.start')}
        </Button>
      </form>
    </Card>
  )
}
