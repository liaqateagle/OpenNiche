import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAi, useJob } from '../../app/hooks'
import { useSettings } from '../../app/queries'
import { JobStatus } from '../../components/JobStatus'
import { Button, TextField } from '../../components/ui'
import { VideoList } from '../../components/VideoList'
import { languageName } from '../../core/ai/prompt'
import { translateSearch } from '../../core/ai/tasks'
import { backend } from '../../core/backend'
import { toRows } from '../../core/filters'
import { AiButton } from '../ai/AiGate'

const isCode = (text: string) => /^[a-z]{2,3}(-[a-z]{2,8})?$/i.test(text.trim())

export function LanguageTab() {
  const { t, i18n } = useTranslation()
  const { languages } = useAi()
  const settings = useSettings().data
  const [first, setFirst] = useState(languages.content)
  const [second, setSecond] = useState(settings?.content_language === 'ur' ? 'en' : 'ur')
  const [subject, setSubject] = useState('')
  const [translated, setTranslated] = useState('')

  const translate = useJob(async (_: void, options) => {
    const result = await translateSearch(subject.trim(), second.trim(), i18n.language, options)
    setTranslated(result.text)
    return result
  })
  const compare = useJob(async (_: void, options) => {
    const search = async (query: string, language: string) => {
      const filters = { pages: 1, language: language.trim() }
      const found = await backend.search({ query: query.trim(), filters, refresh: false }, options)
      return { language: language.trim(), rows: toRows(found.videos, found.channels) }
    }
    return [await search(subject, first), await search(translated, second)]
  })
  const ready = subject.trim() !== '' && isCode(first) && isCode(second)
  return (
    <div className="flex flex-col gap-5">
      <div className="grid max-w-3xl grid-cols-2 gap-4">
        <TextField
          className="col-span-2"
          maxLength={200}
          label={t('topics.subject')}
          placeholder={t('library.placeholder')}
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        />
        <TextField
          label={t('topics.firstLanguage')}
          help={t('library.languageHelp')}
          value={first}
          onChange={(event) => setFirst(event.target.value)}
        />
        <TextField
          label={t('topics.secondLanguage')}
          help={t('library.languageHelp')}
          value={second}
          onChange={(event) => setSecond(event.target.value)}
        />
      </div>
      <AiButton job={translate} onRun={() => translate.mutate()} disabled={!ready}>
        {t('topics.translate')}
      </AiButton>
      <TextField
        className="max-w-3xl"
        dir="auto"
        maxLength={200}
        label={t('topics.translated')}
        hint={[t('topics.checkIt'), translate.data?.note].filter(Boolean).join(' ')}
        value={translated}
        onChange={(event) => setTranslated(event.target.value)}
      />
      {!compare.isPending && (
        <div className="flex items-center gap-4">
          <Button disabled={!ready || !translated.trim()} onClick={() => compare.mutate()}>
            {t('topics.compareBoth')}
          </Button>
          <p className="text-muted text-sm">{t('topics.bothCost')}</p>
        </div>
      )}
      <JobStatus job={compare} />
      {compare.data && (
        <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
          {compare.data.map(({ language, rows }, index) => (
            <section key={index}>
              <h2 className="mb-3 font-semibold">
                {languageName(language)}: {t('library.found', { count: rows.length })}
              </h2>
              <VideoList rows={rows} />
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
