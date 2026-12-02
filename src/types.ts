export type KeyInput = {
  namespace: string | undefined
  method: string
  args: readonly unknown[]
}

export type KeyBuilder = (input: KeyInput) => string

export interface CacheStore {
  get(key: string): unknown | Promise<unknown>
  set(key: string, value: unknown, ttl?: number): unknown | Promise<unknown>
  delete(key: string): unknown | Promise<unknown>
  clear?(): unknown | Promise<unknown>
}

// biome-ignore lint/suspicious/noExplicitAny: matches any function signature
export type AnyFunction = (...args: any[]) => any

export type MethodKeys<T> = {
  [K in keyof T]-?: T[K] extends AnyFunction ? K : never
}[keyof T] &
  string

export type MethodSelection<T> =
  | { readonly only: readonly MethodKeys<T>[]; readonly except?: never }
  | { readonly except: readonly MethodKeys<T>[]; readonly only?: never }

export type ErrorContext = {
  kind: 'key' | 'get' | 'set'
  method: string
  key?: string
}

export type ErrorHandler = (error: unknown, context: ErrorContext) => void

type CommonOptions<M> = {
  methods: M
  ttl?: number
  key?: KeyBuilder
  enabled?: boolean
  onError?: ErrorHandler
}

type StoreOptions =
  | { store?: undefined; namespace?: string }
  | { store: CacheStore; namespace: string }

export type Options<T, M extends MethodSelection<T>> = CommonOptions<M> & StoreOptions
