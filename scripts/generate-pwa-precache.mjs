import { readFile, writeFile } from 'node:fs/promises'

const buildDirectory = new URL('../dist/', import.meta.url)
const viteManifestPath = new URL('.vite/manifest.json', buildDirectory)
const precacheManifestPath = new URL('precache-manifest.json', buildDirectory)

const manifestText = await readFile(viteManifestPath, 'utf8')
const manifest = JSON.parse(manifestText)
if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
  throw new Error('Vite did not produce a valid build manifest.')
}

const assets = new Set()
for (const entry of Object.values(manifest)) {
  if (!entry || typeof entry !== 'object') continue
  for (const file of [entry.file, ...(Array.isArray(entry.css) ? entry.css : [])]) {
    if (typeof file === 'string' && /^assets\/.+\.(?:js|css)$/.test(file)) {
      assets.add(`/${file}`)
    }
  }
}

if (assets.size === 0) {
  throw new Error('No JavaScript or CSS bundles were found to precache.')
}

await writeFile(
  precacheManifestPath,
  `${JSON.stringify({ assets: [...assets].sort() }, null, 2)}\n`,
)

console.info(`Generated PWA precache manifest for ${assets.size} JavaScript/CSS assets.`)
