import { ArrowRight, Check, LoaderCircle, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useAi, useJob } from '../../app/hooks'
import { useAction, useQuota, useSettings } from '../../app/queries'
import { ErrorText } from '../../components/states'
import { Button, Choice, More, TextArea, TextField } from '../../components/ui'
import { createProject, findMyNiches, readOwnChannel, type FlowStep } from '../../core/flow'
import { depths, styles, type Depth } from '../../core/records'
import { AiGate } from '../ai/AiGate'

/** One question and one button. The app does the rest and shows what it is doing. */
export function StartForm({ onCancel }: { onCancel?: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const settings = useSettings().data
  const quota = useQuota().data
  const [kind, setKind] = useState<'new' | 'channel'>('new')
  const [step, setStep] = useState<FlowStep | null>(null)
  /** The research that was started, to go on by hand after a problem. */
  const [started, setStarted] = useState<number | null>(null)
  const [form, setForm] = useState({
    interest: '',
    channel: '',
    audience: '',
    language: settings?.content_language || 'en',
    region: settings?.region ?? '',
    style: 'either' as (typeof styles)[number],
    budget: '',
    skills: '',
    timePerWeek: '',
    avoid: '',
    depth: 'normal' as Depth,
  })
  const ai = useAi(form.language)
  const change = (part: Partial<typeof form>) => setForm({ ...form, ...part })
  const { interest, channel, ...rest } = form
  const text = (kind === 'new' ? interest : channel).trim()

  const run = useJob(async (_: void, { signal }) => {
    setStarted(null)
    const options = { signal, onStep: setStep }
    const from =
      kind === 'new'
        ? { name: interest, goal: interest }
        : await readOwnChannel(channel.trim(), ai, options)
    const project = await createProject({ ...rest, ...from })
    setStarted(project.id)
    await findMyNiches(project, ai, options)
    return project.id
  })
  const byHand = useAction(async () => {
    const project = await createProject({ ...rest, name: interest, goal: interest })
    return project.id
  })
  const open = (id: number) => void navigate(`/niches/research/${id}`)

  if (run.isPending) {
    return <Working step={step} channel={kind === 'channel'} onStop={run.stop} />
  }
  const field = (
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
        if (text && ai.ready && ai.noticeSeen) run.mutate(undefined, { onSuccess: open })
      }}
    >
      <Choice
        label={t('start.who')}
        name="kind"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'new', title: t('start.new'), text: t('start.newText') },
          { value: 'channel', title: t('start.channel'), text: t('start.channelText') },
        ]}
      />
      {kind === 'new' ? (
        <div>
          <TextField
            required
            className="text-lg"
            maxLength={200}
            label={t('niches.form.interest')}
            placeholder={t('niches.form.example.a')}
            value={interest}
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
      ) : (
        <TextField
          required
          className="text-lg"
          label={t('start.link')}
          placeholder={t('channels.openHint')}
          value={channel}
          onChange={(event) => change({ channel: event.target.value })}
        />
      )}
      <More label={t('niches.form.more')}>
        <div className="flex flex-col gap-5">
          <p className="text-muted">{t('niches.form.moreText')}</p>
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
          <div className="grid grid-cols-2 gap-4">
            {field('audience', t('niches.form.audience'), t('niches.form.audienceEx'))}
            {field('skills', t('niches.form.skills'), t('niches.form.skillsEx'))}
            {field('timePerWeek', t('niches.form.time'), t('niches.form.timeEx'))}
            {field('budget', t('niches.form.budget'), t('niches.form.budgetEx'))}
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
          {kind === 'new' && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                look="secondary"
                size="small"
                disabled={!text || byHand.isPending}
                onClick={() => byHand.mutate(undefined, { onSuccess: open })}
              >
                {t('start.byHand')}
              </Button>
              <p className="text-muted text-sm">{t('start.byHandText')}</p>
            </div>
          )}
        </div>
      </More>
      {byHand.isError && <ErrorText error={byHand.error} />}
      {run.isError && (
        <div className="border-danger flex flex-col items-start gap-3 rounded-2xl border p-5">
          <ErrorText error={run.error} />
          {started !== null && (
            <Button look="secondary" size="small" onClick={() => open(started)}>
              {t('start.goOn')}
            </Button>
          )}
        </div>
      )}
      <AiGate>
        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" icon={Sparkles} disabled={!text} className="text-lg">
            {t('start.go')}
          </Button>
          {onCancel && (
            <Button look="quiet" onClick={onCancel}>
              {t('data.cancel')}
            </Button>
          )}
          {quota && (
            <p className="text-muted text-sm">
              {t('start.cost', {
                count: depths[form.depth],
                left: Math.max(0, quota.searchLimit - quota.searches),
              })}
            </p>
          )}
        </div>
      </AiGate>
    </form>
  )
}

const order = ['channel', 'thinking', 'searching', 'sorting'] as const

/** Shows the steps, so that waiting feels like progress. */
function Working({
  step,
  channel,
  onStop,
}: {
  step: FlowStep | null
  channel: boolean
  onStop: () => void
}) {
  const { t } = useTranslation()
  const steps = order.filter((name) => channel || name !== 'channel')
  const now = steps.indexOf(step?.step ?? steps[0] ?? 'thinking')
  return (
    <section
      aria-label={t('start.working')}
      className="border-line bg-surface shadow-lift flex flex-col gap-6 rounded-2xl border p-8"
    >
      <h2 className="text-2xl font-semibold">{t('start.working')}</h2>
      <div role="status">
        <ol className="flex flex-col gap-4">
          {steps.map((name, index) => (
            <li key={name} className="flex items-center gap-4">
              <span
                className={`grid size-9 shrink-0 place-items-center rounded-full ${
                  index < now
                    ? 'bg-accent text-on-accent'
                    : index === now
                      ? 'bg-idea text-on-idea'
                      : 'bg-hover text-muted'
                }`}
              >
                {index < now ? (
                  <Check aria-hidden className="size-5" />
                ) : index === now ? (
                  <LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin" />
                ) : (
                  <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
                )}
              </span>
              <span className={index === now ? 'text-lg font-semibold' : 'text-muted'}>
                {t(`start.step.${name}`)}
                {index === now && step?.step === 'searching' && (
                  <span className="text-muted font-normal">
                    {' '}
                    {t('start.searchOf', { number: step.done + 1, total: step.total })}
                  </span>
                )}
                {index === now && step?.step === 'sorting' && (
                  <span className="text-muted font-normal">
                    {' '}
                    {t('library.found', { count: step.videos })}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-muted">{t('start.wait')}</p>
      <Button look="secondary" size="small" className="self-start" onClick={onStop}>
        {t('job.stop')}
      </Button>
    </section>
  )
}
