import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFormat } from '../../app/hooks'
import { Card, Info, List, TextField } from '../../components/ui'
import {
  equalWeights,
  MIN_NICHE_VIDEOS,
  money,
  nicheReport,
  nicheScore,
  parts,
  risingPhrases,
} from '../../core/analytics'
import type { VideoRow } from '../../core/filters'

/** Parts of a niche side by side, with weights that the user can change. */
export function NicheEstimates({ niches }: { niches: { name: string; rows: VideoRow[] }[] }) {
  const { t } = useTranslation()
  const format = useFormat()
  const [weights, setWeights] = useState(equalWeights)
  const [now] = useState(() => new Date())
  const reports = niches.map(({ name, rows }) => ({ name, report: nicheReport(rows, now) }))
  return (
    <Card title={t('estimate.title')}>
      <p className="text-muted mb-4">{t('estimate.text')}</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-line border-b">
              <td />
              {reports.map(({ name }) => (
                <th key={name} scope="col" className="px-3 py-2 text-start font-medium">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {parts.map((part) => (
              <tr key={part} className="border-line border-b align-top">
                <th scope="row" className="py-2 pe-3 text-start font-medium">
                  {t(`estimate.part.${part}`)}
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={5}
                    aria-label={t('estimate.weight', { part: t(`estimate.part.${part}`) })}
                    className="accent-accent mt-1 block w-28"
                    value={weights[part]}
                    onChange={(event) =>
                      setWeights({ ...weights, [part]: Number(event.target.value) })
                    }
                  />
                </th>
                {reports.map(({ name, report }) => {
                  const value = report.values[part]
                  return (
                    <td key={name} className="px-3 py-2">
                      {value === null ? (
                        <span className="text-muted">{t('estimate.none')}</span>
                      ) : (
                        <>
                          <span className="font-medium tabular-nums">{report.points[part]}</span>
                          <span className="text-muted block">
                            {t(`estimate.value.${part}`, {
                              value:
                                part === 'demand'
                                  ? format.compact(value)
                                  : format.number(Math.round(value * 100)),
                            })}
                          </span>
                        </>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
            <tr className="align-top">
              <th scope="row" className="py-2 pe-3 text-start font-semibold">
                {t('estimate.score')}
              </th>
              {reports.map(({ name, report }) => (
                <td key={name} className="px-3 py-2">
                  <span className="font-semibold tabular-nums">
                    {nicheScore(report, weights) ?? t('estimate.none')}
                  </span>
                  <span className="text-muted block">
                    {t('estimate.sample', { count: report.sample })}
                  </span>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="mt-4">
        <Info label={t('estimate.how')}>{t('estimate.info')}</Info>
      </div>
    </Card>
  )
}

/** The videos of a niche, or of its whole research when too few are linked. */
export function rowsForEstimate(evidence: readonly string[], project: readonly VideoRow[]) {
  const linked = project.filter(({ video }) => evidence.includes(video.id))
  return linked.length >= MIN_NICHE_VIDEOS ? linked : [...project]
}

export function Phrases({ rows }: { rows: VideoRow[] }) {
  const { t } = useTranslation()
  const format = useFormat()
  const [now] = useState(() => new Date())
  const phrases = risingPhrases(rows, now)
  if (phrases.length === 0) return null
  return (
    <details>
      <summary className="text-accent cursor-pointer">{t('estimate.phrases')}</summary>
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-muted text-sm">
          {t('estimate.phrasesText')} {t('estimate.text')}
        </p>
        <List
          items={phrases.map(({ phrase, viewsPerDay, channels }) =>
            t('estimate.phrase', { phrase, value: format.compact(viewsPerDay), channels }),
          )}
        />
      </div>
    </details>
  )
}

export function MoneyEstimate() {
  const { t } = useTranslation()
  const format = useFormat()
  const [values, setValues] = useState({
    views: '5000',
    perMonth: '4',
    careful: '0.5',
    middle: '2',
    hopeful: '5',
    costVideo: '0',
    costMonth: '0',
  })
  const number = (name: keyof typeof values) => Math.max(0, Number(values[name]) || 0)
  const results = money({
    viewsPerVideo: number('views'),
    videosPerMonth: number('perMonth'),
    rpm: [number('careful'), number('middle'), number('hopeful')],
    costPerVideo: number('costVideo'),
    costPerMonth: number('costMonth'),
  })
  const field = (name: keyof typeof values, label: string) => (
    <TextField
      type="number"
      min={0}
      step="any"
      label={label}
      value={values[name]}
      onChange={(event) => setValues({ ...values, [name]: event.target.value })}
    />
  )
  const cases = ['careful', 'middle', 'hopeful'] as const
  return (
    <Card title={t('estimate.money')}>
      <p className="text-muted mb-4">{t('estimate.moneyText')}</p>
      <div className="grid grid-cols-4 gap-4">
        {field('views', t('estimate.views'))}
        {field('perMonth', t('estimate.perMonth'))}
        {field('costVideo', t('estimate.costVideo'))}
        {field('costMonth', t('estimate.costMonth'))}
      </div>
      <table className="mt-5 w-full border-collapse text-sm">
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className="py-2 text-start font-medium">
              {t('estimate.rpm')}
            </th>
            {cases.map((name) => (
              <th key={name} scope="col" className="px-3 py-2">
                {field(name, t(`estimate.${name}`))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['income', 'profit', 'breakEven'] as const).map((row) => (
            <tr key={row} className="border-line border-b">
              <th scope="row" className="py-2 text-start font-medium">
                {t(`estimate.${row}`)}
              </th>
              {results.map((result, index) => (
                <td key={index} className="px-3 py-2 tabular-nums">
                  {result[row] === null ? '–' : format.number(Math.round(result[row]))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
