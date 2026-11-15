interface DemoRecord {
  key: string
  value: unknown
}

interface PendingWrite {
  key: string
  value?: unknown
  deleted?: boolean
}

const DATABASE_NAME = 'shopio-demo'
const STORE_NAME = 'records'
const records = new Map<string, unknown>()
const pendingWrites = new Map<string, PendingWrite>()

let databasePromise: Promise<IDBDatabase> | null = null
let initialization: Promise<void> | null = null
let lastFlush: Promise<void> = Promise.resolve()
let flushScheduled = false

function openDatabase(): Promise<IDBDatabase> {
  if (!('indexedDB' in window)) {
    return Promise.reject(new Error('IndexedDB is unavailable; demo data cannot be stored.'))
  }

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE_NAME, 1)

    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'key' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open demo storage.'))
    request.onblocked = () => reject(new Error('Demo storage is blocked by another open database.'))
  })
}

function migrateAndLoad(database: IDBDatabase, keys: readonly string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const request = store.getAll()
    const loaded: DemoRecord[] = []
    const migratedKeys: string[] = []

    request.onsuccess = () => {
      const existing = new Set((request.result as DemoRecord[]).map((record) => record.key))
      loaded.push(...(request.result as DemoRecord[]))

      try {
        keys.forEach((key) => {
          const legacyValue = window.localStorage.getItem(key)
          if (legacyValue === null) return

          migratedKeys.push(key)
          if (existing.has(key)) return

          const record = { key, value: JSON.parse(legacyValue) as unknown }
          store.put(record)
          loaded.push(record)
        })
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    }

    transaction.oncomplete = () => {
      records.clear()
      loaded.forEach((record) => records.set(record.key, record.value))
      migratedKeys.forEach((key) => {
        try {
          window.localStorage.removeItem(key)
        } catch (error) {
          console.warn('[RAGIZE demo] Legacy storage cleanup failed:', error)
        }
      })
      resolve()
    }
    transaction.onerror = () => reject(transaction.error ?? new Error('Could not load demo data.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Demo data migration was aborted.'))
  })
}

export function initializeDemoStorage(keys: readonly string[]): Promise<void> {
  if (!initialization) {
    databasePromise = openDatabase()
    initialization = databasePromise.then((database) => migrateAndLoad(database, keys)).catch((error) => {
      initialization = null
      databasePromise = null
      throw error
    })
  }
  return initialization
}

export function getDemoRecord<T>(key: string, fallback: T): T {
  return (records.has(key) ? records.get(key) : fallback) as T
}

export function setDemoRecord(key: string, value: unknown): void {
  records.set(key, value)
  scheduleWrite({ key, value })
}

export function removeDemoRecord(key: string): void {
  records.delete(key)
  scheduleWrite({ key, deleted: true })
}

export function flushDemoStorage(): Promise<void> {
  return persistPendingWrites()
}

function scheduleWrite(write: PendingWrite): void {
  if (!databasePromise) throw new Error('Demo storage must be initialized before it can be changed.')
  pendingWrites.set(write.key, write)
  if (flushScheduled) return

  flushScheduled = true
  queueMicrotask(() => {
    flushScheduled = false
    void persistPendingWrites().catch(() => undefined)
  })
}

function persistPendingWrites(): Promise<void> {
  if (pendingWrites.size === 0) return lastFlush

  const writes = Array.from(pendingWrites.values())
  pendingWrites.clear()
  lastFlush = lastFlush
    .catch(() => undefined)
    .then(() => databasePromise)
    .then((database) => {
      if (!database) throw new Error('Demo storage must be initialized before it can be saved.')
      return new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite')
        const store = transaction.objectStore(STORE_NAME)
        writes.forEach((entry) => {
          if (entry.deleted) store.delete(entry.key)
          else store.put({ key: entry.key, value: entry.value })
        })
        transaction.oncomplete = () => resolve()
        transaction.onerror = () =>
          reject(transaction.error ?? new Error('Could not save demo data to IndexedDB.'))
        transaction.onabort = () =>
          reject(transaction.error ?? new Error('Saving demo data was aborted.'))
      })
    })
    .catch((error: unknown) => {
      console.error('[RAGIZE demo] IndexedDB persistence failed:', error)
      throw error
    })
  void lastFlush.catch(() => undefined)
  return lastFlush
}
