import { createKeyBuilder } from './cache-key.js'
import { memoryStore } from './memory-store.js'
import { collectMethodNames, resolveSelectedMethods } from './method-selection.js'
import type { CacheStore, ErrorHandler, MethodSelection, Options } from './types.js'

const DEFAULT_TTL_MS = 60_000
const ignoreError: ErrorHandler = () => {}

export type ResolvedOptions = {
  store: CacheStore
  ttl: number
  enabled: boolean
  onError: ErrorHandler
  buildKey: (method: string, args: readonly unknown[]) => string
  selectedMethods: ReadonlySet<string>
}

// biome-ignore lint/suspicious/noExplicitAny: accepts options for any target type
export function resolveOptions(target: object, options: Options<any, any>): ResolvedOptions {
  assertObjectTarget(target)
  assertMethodSelection(target, options?.methods)
  assertValidTtl(options.ttl)
  assertNamespaceForCustomStore(options.store, options.namespace)

  return {
    store: options.store ?? memoryStore(),
    ttl: options.ttl ?? DEFAULT_TTL_MS,
    enabled: options.enabled ?? true,
    onError: options.onError ?? ignoreError,
    buildKey: createKeyBuilder(options.namespace, options.key),
    selectedMethods: resolveSelectedMethods(target, options.methods),
  }
}

function assertObjectTarget(target: unknown): void {
  const isObject = (typeof target === 'object' && target !== null) || typeof target === 'function'
  if (!isObject) {
    throw new TypeError(`objelion: target must be an object, got ${describe(target)}`)
  }
}

function assertMethodSelection(target: object, methods: unknown): void {
  if (typeof methods !== 'object' || methods === null) {
    throw new TypeError(
      'objelion: options.methods is required: { only: [...] } or { except: [...] }',
    )
  }
  const { only, except } = methods as Partial<MethodSelection<unknown>>
  if (only !== undefined && except !== undefined) {
    throw new TypeError('objelion: options.methods takes either only or except, not both')
  }
  const names = only ?? except
  if (!Array.isArray(names)) {
    throw new TypeError('objelion: options.methods needs an only or except array')
  }
  assertKnownMethods(target, names)
}

function assertKnownMethods(target: object, names: readonly string[]): void {
  const knownMethods = collectMethodNames(target)
  const unknownNames = names.filter((name) => !knownMethods.has(name))
  if (unknownNames.length > 0) {
    throw new TypeError(`objelion: not methods of the target: ${unknownNames.join(', ')}`)
  }
}

function assertValidTtl(ttl: number | undefined): void {
  if (ttl === undefined) return
  if (!Number.isFinite(ttl) || ttl <= 0) {
    throw new TypeError(`objelion: ttl must be a positive number of milliseconds, got ${ttl}`)
  }
}

function assertNamespaceForCustomStore(store: unknown, namespace: unknown): void {
  if (store === undefined) return
  if (typeof namespace !== 'string' || namespace === '') {
    throw new TypeError('objelion: namespace is required when a custom store is given')
  }
}

function describe(value: unknown): string {
  return value === null ? 'null' : typeof value
}
