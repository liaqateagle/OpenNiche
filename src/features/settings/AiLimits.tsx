import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAction } from '../../app/queries'
import { ErrorText, SuccessText } from '../../components/states'
import { Button, Card, More, TextField } from '../../components/ui'
import { backend, type Settings } from '../../core/backend'

export function AiLimits({ settings }: { settings: Settings }) {
  const { t } = useTranslation()
  const [timeout, setTimeout] = useState(settings.ai_timeout)
  const [answer, setAnswer] = useState(settings.ai_answer_limit)
  const save = useAction(async () => {
    await backend.setSetting('ai_timeout', String(Number(timeout)))
    await backend.setSetting('ai_answer_limit', String(Number(answer)))
  })
  return (
    <More label={t('aiLimits.title')}>
      <Card title={t('aiLimits.title')}>
        <form
          className="flex flex-col gap-4"
          onChange={() => save.reset()}
          onSubmit={(event) => {
            event.preventDefault()
            save.mutate()
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <TextField
              type="number"
              required
              min={1}
              max={60}
              label={t('aiLimits.timeout')}
              hint={t('aiLimits.timeoutHint')}
              value={timeout}
              onChange={(event) => setTimeout(event.target.value)}
            />
            <TextField
              type="number"
              required
              min={0}
              max={128000}
              label={t('aiLimits.answer')}
              hint={t('aiLimits.answerHint')}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
            />
          </div>
          {save.isError && <ErrorText error={save.error} />}
          {save.isSuccess && <SuccessText>{t('settings.saved')}</SuccessText>}
          <Button type="submit" className="self-start" disabled={save.isPending}>
            {t('settings.save')}
          </Button>
        </form>
      </Card>
    </More>
  )
}
