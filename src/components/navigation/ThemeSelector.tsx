import { Monitor, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dropdown, type DropdownItem } from '@/components/ui/Dropdown'
import { useTheme, type ThemePreference } from '@/context/ThemeContext'

const OPTIONS: Array<{ value: ThemePreference; icon: typeof Sun }> = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
]

interface ThemeSelectorProps {
  showLabel?: boolean
  align?: 'left' | 'right'
}

export function ThemeSelector({ showLabel = false, align = 'right' }: ThemeSelectorProps) {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const ActiveIcon = OPTIONS.find((option) => option.value === theme)?.icon ?? Sun

  const items: DropdownItem[] = OPTIONS.map(({ value, icon: Icon }) => ({
    label:
      theme === value
        ? t('theme.currentOption', { theme: t(`theme.${value}`) })
        : t(`theme.${value}`),
    icon: <Icon className="h-4 w-4" aria-hidden="true" />,
    onClick: () => setTheme(value),
  }))

  return (
    <Dropdown
      label={t('theme.selectTheme')}
      align={align}
      menuClassName="w-48"
      trigger={
        <button
          type="button"
          aria-label={t('theme.selectTheme')}
          className="inline-flex h-10 items-center gap-2 rounded-lg px-2 text-ink transition hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
        >
          <ActiveIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
          {showLabel && <span className="text-sm font-medium">{t(`theme.${theme}`)}</span>}
        </button>
      }
      items={items}
    />
  )
}
