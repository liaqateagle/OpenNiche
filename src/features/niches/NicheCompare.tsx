import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAnalyticsOn, useKnownRows } from '../../app/hooks'
import { Card, List } from '../../components/ui'
import { Evidence } from '../../components/VideoTable'
import type { VideoRow } from '../../core/filters'
import type { Niche, Project } from '../../core/records'
import { NicheEstimates, rowsForEstimate } from './Estimates'

/** Two or three niches side by side. Without Analytics there is no score. */
export function NicheCompare({
  niches,
  projectRows,
}: {
  niches: Niche[]
  project: Project
  projectRows: VideoRow[]
}) {
  const { t } = useTranslation()
  const analytics = useAnalyticsOn()
  const { rows } = useKnownRows([...new Set(niches.flatMap((niche) => niche.evidence))])
  const lines: [string, (niche: Niche) => ReactNode][] = [
    [t('niches.description'), (niche) => niche.description],
    [t('niches.audience'), (niche) => niche.audience],
    [t('niches.fit'), (niche) => niche.reason],
    [t('niches.formats'), (niche) => <List items={niche.details.formats} />],
    [t('niches.risks'), (niche) => <List items={niche.details.risks} />],
    [t('common.notes'), (niche) => niche.notes],
    [t('common.evidence'), (niche) => <Evidence ids={niche.evidence} rows={rows} />],
  ]
  return (
    <div className="flex flex-col gap-4">
      <Card title={t('niches.compare')}>
        <div className="overflow-x-auto">
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr>
                <td className="w-32" />
                {niches.map((niche) => (
                  <th key={niche.id} scope="col" className="px-3 py-2 text-start font-semibold">
                    {niche.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map(([title, show]) => (
                <tr key={title} className="border-line border-t align-top">
                  <th scope="row" className="text-muted py-3 pe-3 text-start font-normal">
                    {title}
                  </th>
                  {niches.map((niche) => (
                    <td key={niche.id} className="px-3 py-3">
                      {show(niche)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      {analytics && (
        <NicheEstimates
          niches={niches.map((niche) => ({
            name: niche.name,
            rows: rowsForEstimate(niche.evidence, projectRows),
          }))}
        />
      )}
    </div>
  )
}
