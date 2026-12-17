import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { loadEnv } from 'vite'

const root = process.cwd()
const env = loadEnv('production', root, 'VITE_')
const siteUrl = new URL(env.VITE_SITE_URL || 'https://ragize.com')
if (siteUrl.protocol !== 'https:' || siteUrl.pathname !== '/') {
  throw new Error('VITE_SITE_URL must be an HTTPS origin without a path.')
}

const apiBaseUrl = new URL(env.VITE_API_BASE_URL || '/api/v1', `${siteUrl.origin}/`)
apiBaseUrl.pathname = apiBaseUrl.pathname.replace(/\/+$/, '')
const distDir = resolve(root, 'dist')
const shell = await readFile(resolve(distDir, 'index.html'), 'utf8')
const description = 'Shop electronics, fashion, furniture, home appliances and more on RAGIZE. Discover trusted Tanzanian sellers, compare products and shop online.'
const publicPages = [
  { path: '/', title: "RAGIZE | Tanzania's Online Marketplace", description, heading: "RAGIZE is Tanzania's online marketplace", content: '<p>Shop electronics, fashion, furniture, home appliances and more. Discover trusted Tanzanian sellers, compare products and shop online.</p>' },
  { path: '/shop', title: 'Shop Products | RAGIZE', description: 'Shop furniture, electronics, fashion and home essentials from Tanzanian sellers on RAGIZE.', heading: 'Shop products', content: '<p>Explore products from sellers across Tanzania.</p>' },
  { path: '/categories', title: 'Shop by Category | RAGIZE', description: 'Browse furniture, fashion, electronics and home categories across the RAGIZE marketplace.', heading: 'Shop by category', content: '<p>Browse marketplace categories and discover products from Tanzanian sellers.</p>' },
  { path: '/about', title: 'About RAGIZE | Tanzania Marketplace', description: 'Learn about RAGIZE, an online marketplace connecting shoppers with independent sellers across Tanzania.', heading: 'About RAGIZE', content: '<p>RAGIZE connects shoppers with independent sellers across Tanzania.</p>' },
  { path: '/contact', title: 'Contact RAGIZE', description: 'Contact RAGIZE for help with marketplace orders, delivery, returns or selling.', heading: 'Contact RAGIZE', content: '<p>For marketplace support, contact <a href="mailto:support@ragize.com">support@ragize.com</a>.</p>' },
  { path: '/faq', title: 'RAGIZE FAQ | Shopping, Delivery and Returns', description: 'Find answers about shopping, payments, delivery, returns and selling on the RAGIZE marketplace.', heading: 'Frequently asked questions', content: '<p>Find help with shopping, payments, delivery, returns and selling on RAGIZE.</p>' },
  { path: '/become-a-seller', title: 'Become a Seller on RAGIZE | Tanzania Marketplace', description: 'Open a seller store on RAGIZE. List products, manage orders and inventory, and reach shoppers across Tanzania.', heading: 'Open a seller store on RAGIZE', content: '<p>List products, manage orders and inventory, and reach shoppers across Tanzania.</p><p><a href="/seller/register">Start selling</a></p>' },
  { path: '/shipping-returns', title: 'Shipping and Returns | RAGIZE', description: 'Read the RAGIZE shipping and returns information.', heading: 'Shipping and returns', content: '<p>Read the RAGIZE shipping and returns information.</p>' },
  { path: '/privacy-policy', title: 'Privacy Policy | RAGIZE', description: 'Read how RAGIZE handles personal information.', heading: 'Privacy policy', content: '<p>Read how RAGIZE handles personal information.</p>' },
  {
    path: '/cookie-policy',
    title: 'Cookie Policy | RAGIZE',
    description: 'Read how RAGIZE uses strictly necessary, functional, analytics and personalization cookies.',
    heading: 'Cookie policy',
    content: `
      <p>Cookies are small files saved by your browser. RAGIZE uses strictly necessary cookies to provide core marketplace features. Optional cookies can help remember preferences, improve our service and measure marketing, but remain off unless you choose to enable them.</p>
      <h2>Cookie categories</h2>
      <h3>Strictly necessary cookies</h3>
      <p>These support sign-in sessions, shopping cart and checkout functionality, fraud prevention and essential security. They are always active because the service cannot work safely without them.</p>
      <h3>Functional cookies</h3>
      <p>These remember choices such as language and shopping preferences so your experience is more convenient.</p>
      <h3>Analytics cookies</h3>
      <p>These help us understand visits and measure site performance. Analytics tools are not loaded unless you allow this category.</p>
      <h3>Personalization cookies</h3>
      <p>These remember permitted shopping interests and support relevant product recommendations. No advertising networks are used.</p>
      <h2>Manage your choices</h2>
      <p>Your optional cookie choices are saved in this browser and can be changed at any time. You can also use your browser settings to remove or block cookies. Blocking necessary cookies may prevent some parts of RAGIZE from working correctly.</p>
    `,
  },
  { path: '/terms', title: 'Terms and Conditions | RAGIZE', description: 'Review the terms for using RAGIZE.', heading: 'Terms and conditions', content: '<p>Review the terms for using RAGIZE.</p>' },
]

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function cleanText(value, fallback) {
  const text = String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  return (text || fallback).slice(0, 160)
}

function imageUrl(value) {
  if (!value) return undefined
  try {
    return new URL(value, `${siteUrl.origin}/`).href
  } catch {
    return undefined
  }
}

function updateMeta(html, attribute, key, content) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const tagPattern = new RegExp(`<meta\\b(?=[^>]*\\b${attribute}=["']${escapedKey}["'])[^>]*>`, 'i')
  const value = escapeHtml(content)
  if (tagPattern.test(html)) {
    return html.replace(tagPattern, (tag) => {
      const contentPattern = /\bcontent=(['"])[\s\S]*?\1/i
      return contentPattern.test(tag)
        ? tag.replace(contentPattern, `content="${value}"`)
        : tag.replace(/\s*\/?\s*>$/, ` content="${value}">`)
    })
  }
  return html.replace('</head>', `    <meta ${attribute}="${escapeHtml(key)}" content="${value}" />\n  </head>`)
}

function makeHtml(page) {
  const canonical = `${siteUrl.origin}${page.path}`
  const jsonLd = page.jsonLd ? JSON.stringify(page.jsonLd).replace(/</g, '\\u003c') : undefined
  let html = shell.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(page.title)}</title>`)
  html = updateMeta(html, 'name', 'description', page.description)
  html = updateMeta(html, 'name', 'robots', page.indexable === false ? 'noindex,follow' : 'index,follow')
  html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?\s*>/i, `<link rel="canonical" href="${escapeHtml(canonical)}" />`)
  html = updateMeta(html, 'property', 'og:title', page.title)
  html = updateMeta(html, 'property', 'og:description', page.description)
  html = updateMeta(html, 'property', 'og:url', canonical)
  html = updateMeta(html, 'property', 'og:type', page.ogType || 'website')
  html = updateMeta(html, 'property', 'og:site_name', 'RAGIZE')
  html = updateMeta(html, 'property', 'og:image', page.image || `${siteUrl.origin}/icons/icon-512x512.png?v=20261122`)
  html = updateMeta(html, 'name', 'twitter:card', page.image ? 'summary_large_image' : 'summary')
  html = updateMeta(html, 'name', 'twitter:title', page.title)
  html = updateMeta(html, 'name', 'twitter:description', page.description)
  html = updateMeta(html, 'name', 'twitter:image', page.image || `${siteUrl.origin}/icons/icon-512x512.png?v=20261122`)
  if (jsonLd) {
    const script = `<script id="ragize-seo-jsonld" type="application/ld+json">${jsonLd}</script>`
    html = html.replace(/<script id="ragize-seo-jsonld"[\s\S]*?<\/script>/i, script)
  }
  const nav = '<nav aria-label="RAGIZE public pages"><a href="/shop">Shop products</a><a href="/categories">Categories</a><a href="/become-a-seller">Become a seller</a><a href="/about">About us</a><a href="/contact">Contact us</a><a href="/faq">FAQs</a></nav>'
  const body = `<main><h1>${escapeHtml(page.heading)}</h1>${page.content || ''}${nav}</main>`
  return html.replace('<div id="root"></div>', `<div id="root">${body}</div>`)
}

async function getApiData(path, query = {}) {
  const url = new URL(`${apiBaseUrl.href.replace(/\/$/, '')}/${path}`)
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value))
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`Catalog API returned HTTP ${response.status}: ${url.pathname}`)
  const payload = await response.json()
  if (!payload || payload.success !== true || !('data' in payload)) {
    throw new Error(`Catalog API returned an invalid response: ${url.pathname}`)
  }
  return payload
}

function breadcrumbJsonLd(path, label) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'RAGIZE', item: `${siteUrl.origin}/` },
      { '@type': 'ListItem', position: 2, name: label, item: `${siteUrl.origin}${path}` },
    ],
  }
}

function pageDirectory(path) {
  return resolve(distDir, ...path.split('/').filter(Boolean), 'index.html')
}

async function writePage(page) {
  const outputPath = page.path === '/' ? resolve(distDir, 'index.html') : pageDirectory(page.path)
  await mkdir(resolve(outputPath, '..'), { recursive: true })
  await writeFile(outputPath, makeHtml(page), 'utf8')
}

let categories = []
let products = []
let stores = []
try {
  const [categoryPayload, firstProducts] = await Promise.all([
    getApiData('categories'),
    getApiData('products', { page: 1, per_page: 60 }),
  ])
  if (!Array.isArray(categoryPayload.data) || !Array.isArray(firstProducts.data)) {
    throw new Error('Catalog API response did not contain category and product lists.')
  }
  categories = categoryPayload.data.filter((category) => category.status === 'active' && category.slug)
  products = [...firstProducts.data]
  const totalPages = Number(firstProducts.meta?.pagination?.total_pages ?? 1)
  if (!Number.isInteger(totalPages) || totalPages < 1) throw new Error('Catalog API returned invalid product pagination metadata.')
  for (let page = 2; page <= totalPages; page += 1) {
    const response = await getApiData('products', { page, per_page: 60 })
    if (!Array.isArray(response.data)) throw new Error(`Catalog API returned an invalid product list for page ${page}.`)
    products.push(...response.data)
  }

  const sellerSlugs = [...new Set(products.map((product) => product.sellerSlug).filter(Boolean))]
  const storeResults = await Promise.allSettled(sellerSlugs.map((slug) => getApiData(`stores/${encodeURIComponent(slug)}`)))
  stores = storeResults.flatMap((result) => {
    if (result.status !== 'fulfilled') return []
    const store = result.value.data
    return store?.status === 'active' && store?.verificationStatus === 'approved' ? [store] : []
  })
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error)
  console.warn(`Catalog SEO snapshots unavailable; generating configured public pages only. ${detail}`)
}

const categoryPaths = categories
  .filter((category) => products.some((product) => product.categorySlug === category.slug))
  .map((category) => `/categories/${encodeURIComponent(category.slug)}`)
const productPaths = products
  .filter((product) => typeof product.slug === 'string' && product.slug.length > 0)
  .map((product) => `/product/${encodeURIComponent(product.slug)}`)
const storePaths = stores.map((store) => `/store/${encodeURIComponent(store.storeSlug)}`)

const populatedCategories = categories.filter((category) => categoryPaths.includes(`/categories/${encodeURIComponent(category.slug)}`))
const categoryLinks = populatedCategories
  .map((category) => `<li><a href="/categories/${encodeURIComponent(category.slug)}">${escapeHtml(category.name)}</a></li>`)
  .join('')
const featuredProducts = products.slice(0, 30)
const productLinks = featuredProducts
  .map((product) => `<li><a href="/product/${encodeURIComponent(product.slug)}">${escapeHtml(product.name)}</a></li>`)
  .join('')

for (const page of publicPages) {
  const content = page.path === '/'
    ? `${page.content}<h2>Shop by category</h2><ul>${categoryLinks}</ul><h2>Featured products</h2><ul>${productLinks}</ul>`
    : page.path === '/shop'
      ? `${page.content}<ul>${productLinks}</ul>`
      : page.path === '/categories'
        ? `${page.content}<ul>${categoryLinks}</ul>`
        : page.content
  const jsonLd = page.path === '/'
    ? [
        { '@context': 'https://schema.org', '@type': 'Organization', '@id': `${siteUrl.origin}/#organization`, name: 'RAGIZE', url: `${siteUrl.origin}/`, logo: `${siteUrl.origin}/icons/icon-512x512.png?v=20261122`, description },
        { '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${siteUrl.origin}/#website`, name: 'RAGIZE', url: `${siteUrl.origin}/`, publisher: { '@id': `${siteUrl.origin}/#organization` } },
      ]
    : page.path === '/faq'
      ? breadcrumbJsonLd(page.path, 'Frequently asked questions')
      : breadcrumbJsonLd(page.path, page.heading)
  await writePage({ ...page, content, jsonLd })
}

for (const category of categories) {
  if (!categoryPaths.includes(`/categories/${encodeURIComponent(category.slug)}`)) continue
  const path = `/categories/${encodeURIComponent(category.slug)}`
  const relatedProducts = products.filter((product) => product.categorySlug === category.slug)
  const links = relatedProducts.map((product) => `<li><a href="/product/${encodeURIComponent(product.slug)}">${escapeHtml(product.name)}</a></li>`).join('')
  await writePage({
    path,
    title: `${category.name} Products | RAGIZE`,
    description: cleanText(category.description, `Browse ${category.name} products on RAGIZE.`),
    heading: category.name,
    content: `${category.description ? `<p>${escapeHtml(category.description)}</p>` : ''}<nav aria-label="Breadcrumb"><a href="/">RAGIZE</a> &gt; <a href="/categories">Categories</a> &gt; ${escapeHtml(category.name)}</nav><ul>${links}</ul>`,
    image: imageUrl(category.imageUrl),
    jsonLd: breadcrumbJsonLd(path, category.name),
  })
}

for (const product of products) {
  const path = `/product/${encodeURIComponent(product.slug)}`
  const name = product.name
  const productDescription = cleanText(product.shortDescription, `Shop ${name} on RAGIZE.`)
  const hasPublicPrice = product.minPrice !== null && product.minPrice !== undefined && Number.isFinite(Number(product.minPrice)) && Number(product.minPrice) >= 0
  const offers = hasPublicPrice
      ? [{
          '@type': 'Offer',
          priceCurrency: product.currency || 'TZS',
          price: Number(product.minPrice),
          availability: Number(product.availableStock) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          url: `${siteUrl.origin}${path}`,
          seller: product.sellerName ? { '@type': 'Organization', name: product.sellerName } : undefined,
        }]
      : []
  const image = imageUrl(product.primaryImage)
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description: productDescription,
    image: image ? [image] : undefined,
    sku: product.sku || undefined,
    brand: product.brand ? { '@type': 'Brand', name: product.brand } : undefined,
    offers: offers.length === 1 ? offers[0] : offers.length > 1 ? offers : undefined,
  }
  const categoryLink = product.categorySlug ? `<a href="/categories/${encodeURIComponent(product.categorySlug)}">${escapeHtml(product.categoryName || 'Browse category')}</a>` : ''
  const storeLink = product.sellerSlug ? `<a href="/store/${encodeURIComponent(product.sellerSlug)}">${escapeHtml(product.sellerName || 'View seller store')}</a>` : ''
  const price = hasPublicPrice ? `<p>${escapeHtml(product.currency || 'TZS')} ${escapeHtml(product.minPrice)}</p>` : ''
  await writePage({
    path,
    title: `${name} | RAGIZE`,
    description: productDescription,
    heading: name,
    content: `${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(name)}" width="640" height="480">` : ''}${price}<p>${escapeHtml(product.shortDescription || '')}</p>${product.brand ? `<p>Brand: ${escapeHtml(product.brand)}</p>` : ''}${product.sellerName ? `<p>Seller: ${storeLink}</p>` : ''}${categoryLink ? `<p>Category: ${categoryLink}</p>` : ''}<nav aria-label="Breadcrumb"><a href="/">RAGIZE</a> &gt; <a href="/shop">Shop products</a> &gt; ${escapeHtml(name)}</nav>`,
    image,
    ogType: 'product',
    jsonLd: schema,
  })
}

for (const store of stores) {
  const path = `/store/${encodeURIComponent(store.storeSlug)}`
  const storeProducts = products.filter((product) => product.sellerSlug === store.storeSlug)
  const productLinks = storeProducts.map((product) => `<li><a href="/product/${encodeURIComponent(product.slug)}">${escapeHtml(product.name)}</a></li>`).join('')
  const storeDescription = cleanText(store.storeDescription, `Browse products from ${store.storeName} on RAGIZE.`)
  await writePage({
    path,
    title: `${store.storeName} | RAGIZE`,
    description: storeDescription,
    heading: store.storeName,
    content: `${store.storeDescription ? `<p>${escapeHtml(store.storeDescription)}</p>` : ''}${store.businessCategory ? `<p>${escapeHtml(store.businessCategory)}</p>` : ''}<p>Seller on RAGIZE</p><nav aria-label="Breadcrumb"><a href="/">RAGIZE</a> &gt; <a href="/shop">Shop products</a> &gt; ${escapeHtml(store.storeName)}</nav><ul>${productLinks}</ul>`,
    image: imageUrl(store.logoUrl || store.bannerUrl),
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      name: store.storeName,
      description: storeDescription,
      url: `${siteUrl.origin}${path}`,
      logo: imageUrl(store.logoUrl) || undefined,
      parentOrganization: { '@id': `${siteUrl.origin}/#organization` },
    },
  })
}

const sitemapPaths = [...new Set([
  ...publicPages.map((page) => page.path),
  ...categoryPaths,
  ...productPaths,
  ...storePaths,
])]
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...sitemapPaths.map((path) => `  <url><loc>${siteUrl.origin}${path}</loc></url>`),
  '</urlset>',
  '',
].join('\n')
await writeFile(resolve(distDir, 'sitemap.xml'), sitemap, 'utf8')

const robotsPath = resolve(distDir, 'robots.txt')
let robots = await readFile(robotsPath, 'utf8')
robots = robots.replaceAll('https://ragize.com', siteUrl.origin)
if (!robots.includes(`Sitemap: ${siteUrl.origin}/sitemap.xml`)) {
  robots = `${robots.trim()}\n\nSitemap: ${siteUrl.origin}/sitemap.xml\n`
}
await writeFile(robotsPath, robots, 'utf8')
console.log(`Generated ${sitemapPaths.length} canonical sitemap URLs and ${sitemapPaths.length} SEO HTML routes.`)
