import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CacheStore } from '../src/types.js'

const TTL_MS = 1000
const ENVELOPE = { cached: true, value: { id: 1 } }

export function runStoreContract(name: string, createStore: () => CacheStore): void {
  describe(`CacheStore contract: ${name}`, () => {
    let store: CacheStore

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      store = createStore()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('returns undefined for a missing key', async () => {
      expect(await store.get('missing')).toBeUndefined()
    })

    it('returns what was set', async () => {
      await store.set('key', ENVELOPE)
      expect(await store.get('key')).toEqual(ENVELOPE)
    })

    it('delete removes the key', async () => {
      await store.set('key', ENVELOPE)
      await store.delete('key')
      expect(await store.get('key')).toBeUndefined()
    })

    it('expires entries after ttl', async () => {
      await store.set('key', ENVELOPE, TTL_MS)
      vi.setSystemTime(Date.now() + TTL_MS + 1)
      expect(await store.get('key')).toBeUndefined()
    })

    it('keeps entries without ttl', async () => {
      await store.set('key', ENVELOPE)
      vi.setSystemTime(Date.now() + TTL_MS * 1000)
      expect(await store.get('key')).toEqual(ENVELOPE)
    })
  })
}
