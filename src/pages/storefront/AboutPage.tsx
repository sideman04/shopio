import { Link } from 'react-router-dom'
import { Trans, useTranslation } from 'react-i18next'
import { ArrowRight, Heart, PackageCheck, Search, Store, Users } from 'lucide-react'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Button } from '@/components/ui/Button'
import { SmartImage } from '@/components/ui/SmartImage'
import { SectionHeading } from '@/components/common/SectionHeading'
import { PHOTOS, imgWide } from '@/content/images'

const VALUES = [
  { icon: Store, title: 'valueStoresTitle', description: 'valueStoresDescription' },
  { icon: Search, title: 'valueExploreTitle', description: 'valueExploreDescription' },
  { icon: Heart, title: 'valueFavouritesTitle', description: 'valueFavouritesDescription' },
  { icon: PackageCheck, title: 'valueOrdersTitle', description: 'valueOrdersDescription' },
] as const

/** About page: the RAGIZE story and marketplace values. */
export default function AboutPage() {
  const { t } = useTranslation()

  return (
    <div className="pb-16">
      <div className="border-b border-ink-200 bg-sand-50">
        <div className="container-page py-6 sm:py-8">
          <Breadcrumbs items={[{ label: t('nav.about') }]} />
          <div className="mt-4 grid items-center gap-8 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">{t('about.storyEyebrow')}</p>
              <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-4xl">
                {t('about.heroTitle')}
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink-600">
                {t('about.heroDescription')}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button to="/shop" size="lg">
                  {t('about.shopMarketplace')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button to="/sell" variant="outline" size="lg">
                  {t('home.startSelling')}
                </Button>
              </div>
            </div>
            <SmartImage
              src={imgWide(PHOTOS.furniture[2], 1000)}
              alt=""
              wrapperClassName="aspect-[4/3]"
              fallbackLabel="RAGIZE"
            />
          </div>
        </div>
      </div>

      <section className="container-page pt-10 sm:pt-12" aria-label={t('about.insideAria')}>
        <SectionHeading
          eyebrow={t('about.insideEyebrow')}
          title={t('about.insideTitle')}
        />
        <ul className="grid gap-6 sm:grid-cols-2">
          {VALUES.map((value) => (
            <li key={value.title} className="flex gap-4 border-t border-ink-200 py-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-ink">
                <value.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-ink">{t(`about.${value.title}`)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-500">{t(`about.${value.description}`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="container-page pt-10 sm:pt-12">
        <div className="grid items-center gap-6 border-y border-ink-200 py-7 sm:py-9 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">{t('home.sellerEyebrow')}</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              {t('home.sellerTitle')}
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-600">
              {t('about.sellerParagraph')}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button to="/sell" size="lg">
                <Store className="h-4 w-4" />
                {t('home.startSelling')}
              </Button>
              <Button to="/contact" variant="outline" size="lg">
                <Users className="h-4 w-4" />
                {t('about.talkToTeam')}
              </Button>
            </div>
          </div>
          <p className="text-sm text-ink-600">
            <Trans
              i18nKey="about.questions"
              components={{
                faq: <Link to="/faq" className="font-medium text-ink underline-offset-2 hover:underline" />,
                contact: <Link to="/contact" className="font-medium text-ink underline-offset-2 hover:underline" />,
              }}
            />
          </p>
        </div>
      </section>
    </div>
  )
}
