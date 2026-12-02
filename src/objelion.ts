import { type CacheController, createCacheController } from './cached-call.js'
import { type ResolvedOptions, resolveOptions } from './options.js'
import type { AnyFunction, Cached, MethodSelection, Options } from './types.js'

export type ProxyContext = {
  buildKey: ResolvedOptions['buildKey']
  invalidateKey: CacheController['invalidate']
}

const UNTOUCHED_PROPERTIES = new Set<PropertyKey>(['constructor'])

type WrapperEntry = {
  original: AnyFunction
  wrapper: AnyFunction
}

type ProxyState = {
  target: object
  selectedMethods: ReadonlySet<string>
  cache: CacheController
  wrappers: Map<PropertyKey, WrapperEntry>
}

const proxyContexts = new WeakMap<object, ProxyContext>()

export function objelion<T extends object, const M extends MethodSelection<T>>(
  target: T,
  options: Options<T, M>,
): Cached<T, M> {
  const resolved = resolveOptions(target, options)
  assertWrappable(target, resolved.selectedMethods)

  const state: ProxyState = {
    target,
    selectedMethods: resolved.selectedMethods,
    cache: createCacheController(resolved),
    wrappers: new Map(),
  }
  const proxy = new Proxy(target, {
    get: (_, property) => readProperty(state, property),
    // Setters run against the target, like getters, so they can write #private fields.
    set: (_, property, value) => Reflect.set(target, property, value, target),
  })
  proxyContexts.set(proxy, { buildKey: resolved.buildKey, invalidateKey: state.cache.invalidate })
  return proxy as Cached<T, M>
}

export function getProxyContext(proxy: object): ProxyContext | undefined {
  return proxyContexts.get(proxy)
}

function assertWrappable(target: object, selectedMethods: ReadonlySet<string>): void {
  for (const method of selectedMethods) {
    if (isLockedOwnProperty(target, method)) {
      throw new TypeError(
        `objelion: cannot cache ${method}: it is a non-writable, non-configurable property (frozen object?)`,
      )
    }
  }
}

function readProperty(state: ProxyState, property: PropertyKey): unknown {
  const value: unknown = Reflect.get(state.target, property, state.target)
  if (typeof value !== 'function' || UNTOUCHED_PROPERTIES.has(property)) return value
  // Proxy invariants require returning locked properties untouched.
  if (isLockedOwnProperty(state.target, property)) return value
  return wrapperFor(state, property, value as AnyFunction)
}

function wrapperFor(state: ProxyState, property: PropertyKey, original: AnyFunction): AnyFunction {
  const existing = state.wrappers.get(property)
  if (existing?.original === original) return existing.wrapper

  const wrapper = createWrapper(state, property, original)
  state.wrappers.set(property, { original, wrapper })
  return wrapper
}

function createWrapper(
  state: ProxyState,
  property: PropertyKey,
  original: AnyFunction,
): AnyFunction {
  if (typeof property === 'string' && state.selectedMethods.has(property)) {
    return (...args: unknown[]) =>
      state.cache.call(property, args, () => Reflect.apply(original, state.target, args))
  }
  // bind keeps the original name and length, which wrappers would hide.
  return original.bind(state.target)
}

function isLockedOwnProperty(target: object, property: PropertyKey): boolean {
  const descriptor = Reflect.getOwnPropertyDescriptor(target, property)
  return descriptor !== undefined && !descriptor.configurable && descriptor.writable === false
}
