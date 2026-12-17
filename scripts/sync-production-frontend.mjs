if (process.env.SKIP_PRODUCTION_SYNC === 'true') {
  console.info('Skipped production frontend synchronization.')
  process.exit(0)
}

import { access, copyFile, cp, rm } from 'node:fs/promises'
import { constants } from 'node:fs'

const buildOutput = new URL('../dist/', import.meta.url)
const productionOutput = new URL('../production/frontend-dist/', import.meta.url)

await access(new URL('index.html', buildOutput), constants.R_OK)
await copyFile(new URL('../deployment/frontend.htaccess', import.meta.url), new URL('.htaccess', buildOutput))
await rm(productionOutput, { recursive: true, force: true })
await cp(buildOutput, productionOutput, { recursive: true })

console.info('Synchronized dist/ to production/frontend-dist/.')
