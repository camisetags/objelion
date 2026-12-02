import { describe, expect, it } from 'vitest'
import { createKeyBuilder, defaultKeyBuilder, stableStringify } from '../src/cache-key.js'

describe('stableStringify', () => {
  it('sorts object keys', () => {
    expect(stableStringify({ b: 2, a: 1 })).toBe(stableStringify({ a: 1, b: 2 }))
  })

  it('sorts nested keys inside arrays', () => {
    expect(stableStringify([{ b: 1, a: 2 }])).toBe(stableStringify([{ a: 2, b: 1 }]))
  })

  it('serializes dates via toJSON', () => {
    expect(stableStringify([new Date('2026-01-01T00:00:00.000Z')])).toBe(
      '["2026-01-01T00:00:00.000Z"]',
    )
  })

  it.each([
    ['a function', [() => 1]],
    ['a symbol', [Symbol('s')]],
    ['a bigint', [1n]],
  ])('rejects %s', (_label, value) => {
    expect(() => stableStringify(value)).toThrow(TypeError)
  })

  it.each([
    ['a Map', [new Map([['a', 1]])]],
    ['a Set', [new Set([1])]],
  ])('rejects %s, which JSON would collapse to {}', (_label, value) => {
    expect(() => stableStringify(value)).toThrow(TypeError)
  })

  it.each([
    ['a RegExp', [/foo/]],
    ['an Error', [new Error('a')]],
    [
      'a class instance without toJSON',
      [
        new (class Point {
          x = 1
        })(),
      ],
    ],
  ])('rejects %s, whose state JSON would lose', (_label, value) => {
    expect(() => stableStringify(value)).toThrow(TypeError)
  })

  it('accepts class instances with toJSON and null-prototype objects', () => {
    const withToJson = new (class Money {
      toJSON() {
        return { cents: 100 }
      }
    })()
    const bare = Object.assign(Object.create(null), { a: 1 })
    expect(stableStringify([withToJson, bare])).toBe('[{"cents":100},{"a":1}]')
  })

  it('gives undefined, null, NaN and infinities distinct keys', () => {
    const keys = [
      undefined,
      null,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ].map((value) => stableStringify([value]))
    expect(new Set(keys).size).toBe(5)
  })

  it('rejects circular references', () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(() => stableStringify([circular])).toThrow(TypeError)
  })

  it('accepts the same object twice when it is not circular', () => {
    const shared = { id: 1 }
    expect(stableStringify([shared, shared])).toBe('[{"id":1},{"id":1}]')
  })
})

describe('defaultKeyBuilder', () => {
  it('prefixes the namespace', () => {
    expect(defaultKeyBuilder({ namespace: 'users', method: 'findById', args: [1] })).toBe(
      'users:findById:[1]',
    )
  })

  it('omits the namespace when there is none', () => {
    expect(defaultKeyBuilder({ namespace: undefined, method: 'findById', args: [1] })).toBe(
      'findById:[1]',
    )
  })
})

describe('createKeyBuilder', () => {
  it('uses the default builder without a custom one', () => {
    const buildKey = createKeyBuilder('users')
    expect(buildKey('findById', [1])).toBe('users:findById:[1]')
  })

  it('passes namespace, method and args to a custom builder', () => {
    const buildKey = createKeyBuilder('users', ({ namespace, method, args }) =>
      [namespace, method, ...args].join('|'),
    )
    expect(buildKey('findById', [1])).toBe('users|findById|1')
  })
})
