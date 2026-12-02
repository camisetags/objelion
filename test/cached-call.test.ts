import { describe, expect, it, vi } from 'vitest'
import { createKeyBuilder } from '../src/cache-key.js'
import { createCacheController } from '../src/cached-call.js'
import { memoryStore } from '../src/memory-store.js'
import type { ResolvedOptions } from '../src/options.js'
import type { CacheStore } from '../src/types.js'

const TTL_MS = 60_000
const SUM_KEY = 'users:sum:[2,2]'

function setup(overrides: Partial<ResolvedOptions> = {}) {
  const store = memoryStore()
  const onError = vi.fn()
  const options: ResolvedOptions = {
    store,
    ttl: TTL_MS,
    enabled: true,
    onError,
    buildKey: createKeyBuilder('users'),
    selectedMethods: new Set(),
    ...overrides,
  }
  const controller = createCacheController(options)
  return { store, onError, controller, cachedCall: controller.call }
}

const flushBackgroundWork = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('createCacheController', () => {
  it('miss invokes the original and stores an envelope', async () => {
    const { store, cachedCall } = setup()
    const setSpy = vi.spyOn(store, 'set')
    const sum = vi.fn(() => 4)

    await expect(cachedCall('sum', [2, 2], sum)).resolves.toBe(4)

    expect(sum).toHaveBeenCalledOnce()
    expect(setSpy).toHaveBeenCalledWith(SUM_KEY, { cached: true, value: 4 }, TTL_MS)
  })

  it('hit returns the cached value without invoking', async () => {
    const { cachedCall } = setup()
    const sum = vi.fn(() => 4)

    await cachedCall('sum', [2, 2], sum)
    await expect(cachedCall('sum', [2, 2], sum)).resolves.toBe(4)

    expect(sum).toHaveBeenCalledOnce()
  })

  it.each([0, false, null, '', undefined])('caches the falsy result %j', async (result) => {
    const { cachedCall } = setup()
    const original = vi.fn(() => result)

    await cachedCall('read', [], original)
    await expect(cachedCall('read', [], original)).resolves.toBe(result)

    expect(original).toHaveBeenCalledOnce()
  })

  it('deduplicates concurrent identical calls', async () => {
    const { cachedCall } = setup()
    const slowSum = vi.fn(async () => 4)

    const results = await Promise.all(
      Array.from({ length: 5 }, () => cachedCall('sum', [2, 2], slowSum)),
    )

    expect(results).toEqual([4, 4, 4, 4, 4])
    expect(slowSum).toHaveBeenCalledOnce()
  })

  it('does not deduplicate different args', async () => {
    const { cachedCall } = setup()
    const sum = vi.fn(async () => 4)

    await Promise.all([cachedCall('sum', [2, 2], sum), cachedCall('sum', [3, 1], sum)])

    expect(sum).toHaveBeenCalledTimes(2)
  })

  it('original throws synchronously: rejects, stores nothing, next call invokes again', async () => {
    const { store, cachedCall } = setup()
    const failing = vi.fn(() => {
      throw new Error('boom')
    })

    await expect(cachedCall('sum', [2, 2], failing)).rejects.toThrow('boom')
    await flushBackgroundWork()
    expect(store.size).toBe(0)

    await expect(cachedCall('sum', [2, 2], failing)).rejects.toThrow('boom')
    expect(failing).toHaveBeenCalledTimes(2)
  })

  it('concurrent callers share the rejection; a later call re-invokes', async () => {
    const { cachedCall } = setup()
    const failing = vi.fn(async () => {
      throw new Error('boom')
    })

    const outcomes = await Promise.allSettled([
      cachedCall('sum', [2, 2], failing),
      cachedCall('sum', [2, 2], failing),
    ])
    expect(outcomes.map((outcome) => outcome.status)).toEqual(['rejected', 'rejected'])
    expect(failing).toHaveBeenCalledOnce()

    await expect(cachedCall('sum', [2, 2], failing)).rejects.toThrow('boom')
    expect(failing).toHaveBeenCalledTimes(2)
  })

  it('non-envelope data under the key is a miss and gets overwritten', async () => {
    const { store, cachedCall } = setup()
    store.set(SUM_KEY, '["old 0.x json"]')
    const sum = vi.fn(() => 4)

    await expect(cachedCall('sum', [2, 2], sum)).resolves.toBe(4)
    await flushBackgroundWork()

    expect(sum).toHaveBeenCalledOnce()
    expect(store.get(SUM_KEY)).toEqual({ cached: true, value: 4 })
  })

  it('store.get throws: treated as a miss and reported to onError', async () => {
    const failingStore: CacheStore = {
      get: () => {
        throw new Error('redis down')
      },
      set: () => undefined,
      delete: () => undefined,
    }
    const { onError, cachedCall } = setup({ store: failingStore })

    await expect(cachedCall('sum', [2, 2], () => 4)).resolves.toBe(4)

    expect(onError).toHaveBeenCalledWith(expect.any(Error), {
      kind: 'get',
      method: 'sum',
      key: SUM_KEY,
    })
  })

  it('store.set rejects: result still returned and reported to onError', async () => {
    const failingStore: CacheStore = {
      get: () => undefined,
      set: () => Promise.reject(new Error('redis down')),
      delete: () => undefined,
    }
    const { onError, cachedCall } = setup({ store: failingStore })

    await expect(cachedCall('sum', [2, 2], () => 4)).resolves.toBe(4)
    await flushBackgroundWork()

    expect(onError).toHaveBeenCalledWith(expect.any(Error), {
      kind: 'set',
      method: 'sum',
      key: SUM_KEY,
    })
  })

  it('key build fails: invokes without cache and reports to onError', async () => {
    const { store, onError, cachedCall } = setup()
    const getSpy = vi.spyOn(store, 'get')
    const original = vi.fn(() => 'ok')

    await expect(cachedCall('map', [() => 1], original)).resolves.toBe('ok')

    expect(onError).toHaveBeenCalledWith(expect.any(TypeError), { kind: 'key', method: 'map' })
    expect(getSpy).not.toHaveBeenCalled()
    expect(store.size).toBe(0)
  })

  it('enabled false: invokes every time, never touches the store, still returns a Promise', async () => {
    const { store, cachedCall } = setup({ enabled: false })
    const getSpy = vi.spyOn(store, 'get')
    const sum = vi.fn(() => 4)

    const pending = cachedCall('sum', [2, 2], sum)
    expect(pending).toBeInstanceOf(Promise)
    await pending
    await cachedCall('sum', [2, 2], sum)

    expect(sum).toHaveBeenCalledTimes(2)
    expect(getSpy).not.toHaveBeenCalled()
  })
})

describe('invalidation races', () => {
  it('a call after invalidate does not join the stale in-flight call', async () => {
    const { controller } = setup()
    let current = 'old'
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const read = vi.fn(async () => {
      const snapshot = current
      await gate
      return snapshot
    })

    const first = controller.call('read', [], read)
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
    current = 'new'
    await controller.invalidate('users:read:[]')
    const second = controller.call('read', [], read)
    release()

    await expect(first).resolves.toBe('old')
    await expect(second).resolves.toBe('new')
    await flushBackgroundWork()
    await expect(controller.call('read', [], read)).resolves.toBe('new')
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('invalidate right after a call removes the entry even when the store write is slow', async () => {
    const inner = memoryStore()
    const slowStore: CacheStore = {
      get: (key) => inner.get(key),
      set: (key, value, ttl): Promise<void> =>
        new Promise((resolve) =>
          setTimeout(() => {
            inner.set(key, value, ttl)
            resolve()
          }, 10),
        ),
      delete: (key) => inner.delete(key),
    }
    const { controller } = setup({ store: slowStore })
    const sum = vi.fn(() => 4)

    await controller.call('sum', [2, 2], sum)
    await controller.invalidate(SUM_KEY)
    await controller.call('sum', [2, 2], sum)

    expect(sum).toHaveBeenCalledTimes(2)
  })
})

describe('a throwing onError handler', () => {
  const throwingHandler = () => {
    throw new Error('logger broke')
  }

  const failingStores: [string, Pick<CacheStore, 'get' | 'set'>][] = [
    ['get', { get: () => Promise.reject(new Error('down')), set: () => undefined }],
    ['set', { get: () => undefined, set: () => Promise.reject(new Error('down')) }],
  ]

  it.each(failingStores)(
    'on %s never breaks the call and is reported to console.error',
    async (_kind, failing) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      const store: CacheStore = { ...failing, delete: () => undefined }
      const { cachedCall } = setup({ store, onError: throwingHandler })

      await expect(cachedCall('sum', [2, 2], () => 4)).resolves.toBe(4)
      await flushBackgroundWork()

      expect(consoleError).toHaveBeenCalled()
      consoleError.mockRestore()
    },
  )

  it('on key never makes the cached method throw synchronously', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { cachedCall } = setup({ onError: throwingHandler })

    await expect(cachedCall('map', [() => 1], () => 'ok')).resolves.toBe('ok')

    expect(consoleError).toHaveBeenCalled()
    consoleError.mockRestore()
  })
})
