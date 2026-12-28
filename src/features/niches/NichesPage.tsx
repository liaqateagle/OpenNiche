import { FolderInput, Lightbulb, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useFormat, useMyNiche, useRecords } from '../../app/hooks'
import { useAction } from '../../app/queries'
import { PageHeader } from '../../components/PageHeader'
import { ErrorState, ErrorText, Loading } from '../../components/states'
import { Button } from '../../components/ui'
import { backend, BackendError } from '../../core/backend'
import { readProjectFile } from '../../core/export'
import { StartForm } from './StartForm'

export function NichesPage() {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const { niche: mine } = useMyNiche()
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
  if (projects.isPending) return <Loading />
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
            <Button
              look={mine ? 'secondary' : 'primary'}
              icon={Plus}
              onClick={() => setAdding(true)}
            >
              {t('niches.new')}
            </Button>
          )
        }
      />
      {(first || adding) && <StartForm {...(!first && { onCancel: () => setAdding(false) })} />}
      {mine && !adding && (
        <section className="bg-niche text-on-niche mb-8 flex flex-wrap items-center gap-5 rounded-2xl p-6">
          <div className="min-w-60 flex-1">
            <p className="text-sm font-medium">{t('niches.mine')}</p>
            <h2 className="text-2xl font-semibold">
              <Link to={`/niches/${mine.id}`} className="hover:underline">
                {mine.name}
              </Link>
            </h2>
            <p>{mine.description}</p>
          </div>
          <Button
            look="secondary"
            icon={Lightbulb}
            onClick={() => void navigate('/topics/find', { state: { niche: mine.id } })}
          >
            {t('niches.findTopics')}
          </Button>
        </section>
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
