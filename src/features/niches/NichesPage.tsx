import { FolderInput, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useFormat, useRecords } from '../../app/hooks'
import { useAction, useSettings } from '../../app/queries'
import { PageHeader } from '../../components/PageHeader'
import { ErrorState, ErrorText, Loading } from '../../components/states'
import { Button, Choice, More, TextArea, TextField } from '../../components/ui'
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
  const first = projects.data.length === 0
  return (
    <>
      <PageHeader
        section="niche"
        title={t('nav.niches')}
        intro={t('niches.intro')}
        steps={[t('niches.how1'), t('niches.how2'), t('niches.how3')]}
        showSteps={first}
        action={
          !first &&
          !adding && (
            <Button icon={Plus} onClick={() => setAdding(true)}>
              {t('niches.new')}
            </Button>
          )
        }
      />
      {(first || adding) && (
        <NewResearch settings={settings} onCancel={first ? undefined : () => setAdding(false)} />
      )}
      {!first && !adding && (
        <section>
          <h2 className="mb-4 text-xl font-semibold">{t('niches.projects')}</h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4">
            {projects.data.map((project) => {
              const own = niches.filter((niche) => niche.project_id === project.id)
              return (
                <li key={project.id}>
                  <Link
                    to={`/niches/research/${project.id}`}
                    className="border-line bg-surface shadow-lift hover:border-accent flex h-full flex-col gap-2 rounded-2xl border p-5 transition-colors"
                  >
                    <span className="font-display text-lg leading-snug font-semibold">
                      {project.name}
                    </span>
                    <span className="text-muted">
                      {own.length > 0
                        ? own
                            .slice(0, 3)
                            .map((niche) => niche.name)
                            .join(', ')
                        : t('niches.unfinished')}
                    </span>
                    <span className="text-muted mt-auto pt-2 text-sm">
                      {t('niches.count', { count: own.length })} · {format.date(project.created_at)}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {!adding && (
        <div className="mt-8">
          <Button
            look="quiet"
            size="small"
            icon={FolderInput}
            disabled={open.isPending}
            onClick={() => open.mutate()}
          >
            {t('niches.import')}
          </Button>
          {open.isError && <ErrorText error={open.error} />}
        </div>
      )}
    </>
  )
}

function NewResearch({ settings, onCancel }: { settings: Settings; onCancel?: () => void }) {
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
  const text = (
    name: 'audience' | 'budget' | 'skills' | 'timePerWeek',
    label: string,
    placeholder: string,
  ) => (
    <TextField
      label={label}
      placeholder={placeholder}
      value={form[name]}
      onChange={(event) => change({ [name]: event.target.value })}
    />
  )
  return (
    <form
      className="border-line bg-surface shadow-lift flex flex-col gap-6 rounded-2xl border p-7"
      onSubmit={(event) => {
        event.preventDefault()
        create.mutate()
      }}
    >
      <div>
        <TextField
          required
          autoFocus
          className="text-lg"
          maxLength={200}
          label={t('niches.form.interest')}
          hint={t('niches.form.interestHint')}
          placeholder={t('niches.form.example.a')}
          value={form.interest}
          onChange={(event) => change({ interest: event.target.value })}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {(['a', 'b', 'c', 'd'] as const).map((name) => (
            <Button
              key={name}
              look="secondary"
              size="small"
              onClick={() => change({ interest: t(`niches.form.example.${name}`) })}
            >
              {t(`niches.form.example.${name}`)}
            </Button>
          ))}
        </div>
      </div>
      <Choice
        label={t('niches.form.style')}
        name="style"
        value={form.style}
        onChange={(style) => change({ style })}
        options={styles.map((style) => ({
          value: style,
          title: t(`niches.form.styles.${style}`),
        }))}
      />
      <More label={t('niches.form.more')}>
        <div className="flex flex-col gap-5">
          <p className="text-muted">{t('niches.form.moreText')}</p>
          <div className="grid grid-cols-2 gap-4">
            {text('audience', t('niches.form.audience'), t('niches.form.audienceEx'))}
            {text('skills', t('niches.form.skills'), t('niches.form.skillsEx'))}
            {text('timePerWeek', t('niches.form.time'), t('niches.form.timeEx'))}
            {text('budget', t('niches.form.budget'), t('niches.form.budgetEx'))}
            <TextField
              required
              pattern="[A-Za-z\-]{2,10}"
              label={t('niches.form.language')}
              help={t('library.languageHelp')}
              value={form.language}
              onChange={(event) => change({ language: event.target.value })}
            />
            <TextField
              pattern="[A-Za-z]{2}"
              maxLength={2}
              label={t('niches.form.region')}
              help={t('library.regionHelp')}
              placeholder="PK"
              value={form.region}
              onChange={(event) => change({ region: event.target.value })}
            />
          </div>
          <TextArea
            rows={2}
            label={t('niches.form.avoid')}
            placeholder={t('niches.form.avoidEx')}
            value={form.avoid}
            onChange={(event) => change({ avoid: event.target.value })}
          />
          <Choice
            label={t('niches.form.depth')}
            name="depth"
            value={form.depth}
            onChange={(depth) => change({ depth })}
            options={(['quick', 'normal', 'deep'] as const).map((depth) => ({
              value: depth,
              title: t(`niches.form.depths.${depth}`),
              text: t(`niches.form.depthText.${depth}`),
            }))}
          />
        </div>
      </More>
      {create.isError && <ErrorText error={create.error} />}
      <div className="flex gap-3">
        <Button type="submit" disabled={create.isPending || !form.interest.trim()}>
          {t('niches.form.start')}
        </Button>
        {onCancel && (
          <Button look="quiet" onClick={onCancel}>
            {t('data.cancel')}
          </Button>
        )}
      </div>
    </form>
  )
}
