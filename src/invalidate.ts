import { getProxyContext } from './objelion.js'
import type { AnyFunction, MethodKeys } from './types.js'

export async function invalidate<T extends object, K extends MethodKeys<T>>(
  proxy: T,
  method: K,
  args: Parameters<Extract<T[K], AnyFunction>>,
): Promise<void> {
  const context = getProxyContext(proxy)
  if (context === undefined) {
    throw new TypeError('invalidate() expects an object returned by objelion()')
  }
  await context.invalidateKey(context.buildKey(method, args))
}
