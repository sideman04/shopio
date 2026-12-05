import { access, cp, rm } from 'node:fs/promises'
import { constants } from 'node:fs'

const buildOutput = new URL('../dist/', import.meta.url)
const productionOutput = new URL('../production/frontend-dist/', import.meta.url)

await access(new URL('index.html', buildOutput), constants.R_OK)
await rm(productionOutput, { recursive: true, force: true })
await cp(buildOutput, productionOutput, { recursive: true })

console.info('Synchronized dist/ to production/frontend-dist/.')
