import type { ResolvedOptions } from './options.js'

type Invoke = () => unknown

export type CachedCall = (
  method: string,
  args: readonly unknown[],
  invoke: Invoke,
) => Promise<unknown>

export type CacheEnvelope = {
  readonly cached: true
  readonly value: unknown
}

type CallSite = {
  method: string
  key: string
  invoke: Invoke
}

export function createCachedCall(options: ResolvedOptions): CachedCall {
  const inFlight = new Map<string, Promise<unknown>>()

  return (method, args, invoke) => {
    if (!options.enabled) return invokeAsPromise(invoke)

    const key = tryBuildKey(options, method, args)
    if (key === undefined) return invokeAsPromise(invoke)

    return shareInFlight(inFlight, key, () => readThrough(options, { method, key, invoke }))
  }
}

function invokeAsPromise(invoke: Invoke): Promise<unknown> {
  return new Promise((resolve) => resolve(invoke()))
}

function tryBuildKey(
  options: ResolvedOptions,
  method: string,
  args: readonly unknown[],
): string | undefined {
  try {
    return options.buildKey(method, args)
  } catch (error) {
    options.onError(error, { kind: 'key', method })
    return undefined
  }
}

function shareInFlight(
  inFlight: Map<string, Promise<unknown>>,
  key: string,
  run: () => Promise<unknown>,
): Promise<unknown> {
  const pending = inFlight.get(key)
  if (pending !== undefined) return pending

  const call = run().finally(() => inFlight.delete(key))
  inFlight.set(key, call)
  return call
}

async function readThrough(options: ResolvedOptions, callSite: CallSite): Promise<unknown> {
  const stored = await safeRead(options, callSite)
  if (isEnvelope(stored)) return stored.value

  const result = await callSite.invoke()
  writeInBackground(options, callSite, result)
  return result
}

async function safeRead(options: ResolvedOptions, { method, key }: CallSite): Promise<unknown> {
  try {
    return await options.store.get(key)
  } catch (error) {
    options.onError(error, { kind: 'get', method, key })
    return undefined
  }
}

function isEnvelope(stored: unknown): stored is CacheEnvelope {
  return typeof stored === 'object' && stored !== null && (stored as CacheEnvelope).cached === true
}

function writeInBackground(
  options: ResolvedOptions,
  { method, key }: CallSite,
  value: unknown,
): void {
  const envelope: CacheEnvelope = { cached: true, value }
  Promise.resolve()
    .then(() => options.store.set(key, envelope, options.ttl))
    .catch((error: unknown) => options.onError(error, { kind: 'set', method, key }))
}
