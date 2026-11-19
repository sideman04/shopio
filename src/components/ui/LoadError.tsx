import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'

export function LoadError({
  title,
  message,
  onRetry,
  className,
}: {
  title: string
  message: string
  onRetry: () => void
  className?: string
}) {
  const { t } = useTranslation()

  return (
    <div className={className}>
      <Alert tone="danger" title={title}>
        <p>{message}</p>
        <Button type="button" size="sm" variant="outline" className="mt-3" onClick={onRetry}>
          {t('common.actions.tryAgain')}
        </Button>
      </Alert>
    </div>
  )
}
