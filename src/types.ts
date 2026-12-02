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
