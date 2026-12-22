import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import type { Product } from '@/types'
import { useCatalogStore } from '@/context/catalogStore'
import { usePeopleStore } from '@/context/peopleStore'
import { generalFaqs, sellerFaqs } from '@/content/marketing'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://ragize.com').replace(/\/+$/, '')
const DEFAULT_DESCRIPTION =
  "Shop electronics, fashion, furniture, home appliances and more on RAGIZE. Discover trusted Tanzanian sellers, compare products and shop online."
const FILTER_QUERY_PARAMS = new Set([
  'brand',
  'category',
  'color',
  'in_stock',
  'inStock',
  'max_price',
  'maxPrice',
  'min_price',
  'minPrice',
  'min_rating',
  'minRating',
  'page',
  'q',
  'rating_min',
  'sort',
])

const STATIC_PAGES: Record<string, { title: string; description: string }> = {
  '/': {
    title: "RAGIZE | Tanzania's Online Marketplace",
    description: DEFAULT_DESCRIPTION,
  },
  '/shop': {
    title: 'Shop Products | RAGIZE',
    description: 'Shop furniture, electronics, fashion and home essentials from Tanzanian sellers on RAGIZE.',
  },
  '/categories': {
    title: 'Shop by Category | RAGIZE',
    description: 'Browse furniture, fashion, electronics and home categories across the RAGIZE marketplace.',
  },
  '/about': {
    title: 'About RAGIZE | Tanzania Marketplace',
    description: 'Learn about RAGIZE, an online marketplace connecting shoppers with independent sellers across Tanzania.',
  },
  '/contact': {
    title: 'Contact RAGIZE',
    description: 'Contact RAGIZE for help with marketplace orders, delivery, returns or selling.',
  },
  '/faq': {
    title: 'RAGIZE FAQ | Shopping, Delivery and Returns',
    description: 'Find answers about shopping, payments, delivery, returns and selling on the RAGIZE marketplace.',
  },
  '/shipping-returns': {
    title: 'Shipping and Returns | RAGIZE',
    description: 'Read the RAGIZE shipping and returns information.',
  },
  '/privacy-policy': {
    title: 'Privacy Policy | RAGIZE',
    description: 'Read how RAGIZE handles personal information.',
  },
  '/cookie-policy': {
    title: 'Cookie Policy | RAGIZE',
    description: 'Read how RAGIZE uses strictly necessary, functional, analytics and personalization cookies.',
  },
  '/terms': {
    title: 'Terms and Conditions | RAGIZE',
    description: 'Review the terms for using RAGIZE.',
  },
  '/sell': {
    title: 'Become a Seller on RAGIZE | Tanzania Marketplace',
    description: 'Open a seller store on RAGIZE. List products, manage orders and inventory, and reach shoppers across Tanzania.',
  },
  '/become-a-seller': {
    title: 'Become a Seller on RAGIZE | Tanzania Marketplace',
    description: 'Open a seller store on RAGIZE. List products, manage orders and inventory, and reach shoppers across Tanzania.',
  },
}

function setMeta(name: string, content: string, attribute: 'name' | 'property' = 'name') {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${name}"]`)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, name)
    document.head.append(element)
  }
  element.content = content
}

function setCanonical(url: string) {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!element) {
    element = document.createElement('link')
    element.rel = 'canonical'
    document.head.append(element)
  }
  element.href = url
}

function decodePathSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

function absoluteImageUrl(image: string | null | undefined): string | undefined {
  if (!image) return undefined
  try {
    return new URL(image, `${SITE_URL}/`).href
  } catch {
    return undefined
  }
}

function cleanDescription(description: string | null | undefined, fallback: string) {
  const plainText = (description ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return (plainText || fallback).slice(0, 160)
}

function productSchema(product: Product) {
  const offers = product.variants
    .filter((variant) => variant.isActive && Number.isFinite(variant.price) && variant.price >= 0)
    .map((variant) => ({
      '@type': 'Offer',
      priceCurrency: product.currency,
      price: variant.price,
      availability: variant.stock > 0
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      itemCondition: product.conditionType === 'used'
        ? 'https://schema.org/UsedCondition'
        : product.conditionType === 'refurbished'
          ? 'https://schema.org/RefurbishedCondition'
          : 'https://schema.org/NewCondition',
      url: `${SITE_URL}/product/${encodeURIComponent(product.slug)}`,
      seller: product.sellerName ? { '@type': 'Organization', name: product.sellerName } : undefined,
    }))
  const images = product.images
    .map((image) => absoluteImageUrl(image.imageUrl))
    .filter((image): image is string => Boolean(image))

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: cleanDescription(product.description ?? product.shortDescription, product.name),
    sku: product.variants.find((variant) => variant.isDefault)?.sku ?? product.sku ?? undefined,
    image: images.length ? images : absoluteImageUrl(product.primaryImage),
    brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
    offers: offers.length ? (offers.length === 1 ? offers[0] : offers) : undefined,
  }
}

function homeSchema() {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: 'RAGIZE',
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/icons/icon-512x512.png?v=20261122`,
      description: DEFAULT_DESCRIPTION,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: 'RAGIZE',
      url: `${SITE_URL}/`,
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ]
}

function faqSchema() {
  const entities = [...generalFaqs, ...sellerFaqs]
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entities.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  }
}

function breadcrumbSchema(path: string, currentLabel?: string) {
  const labels: Record<string, string> = {
    '/shop': 'Shop',
    '/categories': 'Categories',
    '/about': 'About RAGIZE',
    '/contact': 'Contact RAGIZE',
    '/faq': 'FAQ',
    '/shipping-returns': 'Shipping and Returns',
    '/privacy-policy': 'Privacy Policy',
    '/cookie-policy': 'Cookie Policy',
    '/terms': 'Terms and Conditions',
    '/sell': 'Sell on RAGIZE',
    '/become-a-seller': 'Become a Seller',
  }
  const label = currentLabel ?? labels[path]
  if (!label) return undefined
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'RAGIZE',
        item: `${SITE_URL}/`,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: label,
        item: `${SITE_URL}${path}`,
      },
    ],
  }
}

function storeSchema(store: { storeName: string; storeDescription: string | null; storeSlug: string; logoUrl: string | null }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'OnlineStore',
    name: store.storeName,
    description: cleanDescription(store.storeDescription, `Shop products from ${store.storeName} on RAGIZE.`),
    url: `${SITE_URL}/store/${encodeURIComponent(store.storeSlug)}`,
    logo: absoluteImageUrl(store.logoUrl),
    parentOrganization: { '@id': `${SITE_URL}/#organization` },
  }
}

function upsertJsonLd(data: unknown) {
  let script = document.head.querySelector<HTMLScriptElement>('#ragize-seo-jsonld')
  if (!data) {
    script?.remove()
    return
  }
  if (!script) {
    script = document.createElement('script')
    script.id = 'ragize-seo-jsonld'
    script.type = 'application/ld+json'
    document.head.append(script)
  }
  script.textContent = JSON.stringify(data).replace(/</g, '\\u003c')
}

export function RouteSeo() {
  const location = useLocation()
  const siteName = usePlatformSettingsStore((state) => state.settings.general.siteName)
  const productSlug = location.pathname.match(/^\/product\/([^/]+)\/?$/)?.[1]
  const categorySlug = location.pathname.match(/^\/categories\/([^/]+)\/?$/)?.[1]
  const storeSlug = location.pathname.match(/^\/store\/([^/]+)\/?$/)?.[1]
  const product = useCatalogStore((state) =>
    productSlug ? state.products.find((item) => item.slug === decodePathSegment(productSlug)) : undefined,
  )
  const category = useCatalogStore((state) =>
    categorySlug ? state.categories.find((item) => item.slug === decodePathSegment(categorySlug)) : undefined,
  )
  const store = usePeopleStore((state) =>
    storeSlug ? state.sellers.find((item) => item.storeSlug === decodePathSegment(storeSlug)) : undefined,
  )

  useEffect(() => {
    document.documentElement.dataset.routeSeoManaged = 'true'
    const path = location.pathname.replace(/\/+$/, '') || '/'
    const normalizedPath = path
    const productPage = Boolean(productSlug)
    const categoryPage = Boolean(categorySlug)
    const storePage = Boolean(storeSlug)
    const page = STATIC_PAGES[normalizedPath]
    const queryParams = new URLSearchParams(location.search)
    const isFilteredListing = [...queryParams.keys()].some((key) => FILTER_QUERY_PARAMS.has(key)) &&
      (normalizedPath === '/shop' || normalizedPath === '/categories' || categoryPage || storePage)
    const isProductIndexable = Boolean(product && product.status === 'active')
    const isCategoryIndexable = Boolean(
      category && category.status === 'active' && (category.productCount ?? 0) > 0,
    )
    const isStoreIndexable = Boolean(
      store && store.status === 'active' && store.verificationStatus === 'approved',
    )
    const indexable = page !== undefined || (productPage && isProductIndexable) ||
      (categoryPage && isCategoryIndexable) || (storePage && isStoreIndexable)

    const title = productPage && product
        ? `${product.name} | ${siteName}`
      : categoryPage && category
          ? `${category.name} Products | ${siteName}`
        : storePage && store
            ? `${store.storeName} | ${siteName}`
            : (page?.title ?? 'RAGIZE | Online Marketplace').replace(/RAGIZE/g, siteName)
    const description = productPage && product
      ? cleanDescription(product.shortDescription ?? product.description, `Shop ${product.name} on RAGIZE.`)
      : categoryPage && category
        ? cleanDescription(category.description, `Browse ${category.name} products on RAGIZE.`)
        : storePage && store
          ? cleanDescription(store.storeDescription, `Browse products from ${store.storeName} on RAGIZE.`)
          : page?.description ?? DEFAULT_DESCRIPTION
    const canonicalPath = normalizedPath === '/sell' ? '/become-a-seller' : normalizedPath
    const canonical = `${SITE_URL}${canonicalPath === '/' ? '/' : canonicalPath}`
    const image = product
      ? absoluteImageUrl(product.images.find((item) => item.isPrimary)?.imageUrl ?? product.primaryImage)
      : store
        ? absoluteImageUrl(store.logoUrl ?? store.bannerUrl)
        : undefined
    const shouldIndex = indexable && !isFilteredListing
    const robots = shouldIndex ? 'index,follow' : 'noindex,follow'
    const structuredData = productPage && isProductIndexable && product
      ? productSchema(product)
      : normalizedPath === '/'
        ? homeSchema()
        : normalizedPath === '/faq'
          ? [faqSchema(), breadcrumbSchema(normalizedPath)]
          : storePage && isStoreIndexable && store
            ? [storeSchema(store), breadcrumbSchema(normalizedPath, store.storeName)]
            : categoryPage && category
              ? breadcrumbSchema(normalizedPath, category.name)
              : breadcrumbSchema(normalizedPath)

    document.title = title
    setMeta('description', description)
    setMeta('robots', robots)
    setCanonical(canonical)
    setMeta('og:title', title, 'property')
    setMeta('og:description', description, 'property')
    setMeta('og:type', productPage ? 'product' : 'website', 'property')
    setMeta('og:url', canonical, 'property')
    setMeta('og:site_name', siteName, 'property')
    setMeta('og:image', image ?? `${SITE_URL}/icons/icon-512x512.png?v=20261122`, 'property')
    setMeta('og:image:alt', product?.name ?? store?.storeName ?? 'RAGIZE marketplace', 'property')
    setMeta('twitter:card', image ? 'summary_large_image' : 'summary')
    setMeta('twitter:title', title)
    setMeta('twitter:description', description)
    setMeta('twitter:image', image ?? `${SITE_URL}/icons/icon-512x512.png?v=20261122`)
    upsertJsonLd(structuredData)
  }, [category, categorySlug, location.pathname, location.search, product, productSlug, siteName, store, storeSlug])

  return null
}
