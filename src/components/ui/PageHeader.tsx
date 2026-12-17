import { cn } from '@/lib/utils'

interface PageHeaderProps {
  title: string
  description?: string
  breadcrumbs?: React.ReactNode
  actions?: React.ReactNode
  className?: string
  /** `storefront` adds vertical rhythm; `dashboard` is compact. */
  variant?: 'storefront' | 'dashboard'
}

/** Consistent page title block used by every page. */
export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
  className,
  variant = 'dashboard',
}: PageHeaderProps) {
  if (variant === 'storefront') {
    return (
      <div className={cn('border-b border-ink-200 bg-sand-50', className)}>
        <div className="container-page py-6 sm:py-7">
          {breadcrumbs && <div className="mb-3">{breadcrumbs}</div>}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-[28px]">{title}</h1>
              {description && <p className="mt-1.5 max-w-2xl text-sm text-ink-600">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-3 sm:gap-4', className)}>
      <div className="min-w-0 flex-1">
        {breadcrumbs && <div className="mb-2">{breadcrumbs}</div>}
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-ink-500">{description}</p>}
      </div>
      {/* Actions wrap below the title on phones instead of squeezing it. */}
      {actions && <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">{actions}</div>}
    </div>
  )
}
