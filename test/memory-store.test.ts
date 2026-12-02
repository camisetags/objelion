import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryStore } from '../src/memory-store.js'
import { runStoreContract } from './store-contract.js'

runStoreContract('memoryStore', () => memoryStore())

describe('memoryStore', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns a copy, so mutating a result does not change the cache', () => {
    const store = memoryStore()
    store.set('key', { list: [1] })
    const first = store.get('key') as { list: number[] }
    first.list.push(2)
    expect(store.get('key')).toEqual({ list: [1] })
  })

  it('stores a copy, so mutating the original does not change the cache', () => {
    const store = memoryStore()
    const original = { list: [1] }
    store.set('key', original)
    original.list.push(2)
    expect(store.get('key')).toEqual({ list: [1] })
  })

  it('evicts the least recently used entry beyond maxEntries', () => {
    const store = memoryStore({ maxEntries: 2 })
    store.set('a', 1)
    store.set('b', 2)
    store.get('a')
    store.set('c', 3)
    expect(store.get('b')).toBeUndefined()
    expect(store.get('a')).toBe(1)
    expect(store.get('c')).toBe(3)
    expect(store.size).toBe(2)
  })

  it('does not keep the process alive', () => {
    vi.useFakeTimers()
    const store = memoryStore()
    store.set('key', 1, 1000)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('clear removes every entry', () => {
    const store = memoryStore()
    store.set('a', 1)
    store.clear()
    expect(store.size).toBe(0)
  })

  it.each([0, -1, 1.5, Number.NaN])('rejects maxEntries %s', (maxEntries) => {
    expect(() => memoryStore({ maxEntries })).toThrow(TypeError)
  })
})
