import { useTranslation } from 'react-i18next'
import { Select } from '@/components/ui/Input'
import type { SortKey } from '@/types'

export const SORT_OPTIONS: Array<{ labelKey: string; value: SortKey }> = [
  { labelKey: 'popularity', value: 'popularity' },
  { labelKey: 'newest', value: 'newest' },
  { labelKey: 'priceAsc', value: 'price-asc' },
  { labelKey: 'priceDesc', value: 'price-desc' },
  { labelKey: 'rating', value: 'rating' },
  { labelKey: 'nameAsc', value: 'name-asc' },
]

interface SortDropdownProps {
  value: SortKey
  onChange: (value: SortKey) => void
  className?: string
  /** Renders inline (grid header) or as a bare select for toolbars. */
  hideLabel?: boolean
}

/** Sort control shared by the shop, category and search pages. */
export function SortDropdown({ value, onChange, className, hideLabel }: SortDropdownProps) {
  const { t } = useTranslation()

  return (
    <Select
      className={className}
      label={hideLabel ? undefined : t('sort.label')}
      aria-label={t('sort.aria')}
      value={value}
      options={SORT_OPTIONS.map(({ labelKey, value }) => ({ label: t(`sort.${labelKey}`), value }))}
      onChange={(event) => onChange(event.target.value as SortKey)}
    />
  )
}
