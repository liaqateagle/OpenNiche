import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { PageHeader, SectionIcon, Steps, type Section } from '../../components/PageHeader'
import { Card } from '../../components/ui'
import en from '../../locales/en.json'

const pages = [
  ['niches', 'niche', '/niches'],
  ['topics', 'idea', '/topics'],
  ['search', 'search', '/library/search'],
  ['saved', 'saved', '/library/saved'],
  ['channels', 'channel', '/channels'],
  ['planner', 'plan', '/planner'],
] as const satisfies readonly (readonly [string, Section, string])[]

const wordKeys = Object.keys(en.help.word) as (keyof typeof en.help.word)[]
const questionKeys = Object.keys(en.help.question) as (keyof typeof en.help.question)[]

export function HelpPage() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader section="help" title={t('help.title')} intro={t('help.intro')} />
      <div className="flex flex-col gap-6">
        <section>
          <h2 className="mb-3 text-xl font-semibold">{t('help.start')}</h2>
          <Steps steps={[t('help.step1'), t('help.step2'), t('help.step3'), t('help.step4')]} />
        </section>
        <Card title={t('help.pages')}>
          <ul className="flex flex-col gap-5">
            {pages.map(([key, section, to]) => (
              <li key={key} className="flex items-start gap-4">
                <SectionIcon section={section} size="small" />
                <div>
                  <Link to={to} className="font-semibold hover:underline">
                    {t(`nav.${key}`)}
                  </Link>
                  <p className="text-muted">{t(`help.page.${key}`)}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t('help.words')} intro={t('help.wordsIntro')}>
          <dl className="grid grid-cols-[10rem_1fr] gap-x-6 gap-y-3">
            {wordKeys.map((key) => (
              <div key={key} className="contents">
                <dt className="font-semibold">{t(`help.wordName.${key}`)}</dt>
                <dd>{t(`help.word.${key}`)}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title={t('help.questions')}>
          <div className="flex flex-col">
            {questionKeys.map((key) => (
              <details key={key} className="border-line border-b py-3 last:border-0">
                <summary className="font-medium">{t(`help.question.${key}`)}</summary>
                <p className="text-muted mt-2 max-w-3xl">{t(`help.answer.${key}`)}</p>
              </details>
            ))}
          </div>
        </Card>
      </div>
    </>
  )
}
