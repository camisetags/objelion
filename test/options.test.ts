import { describe, expect, it } from 'vitest'
import { memoryStore } from '../src/memory-store.js'
import { resolveOptions } from '../src/options.js'

const target = { findById: (id: number) => id, list: () => [] }
const methods = { only: ['findById'] } as const

// biome-ignore lint/suspicious/noExplicitAny: validation tests feed deliberately wrong shapes
const resolveLoosely = (candidate: unknown, options: any) =>
  resolveOptions(candidate as object, options)

describe('resolveOptions validation', () => {
  it.each([null, 42, 'text'])('rejects a non-object target (%s)', (candidate) => {
    expect(() => resolveLoosely(candidate, { methods })).toThrow(/target must be an object/)
  })

  it('rejects missing options', () => {
    expect(() => resolveLoosely(target, undefined)).toThrow(/methods/)
  })

  it('rejects missing methods', () => {
    expect(() => resolveLoosely(target, {})).toThrow(/methods/)
  })

  it('rejects both only and except', () => {
    expect(() => resolveLoosely(target, { methods: { only: ['list'], except: [] } })).toThrow(
      /either only or except/,
    )
  })

  it('rejects a methods object with neither only nor except', () => {
    expect(() => resolveLoosely(target, { methods: {} })).toThrow(/only or except/)
  })

  it.each(['only', 'except'])('rejects an unknown method name in %s', (mode) => {
    expect(() => resolveLoosely(target, { methods: { [mode]: ['findByEmail'] } })).toThrow(
      /findByEmail/,
    )
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects ttl %s', (ttl) => {
    expect(() => resolveLoosely(target, { methods, ttl })).toThrow(/ttl/)
  })

  it.each([undefined, ''])('rejects a store without a namespace (%j)', (namespace) => {
    expect(() => resolveLoosely(target, { methods, store: memoryStore(), namespace })).toThrow(
      /namespace/,
    )
  })

  it('throws TypeError for every validation failure', () => {
    expect(() => resolveLoosely(null, { methods })).toThrow(TypeError)
    expect(() => resolveLoosely(target, { methods, ttl: 0 })).toThrow(TypeError)
  })
})

describe('resolveOptions defaults', () => {
  it('creates a fresh store per call', () => {
    const first = resolveOptions(target, { methods })
    const second = resolveOptions(target, { methods })
    expect(first.store).not.toBe(second.store)
  })

  it('applies ttl 60_000 and enabled true', () => {
    const resolved = resolveOptions(target, { methods })
    expect(resolved.ttl).toBe(60_000)
    expect(resolved.enabled).toBe(true)
  })

  it('keeps the given store and builds namespaced keys', () => {
    const store = memoryStore()
    const resolved = resolveOptions(target, { methods, store, namespace: 'users' })
    expect(resolved.store).toBe(store)
    expect(resolved.buildKey('findById', [1])).toBe('users:findById:[1]')
  })

  it('resolves the selected methods', () => {
    expect(resolveOptions(target, { methods }).selectedMethods).toEqual(new Set(['findById']))
  })
})
