import type { ResolvedOptions } from './options.js'
import type { ErrorContext } from './types.js'

type Invoke = () => unknown

export type CachedCall = (
  method: string,
  args: readonly unknown[],
  invoke: Invoke,
) => Promise<unknown>

export type CacheController = {
  call: CachedCall
  invalidate(key: string): Promise<void>
}

export type CacheEnvelope = {
  readonly cached: true
  readonly value: unknown
}

type Staleness = { isStale: boolean }

type InFlightCall = {
  promise: Promise<unknown>
  staleness: Staleness
}

type ControllerState = {
  options: ResolvedOptions
  inFlight: Map<string, InFlightCall>
  pendingWrites: Map<string, Promise<void>>
}

type CallSite = {
  method: string
  key: string
  invoke: Invoke
}

export function createCacheController(options: ResolvedOptions): CacheController {
  const state: ControllerState = { options, inFlight: new Map(), pendingWrites: new Map() }
  return {
    call: (method, args, invoke) => callThroughCache(state, { method, args, invoke }),
    invalidate: (key) => invalidateKey(state, key),
  }
}

function callThroughCache(
  state: ControllerState,
  { method, args, invoke }: { method: string; args: readonly unknown[]; invoke: Invoke },
): Promise<unknown> {
  if (!state.options.enabled) return invokeAsPromise(invoke)

  const key = tryBuildKey(state.options, method, args)
  if (key === undefined) return invokeAsPromise(invoke)

  return shareInFlight(state, key, (staleness) =>
    readThrough(state, { method, key, invoke }, staleness),
  )
}

// Marks the running call as stale so its result is never written, waits for any write
// already on its way, and only then deletes: otherwise the old value could land after the delete.
async function invalidateKey(state: ControllerState, key: string): Promise<void> {
  const running = state.inFlight.get(key)
  if (running !== undefined) {
    running.staleness.isStale = true
    state.inFlight.delete(key)
  }
  await state.pendingWrites.get(key)
  await state.options.store.delete(key)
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
    reportError(options, error, { kind: 'key', method })
    return undefined
  }
}

function shareInFlight(
  state: ControllerState,
  key: string,
  run: (staleness: Staleness) => Promise<unknown>,
): Promise<unknown> {
  const running = state.inFlight.get(key)
  if (running !== undefined) return running.promise

  const staleness: Staleness = { isStale: false }
  const promise = run(staleness).finally(() => {
    if (state.inFlight.get(key)?.promise === promise) state.inFlight.delete(key)
  })
  state.inFlight.set(key, { promise, staleness })
  return promise
}

async function readThrough(
  state: ControllerState,
  callSite: CallSite,
  staleness: Staleness,
): Promise<unknown> {
  const stored = await safeRead(state.options, callSite)
  if (isEnvelope(stored)) return stored.value

  const result = await callSite.invoke()
  if (!staleness.isStale) writeInBackground(state, callSite, result)
  return result
}

async function safeRead(options: ResolvedOptions, { method, key }: CallSite): Promise<unknown> {
  try {
    return await options.store.get(key)
  } catch (error) {
    reportError(options, error, { kind: 'get', method, key })
    return undefined
  }
}

function isEnvelope(stored: unknown): stored is CacheEnvelope {
  return typeof stored === 'object' && stored !== null && (stored as CacheEnvelope).cached === true
}

function writeInBackground(
  state: ControllerState,
  { method, key }: CallSite,
  value: unknown,
): void {
  const { options, pendingWrites } = state
  const envelope: CacheEnvelope = { cached: true, value }
  const write = Promise.resolve()
    .then(() => options.store.set(key, envelope, options.ttl))
    .then(
      () => undefined,
      (error: unknown) => reportError(options, error, { kind: 'set', method, key }),
    )
  pendingWrites.set(key, write)
  void write.then(() => {
    if (pendingWrites.get(key) === write) pendingWrites.delete(key)
  })
}

// A broken error handler must never break the call it observes, but it must not go unnoticed.
function reportError(options: ResolvedOptions, error: unknown, context: ErrorContext): void {
  try {
    options.onError(error, context)
  } catch (handlerError) {
    console.error('objelion: the onError handler threw', handlerError, { cause: error, context })
  }
}
