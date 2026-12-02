import type { KeyBuilder } from './types.js'

type JsonObject = Record<string, unknown>

export function stableStringify(value: unknown): string {
  return serialize(value, new Set())
}

export const defaultKeyBuilder: KeyBuilder = ({ namespace, method, args }) => {
  const serializedArgs = stableStringify(args)
  return namespace === undefined
    ? `${method}:${serializedArgs}`
    : `${namespace}:${method}:${serializedArgs}`
}

export function createKeyBuilder(
  namespace: string | undefined,
  custom: KeyBuilder = defaultKeyBuilder,
): (method: string, args: readonly unknown[]) => string {
  return (method, args) => custom({ namespace, method, args })
}

function serialize(value: unknown, ancestors: Set<object>): string {
  const jsonValue = applyToJson(value)
  if (jsonValue === null || typeof jsonValue !== 'object') {
    return serializePrimitive(jsonValue)
  }
  assertSerializableObject(jsonValue, ancestors)

  ancestors.add(jsonValue)
  try {
    return Array.isArray(jsonValue)
      ? serializeArray(jsonValue, ancestors)
      : serializeObject(jsonValue as JsonObject, ancestors)
  } finally {
    ancestors.delete(jsonValue)
  }
}

function applyToJson(value: unknown): unknown {
  const hasToJson =
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { toJSON?: unknown }).toJSON === 'function'
  return hasToJson ? (value as { toJSON: () => unknown }).toJSON() : value
}

function serializePrimitive(value: unknown): string {
  const type = typeof value
  if (type === 'function' || type === 'symbol' || type === 'bigint') {
    throw new TypeError(`Cannot build a cache key from a ${type} argument`)
  }
  // JSON would turn undefined, NaN and the infinities into null, so they get their own tokens.
  if (value === undefined) return 'undefined'
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
  return JSON.stringify(value)
}

function assertSerializableObject(value: object, ancestors: Set<object>): void {
  if (ancestors.has(value)) {
    throw new TypeError('Cannot build a cache key from a circular reference')
  }
  if (!Array.isArray(value) && !isPlainObject(value)) {
    throw new TypeError(
      `Cannot build a cache key from a ${value.constructor?.name ?? 'non-plain'} argument without toJSON()`,
    )
  }
}

function isPlainObject(value: object): boolean {
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function serializeArray(items: readonly unknown[], ancestors: Set<object>): string {
  const serializedItems = items.map((item) => serialize(item, ancestors))
  return `[${serializedItems.join(',')}]`
}

function serializeObject(object: JsonObject, ancestors: Set<object>): string {
  const entries = Object.keys(object)
    .sort()
    .filter((key) => object[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${serialize(object[key], ancestors)}`)
  return `{${entries.join(',')}}`
}
