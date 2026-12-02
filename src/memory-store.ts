import type { CacheStore } from './types.js'

const DEFAULT_MAX_ENTRIES = 1000

export type MemoryStoreOptions = {
  maxEntries?: number
}

export type MemoryStore = CacheStore & {
  get(key: string): unknown
  set(key: string, value: unknown, ttl?: number): void
  delete(key: string): void
  clear(): void
  readonly size: number
}

type Entry = {
  value: unknown
  expiresAt: number | undefined
}

export function memoryStore(options: MemoryStoreOptions = {}): MemoryStore {
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES
  assertValidMaxEntries(maxEntries)
  const entries = new Map<string, Entry>()

  return {
    get(key) {
      const entry = entries.get(key)
      if (entry === undefined) return undefined
      if (isExpired(entry)) {
        entries.delete(key)
        return undefined
      }
      markAsRecentlyUsed(entries, key, entry)
      return structuredClone(entry.value)
    },

    set(key, value, ttl) {
      entries.delete(key)
      entries.set(key, { value: structuredClone(value), expiresAt: expiryFor(ttl) })
      evictOldestBeyond(entries, maxEntries)
    },

    delete(key) {
      entries.delete(key)
    },

    clear() {
      entries.clear()
    },

    get size() {
      return entries.size
    },
  }
}

function assertValidMaxEntries(maxEntries: number): void {
  if (!Number.isInteger(maxEntries) || maxEntries < 1) {
    throw new TypeError(`memoryStore: maxEntries must be a positive integer, got ${maxEntries}`)
  }
}

function expiryFor(ttl: number | undefined): number | undefined {
  return ttl === undefined ? undefined : Date.now() + ttl
}

function isExpired(entry: Entry): boolean {
  return entry.expiresAt !== undefined && Date.now() > entry.expiresAt
}

function markAsRecentlyUsed(entries: Map<string, Entry>, key: string, entry: Entry): void {
  entries.delete(key)
  entries.set(key, entry)
}

function evictOldestBeyond(entries: Map<string, Entry>, maxEntries: number): void {
  while (entries.size > maxEntries) {
    const oldestKey = entries.keys().next().value as string
    entries.delete(oldestKey)
  }
}
