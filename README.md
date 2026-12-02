# objelion

**Cache every method of an object with one line.** Typed, safe by default, works with any Keyv store.

[![CI](https://github.com/camisetags/objelion/actions/workflows/ci.yml/badge.svg)](https://github.com/camisetags/objelion/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/objelion)](https://www.npmjs.com/package/objelion)
[![bundle size](https://img.shields.io/bundlephobia/minzip/objelion)](https://bundlephobia.com/package/objelion)
[![license](https://img.shields.io/npm/l/objelion)](./LICENSE)

```ts
import { objelion } from 'objelion'

const users = objelion(new UserRepository(), {
  methods: { only: ['findById'] },
  ttl: 30_000,
})

await users.findById(1) // hits the database
await users.findById(1) // served from cache
await users.save(user)  // never cached, untouched
```

```bash
npm install objelion
```

Requires Node.js 22 or newer. Ships ESM and CommonJS with type declarations. Zero runtime dependencies.

## Why objelion

You already have a repository, a service or an HTTP client. objelion wraps the **whole object** in a `Proxy`, so you don't decorate or re-wrap functions one by one.

| | objelion | `cache-manager` `wrap()` | `p-memoize` |
|---|---|---|---|
| Unit of caching | a whole object | one call site | one function |
| Types of the wrapped object | preserved | n/a | preserved |
| What gets cached | explicit `only` / `except` | each call you wrap | each function you wrap |
| Stores | built-in memory, any Keyv adapter | Keyv stores | Map-like |

objelion also keeps your call working when the cache is down, and runs concurrent identical calls only once.

## Options

```ts
objelion(target, {
  methods: { only: ['findById', 'list'] }, // or { except: ['save'] }
  store,          // a Keyv instance or any CacheStore
  namespace,      // key prefix
  ttl,            // milliseconds
  key,            // custom key builder
  enabled,        // turn caching off without changing call sites
  onError,        // observe cache failures
})
```

| Option | Default | Description |
|---|---|---|
| `methods` | **required** | `{ only: [...] }` caches just those methods. `{ except: [...] }` caches every other method, and `{ except: [] }` caches all of them. Names are type-checked against the target. |
| `store` | a new `memoryStore()` per call | Where entries live. Any [Keyv](https://keyv.org) instance works as-is. |
| `namespace` | none (**required** with `store`) | Key prefix. Required with a custom store, so two objects sharing one Redis never read each other's entries. |
| `ttl` | `60_000` | Time to live in milliseconds. |
| `key` | `` `${namespace}:${method}:${args}` `` | `({ namespace, method, args }) => string`. The default serializes args with stable key order. |
| `enabled` | `true` | When `false`, every call goes to the target. Cached methods still return Promises, so types don't change. |
| `onError` | ignore | `(error, { kind, method, key })`, where `kind` is `'key'`, `'get'` or `'set'`. The call itself never fails because of the cache. |

> **Prefer `only` for subclasses of library classes.** `except` also covers methods inherited from parent classes. On an `EventEmitter` subclass, `except: []` would cache `emit`. On a TypeORM repository, `except: ['save']` would still cache `update`, `delete` and `query`.

Configuration mistakes (an unknown method name, `only` together with `except`, a non-positive `ttl`, or a store without a namespace) throw a `TypeError` when `objelion()` is called, not later.

## Stores

### In memory

```ts
import { memoryStore, objelion } from 'objelion'

const users = objelion(repository, {
  methods: { only: ['findById'] },
  store: memoryStore({ maxEntries: 5_000 }), // LRU, default 1000
  namespace: 'users',
})
```

Entries are copied with `structuredClone`, so mutating a result never changes the cache. Expiry is checked on read, so no timers keep your process alive.

`structuredClone` keeps `Date`, `Map`, `Set` and typed arrays, but **not class prototypes**: on a hit, a class instance comes back as a plain object, so `user.fullName()` works on the first call and fails on the second. A result that holds functions can't be cloned, so it is never cached and goes to `onError` with `kind: 'set'`. Cache plain data, or map entities to plain objects before returning them.

### Redis, Valkey, SQLite and more, via Keyv

```ts
import { createKeyvNonBlocking } from '@keyv/redis'

const redis = createKeyvNonBlocking(process.env.REDIS_URL)
redis.on('error', (error) => logger.warn({ error }, 'cache unavailable'))

const users = objelion(repository, {
  methods: { only: ['findById'] },
  store: redis,
  namespace: 'users',
})
```

Use `createKeyvNonBlocking` and attach an `error` listener. With the default `new Keyv(new KeyvRedis(url))` you get two problems when Redis goes down:

- Without a listener, the connection error is thrown as an unhandled `error` event and the process crashes.
- With a listener, Redis's offline queue makes cache reads wait until Redis is back, which hangs your calls.

The non-blocking instance fails fast instead, so objelion falls back to calling your method.

Keyv reports store failures through its own `error` event and returns a miss, so with Keyv stores objelion's `onError` mostly sees key errors.

Any object with `get`, `set(key, value, ttl)` and `delete` works as a store.

## Invalidation

```ts
import { invalidate } from 'objelion'

await users.save(user)
await invalidate(users, 'findById', [user.id])
```

`invalidate` removes the single entry for that method and those arguments. The method name and argument types are checked.

To drop everything, give the object a Keyv instance of its own and clear that:

```ts
const usersCache = createKeyvNonBlocking(url, { namespace: 'users' })
const users = objelion(repository, { methods: { except: [] }, store: usersCache, namespace: 'users' })

await usersCache.clear()
```

## Behaviour notes

- **Cached methods return Promises**, even if the original is synchronous. Async methods keep their exact signature, generics and overloads included. Methods that aren't cached keep their exact signature too.
- **`this` is the original object** for every method and getter, so `#private` fields work. A method that calls `this.otherMethod()` internally bypasses the cache.
- **Values come back through the store's serializer.** With Keyv's default JSON serializer, a `Date` comes back as a string and a class instance as a plain object. Use [`@keyv/serialize-superjson`](https://github.com/jaredwray/keyv/tree/main/serialization/superjson) to keep `Date`, `Map` and `Set`:

  ```ts
  import { superJsonSerializer } from '@keyv/serialize-superjson'

  const store = new Keyv(new KeyvRedis(url), { serialization: superJsonSerializer })
  ```

- **Errors are never cached.** If the original throws, every caller waiting on that call gets the error and the next call tries again.
- **Arguments must be plain data** for the default key: primitives, arrays, plain objects, and objects with `toJSON()` such as `Date`. Any other argument makes that call skip the cache and reports `onError` with `kind: 'key'`. That includes functions, `Map`, `Set`, `RegExp`, errors, `BigInt`, circular structures and class instances without `toJSON()`. `undefined`, `null` and `NaN` produce different keys.
- **`invalidate` wins over calls already running.** A result that was being computed when you invalidated is returned to its caller but never written. Calls made after `invalidate` start fresh.
- **A throwing `onError` never breaks the call.** objelion logs it with `console.error` instead.

## Migrating from 0.x

| 0.x | 1.0 |
|---|---|
| `new Objelion(config).createCacheMiddleware()(target)` | `objelion(target, options)` |
| `cacheClient: redisClient` | `store: createKeyvNonBlocking(url)` from `@keyv/redis`, plus `namespace` |
| `expireTime: 15` (seconds) | `ttl: 15_000` (milliseconds) |
| `cacheKeyRule: (fnName, args) => key` | `key: ({ namespace, method, args }) => key` |
| `skipMethodKeys` (name substrings) | `methods: { only }` or `{ except }` (exact names, required) |
| default export, `require('objelion')` | named exports `objelion`, `invalidate`, `memoryStore` |

Entries written by 0.x are ignored and overwritten.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE)
