import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CacheStore } from '../src/types.js'

const ENVELOPE = { cached: true, value: { id: 1 } }

export type ContractClock = {
  ttlMs: number
  install(): void
  uninstall(): void
  advancePastTtl(): Promise<void>
}

const FAKE_TTL_MS = 1000

export const fakeClock: ContractClock = {
  ttlMs: FAKE_TTL_MS,
  install: () => vi.useFakeTimers({ toFake: ['Date'] }),
  uninstall: () => vi.useRealTimers(),
  advancePastTtl: async () => {
    vi.setSystemTime(Date.now() + FAKE_TTL_MS + 1)
  },
}

const REAL_TTL_MS = 50
const REAL_TTL_MARGIN_MS = 30

export const realClock: ContractClock = {
  ttlMs: REAL_TTL_MS,
  install: () => {},
  uninstall: () => {},
  advancePastTtl: () =>
    new Promise((resolve) => setTimeout(resolve, REAL_TTL_MS + REAL_TTL_MARGIN_MS)),
}

export function runStoreContract(
  name: string,
  createStore: () => CacheStore,
  clock: ContractClock = fakeClock,
): void {
  describe(`CacheStore contract: ${name}`, () => {
    let store: CacheStore

    beforeEach(() => {
      clock.install()
      store = createStore()
    })

    afterEach(() => {
      clock.uninstall()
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
      await store.set('key', ENVELOPE, clock.ttlMs)
      await clock.advancePastTtl()
      expect(await store.get('key')).toBeUndefined()
    })

    it('keeps entries without ttl', async () => {
      await store.set('key', ENVELOPE)
      await clock.advancePastTtl()
      expect(await store.get('key')).toEqual(ENVELOPE)
    })
  })
}
