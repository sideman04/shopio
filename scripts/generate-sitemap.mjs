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
const outputPath = resolve(root, 'dist/sitemap.xml')
const staticSitemap = await readFile(resolve(root, 'public/sitemap.xml'), 'utf8')
const staticPaths = [...staticSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(([, location]) => new URL(location).pathname)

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

const catalogPaths = []

try {
  const [categoryResponse, firstProductPage] = await Promise.all([
    getApiData('categories'),
    getApiData('products', { page: 1, per_page: 60 }),
  ])

  if (!Array.isArray(categoryResponse.data) || !Array.isArray(firstProductPage.data)) {
    throw new Error('Catalog API response did not contain category and product lists.')
  }

  const productUrls = [...firstProductPage.data]
  const totalPages = Number(firstProductPage.meta?.pagination?.total_pages ?? 1)
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    throw new Error('Catalog API returned invalid product pagination metadata.')
  }

  for (let page = 2; page <= totalPages; page += 1) {
    const response = await getApiData('products', { page, per_page: 60 })
    if (!Array.isArray(response.data)) {
      throw new Error(`Catalog API returned an invalid product list for page ${page}.`)
    }
    productUrls.push(...response.data)
  }

  catalogPaths.push(
    ...categoryResponse.data
      .filter((category) =>
        category.status === 'active' &&
        typeof category.slug === 'string' &&
        category.slug.length > 0 &&
        Number(category.productCount) > 0,
      )
      .map((category) => `/categories/${encodeURIComponent(category.slug)}`),
    ...productUrls
      .filter((product) => typeof product.slug === 'string' && product.slug.length > 0)
      .map((product) => `/product/${encodeURIComponent(product.slug)}`),
    ...[...new Set(
      productUrls
        .map((product) => product.sellerSlug)
        .filter((slug) => typeof slug === 'string' && slug.length > 0),
    )].map((slug) => `/store/${encodeURIComponent(slug)}`),
  )
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error)
  console.warn(`Catalog sitemap data unavailable; using only configured public URLs. ${detail}`)
}

const paths = [...new Set([...staticPaths, ...catalogPaths])]
const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...paths.map((path) => `  <url><loc>${siteUrl.origin}${path}</loc></url>`),
  '</urlset>',
  '',
].join('\n')

await mkdir(resolve(root, 'dist'), { recursive: true })
for (const file of ['index.html', 'robots.txt']) {
  const filePath = resolve(root, `dist/${file}`)
  const content = await readFile(filePath, 'utf8')
  await writeFile(filePath, content.replaceAll('https://ragize.com', siteUrl.origin), 'utf8')
}
await writeFile(outputPath, xml, 'utf8')
console.log(`Generated ${outputPath} with ${paths.length} public URLs.`)
