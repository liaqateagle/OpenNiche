import { AudioLines, Captions, Clapperboard, ExternalLink, Scissors } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAction } from '../../app/queries'
import { PageHeader } from '../../components/PageHeader'
import { ErrorText } from '../../components/states'
import { Button } from '../../components/ui'
import { backend, type ToolId } from '../../core/backend'

/** In the order a creator needs them, after the plan is ready. */
const tools = [
  { id: 'musatts', name: 'Musa TTS', icon: AudioLines, look: 'bg-plan text-on-plan' },
  { id: 'vidoptimus', name: 'Vid Optimus', icon: Clapperboard, look: 'bg-idea text-on-idea' },
  { id: 'clipsonic', name: 'ClipSonic', icon: Scissors, look: 'bg-channel text-on-channel' },
  { id: 'scribeforge', name: 'ScribeForge', icon: Captions, look: 'bg-search text-on-search' },
] as const satisfies readonly { id: ToolId; [other: string]: unknown }[]

/**
 * Other apps by the maker of OpenNiche. Nothing is loaded from their websites:
 * a page opens in the browser only when the user presses its button.
 */
export function ToolsPage() {
  const { t } = useTranslation()
  const open = useAction((id: ToolId) => backend.openLink(`tool_${id}`))
  return (
    <>
      <PageHeader section="tools" title={t('nav.tools')} intro={t('tools.intro')} />
      {open.isError && <ErrorText error={open.error} />}
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(20rem,1fr))] gap-5">
        {tools.map(({ id, name, icon: Icon, look }) => (
          <li
            key={id}
            className="border-line bg-surface shadow-lift flex flex-col items-start gap-3 rounded-2xl border p-6"
          >
            <div className="flex items-center gap-3">
              <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${look}`}>
                <Icon aria-hidden className="size-6" />
              </span>
              <div>
                <p className="text-muted text-sm">{t(`tools.when.${id}`)}</p>
                <h2 className="text-lg font-semibold">{name}</h2>
              </div>
            </div>
            <p>{t(`tools.text.${id}`)}</p>
            <p className="text-muted text-sm">{t(`tools.cost.${id}`)}</p>
            <Button
              className="mt-auto"
              look="secondary"
              icon={ExternalLink}
              aria-label={`${t('tools.open')}: ${name}`}
              onClick={() => open.mutate(id)}
            >
              {t('tools.open')}
            </Button>
          </li>
        ))}
      </ul>
      <p className="text-muted mt-6 max-w-3xl">{t('tools.note')}</p>
    </>
  )
}
